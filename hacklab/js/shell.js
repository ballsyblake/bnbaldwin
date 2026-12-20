// Hacklab simulated shell. A tiny fake Linux: an in-memory file system,
// a handful of real-looking commands, pipes (|) and quoting. Nothing here
// touches a real machine; every "host" and file is made up in the page.
(function () {
  'use strict';

  // ---------- virtual file system ----------
  // spec: { '/path/file': 'text' | { content, mode, owner, group } }
  function buildFS(spec, user) {
    var root = dir('root', 'root', 'drwxr-xr-x');
    function dir(owner, group, mode) { return { type: 'd', owner: owner, group: group, mode: mode, children: {} }; }
    function ensureDir(parts) {
      var node = root;
      parts.forEach(function (p) {
        if (!node.children[p]) node.children[p] = dir(user, user, 'drwxr-xr-x');
        node = node.children[p];
      });
      return node;
    }
    Object.keys(spec).forEach(function (path) {
      var v = spec[path];
      var parts = path.split('/').filter(Boolean);
      if (path.slice(-1) === '/') { // directory with metadata
        var d = ensureDir(parts);
        if (v && typeof v === 'object') { d.owner = v.owner || d.owner; d.group = v.group || v.owner || d.group; d.mode = v.mode || d.mode; }
        return;
      }
      var name = parts.pop();
      var parent = ensureDir(parts);
      var meta = typeof v === 'string' ? { content: v } : v;
      parent.children[name] = {
        type: 'f',
        content: meta.content,
        owner: meta.owner || user,
        group: meta.group || meta.owner || user,
        mode: meta.mode || '-rw-r--r--'
      };
    });
    return root;
  }

  function normalize(cwd, p, home) {
    if (!p) return cwd;
    if (p === '~' || p.indexOf('~/') === 0) p = home + p.slice(1);
    var parts = (p[0] === '/' ? [] : cwd.split('/').filter(Boolean));
    p.split('/').forEach(function (seg) {
      if (!seg || seg === '.') return;
      if (seg === '..') parts.pop(); else parts.push(seg);
    });
    return '/' + parts.join('/');
  }

  function lookup(root, abs) {
    var node = root;
    var parts = abs.split('/').filter(Boolean);
    for (var i = 0; i < parts.length; i++) {
      if (!node || node.type !== 'd') return null;
      node = node.children[parts[i]];
    }
    return node || null;
  }

  // ---------- tokenizer: handles quotes and pipes ----------
  function tokenize(line) {
    var cmds = [[]], cur = '', q = null, has = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) {
        if (c === q) q = null; else cur += c;
      } else if (c === '"' || c === "'") { q = c; has = true; }
      else if (c === '|') { if (has || cur) cmds[cmds.length - 1].push(cur); cur = ''; has = false; cmds.push([]); }
      else if (/\s/.test(c)) { if (has || cur) cmds[cmds.length - 1].push(cur); cur = ''; has = false; }
      else { cur += c; }
    }
    if (q) return { error: 'unexpected end of line: missing closing ' + q };
    if (has || cur) cmds[cmds.length - 1].push(cur);
    return { cmds: cmds.filter(function (c) { return c.length; }) };
  }

  function globToRe(g) {
    return new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  }

  function expandTr(set) {
    var out = '';
    for (var i = 0; i < set.length; i++) {
      if (set[i + 1] === '-' && i + 2 < set.length) {
        for (var c = set.charCodeAt(i); c <= set.charCodeAt(i + 2); c++) out += String.fromCharCode(c);
        i += 2;
      } else out += set[i];
    }
    return out;
  }

  function b64encode(s) { return btoa(unescape(encodeURIComponent(s))); }
  function b64decode(s) { return decodeURIComponent(escape(atob(s.replace(/\s+/g, '')))); }

  // ---------- Shell ----------
  function Shell(opts) {
    this.user = opts.user || 'student';
    this.host = opts.host || 'hacklab';
    this.home = opts.home || '/home/' + this.user;
    this.groups = opts.groups || [this.user];
    this.root = buildFS(opts.fs || {}, this.user);
    this.cwd = opts.cwd || this.home;
    this.extra = opts.commands || {};
    this.onOutput = opts.onOutput || function () {};
    this.history = [];
  }

  Shell.prototype.can = function (node, bit) { // bit: 0 read, 1 write, 2 exec
    if (this.user === 'root') return true;
    var m = node.mode, base;
    if (node.owner === this.user) base = 1;
    else if (this.groups.indexOf(node.group) > -1) base = 4;
    else base = 7;
    return m[base + bit] !== '-';
  };

  Shell.prototype.resolve = function (p) { return normalize(this.cwd, p, this.home); };
  Shell.prototype.node = function (p) { return lookup(this.root, this.resolve(p)); };

  Shell.prototype.readFile = function (p, cmd) {
    var n = this.node(p);
    if (!n) throw new Error(cmd + ': ' + p + ': No such file or directory');
    if (n.type === 'd') throw new Error(cmd + ': ' + p + ': Is a directory');
    if (!this.can(n, 0)) throw new Error(cmd + ': ' + p + ': Permission denied');
    return typeof n.content === 'function' ? n.content() : n.content;
  };

  Shell.prototype.prompt = function () {
    var p = this.cwd === this.home ? '~' : (this.cwd.indexOf(this.home + '/') === 0 ? '~' + this.cwd.slice(this.home.length) : this.cwd);
    return this.user + '@' + this.host + ':' + p + '$';
  };

  Shell.prototype.run = function (line) {
    line = line.trim();
    if (!line) return '';
    this.history.push(line);
    var t = tokenize(line);
    if (t.error) return 'bash: ' + t.error;
    var input = null;
    for (var i = 0; i < t.cmds.length; i++) {
      var argv = t.cmds[i];
      var name = argv[0], args = argv.slice(1);
      var fn = this.extra[name] || BUILTINS[name];
      if (!fn) return name + ': command not found' + (i === 0 ? '  (type "help" for the list)' : '');
      try {
        input = fn.call(this, args, input, this);
        if (input == null) input = '';
      } catch (e) {
        return e.message;
      }
    }
    if (input === '\u0000CLEAR') return input;
    return input;
  };

  Shell.prototype.complete = function (line) {
    var parts = line.split(' ');
    var last = parts.pop();
    if (!parts.length) {
      var names = Object.keys(BUILTINS).concat(Object.keys(this.extra)).filter(function (n) { return n.indexOf(last) === 0; });
      return names.length === 1 ? names[0] + ' ' : null;
    }
    var slash = last.lastIndexOf('/');
    var dirPart = slash > -1 ? last.slice(0, slash + 1) : '';
    var base = last.slice(slash + 1);
    var d = this.node(dirPart || '.');
    if (!d || d.type !== 'd') return null;
    var hits = Object.keys(d.children).filter(function (n) { return n.indexOf(base) === 0 && (base[0] === '.' || n[0] !== '.'); });
    if (hits.length !== 1) return null;
    var hit = d.children[hits[0]];
    parts.push(dirPart + hits[0] + (hit.type === 'd' ? '/' : ''));
    return parts.join(' ');
  };

  function flags(args) {
    var f = {}, rest = [];
    args.forEach(function (a) {
      if (a.length > 1 && a[0] === '-' && a[1] !== '-') a.slice(1).split('').forEach(function (c) { f[c] = true; });
      else rest.push(a);
    });
    return { f: f, rest: rest };
  }

  function lines(s) { return s === '' ? [] : String(s).replace(/\n$/, '').split('\n'); }

  var BUILTINS = {
    help: function () {
      var extra = Object.keys(this.extra);
      return [
        'Commands you can use here:',
        '  pwd               print where you are',
        '  ls [-a] [-l] [dir] list files (-a shows hidden, -l shows permissions)',
        '  cd <dir>          change directory (cd .. goes up, cd ~ goes home)',
        '  cat <file>        print a file',
        '  grep [-i] [-n] [-v] <text> [file]  find lines containing text',
        '  find <dir> -name <pattern>   search for files, e.g. find / -name "*.txt"',
        '  head / tail [-n N] [file]    first or last lines',
        '  wc -l [file]      count lines',
        '  echo <text>       print text',
        '  base64 [-d]       encode, or -d to decode',
        '  xxd -p / xxd -r -p  text to hex, or hex back to text',
        "  tr 'set1' 'set2'  swap characters, e.g. tr 'A-Za-z' 'N-ZA-Mn-za-m'",
        '  whoami, id        who you are and your groups',
        '  history, clear',
        extra.length ? '  Also here: ' + extra.join(', ') : '',
        '',
        'Pipes work: cat file | grep word | wc -l.  Tab completes names, arrow up repeats.'
      ].filter(function (l, i, a) { return l !== '' || i === a.length - 2; }).join('\n');
    },
    pwd: function () { return this.cwd; },
    whoami: function () { return this.user; },
    id: function () {
      return 'uid=1000(' + this.user + ') gid=1000(' + this.groups[0] + ') groups=' + this.groups.map(function (g, i) { return (1000 + i) + '(' + g + ')'; }).join(',');
    },
    hostname: function () { return this.host; },
    clear: function () { return '\u0000CLEAR'; },
    history: function () { return this.history.map(function (h, i) { return String(i + 1).padStart(4) + '  ' + h; }).join('\n'); },
    echo: function (args) { return args.join(' '); },
    cd: function (args) {
      var target = args[0] || '~';
      var n = this.node(target);
      if (!n) throw new Error('cd: ' + target + ': No such file or directory');
      if (n.type !== 'd') throw new Error('cd: ' + target + ': Not a directory');
      if (!this.can(n, 2)) throw new Error('cd: ' + target + ': Permission denied');
      this.cwd = this.resolve(target);
      return '';
    },
    ls: function (args) {
      var p = flags(args), self = this;
      var targets = p.rest.length ? p.rest : ['.'];
      var out = [];
      targets.forEach(function (t) {
        var n = self.node(t);
        if (!n) { out.push('ls: cannot access \'' + t + '\': No such file or directory'); return; }
        if (n.type === 'f') { out.push(p.f.l ? longLine(t, n) : t); return; }
        if (!self.can(n, 0)) { out.push('ls: cannot open directory \'' + t + '\': Permission denied'); return; }
        var names = Object.keys(n.children).sort();
        if (!p.f.a) names = names.filter(function (x) { return x[0] !== '.'; });
        if (targets.length > 1) out.push(t + ':');
        if (p.f.l) {
          if (p.f.a) { out.push(longLine('.', n)); }
          names.forEach(function (x) { out.push(longLine(x, n.children[x])); });
        } else {
          if (p.f.a) names = ['.', '..'].concat(names);
          out.push(names.map(function (x) { return n.children[x] && n.children[x].type === 'd' ? x + '/' : x; }).join('  '));
        }
      });
      return out.join('\n');
      function longLine(name, node) {
        var size = node.type === 'd' ? 4096 : String(typeof node.content === 'function' ? '' : node.content || '').length;
        return node.mode + ' 1 ' + node.owner.padEnd(8) + ' ' + node.group.padEnd(8) + ' ' + String(size).padStart(6) + ' ' + name + (node.type === 'd' ? '/' : '');
      }
    },
    cat: function (args, input) {
      if (!args.length) return input || '';
      var self = this;
      return args.map(function (a) { return self.readFile(a, 'cat'); }).join('\n');
    },
    head: function (args, input) { return headTail.call(this, args, input, true); },
    tail: function (args, input) { return headTail.call(this, args, input, false); },
    wc: function (args, input) {
      var p = flags(args);
      var text = p.rest.length ? this.readFile(p.rest[0], 'wc') : (input || '');
      var n = lines(text).length;
      return p.f.l ? String(n) + (p.rest[0] ? ' ' + p.rest[0] : '') : n + ' ' + text.split(/\s+/).filter(Boolean).length + ' ' + text.length;
    },
    grep: function (args, input) {
      var p = flags(args);
      if (!p.rest.length) throw new Error('usage: grep [-i] [-n] [-v] <text> [file]');
      var pat = p.rest[0];
      var self = this;
      var re;
      try { re = new RegExp(pat, p.f.i ? 'i' : ''); } catch (e) { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), p.f.i ? 'i' : ''); }
      var files = p.rest.slice(1);
      var sources = files.length ? files.map(function (f) { return { name: f, text: self.readFile(f, 'grep') }; }) : [{ name: '', text: input || '' }];
      var out = [];
      sources.forEach(function (s) {
        lines(s.text).forEach(function (l, i) {
          var hit = re.test(l);
          if (p.f.v ? !hit : hit) out.push((files.length > 1 ? s.name + ':' : '') + (p.f.n ? (i + 1) + ':' : '') + l);
        });
      });
      return out.join('\n');
    },
    find: function (args) {
      var start = args[0] && args[0][0] !== '-' ? args[0] : '.';
      var ni = args.indexOf('-name');
      var re = ni > -1 && args[ni + 1] ? globToRe(args[ni + 1]) : null;
      var ti = args.indexOf('-type');
      var type = ti > -1 ? args[ti + 1] : null;
      var self = this, out = [], denied = [];
      var abs = this.resolve(start);
      var node = lookup(this.root, abs);
      if (!node) throw new Error('find: \'' + start + '\': No such file or directory');
      (function walk(n, path) {
        var name = path.split('/').pop() || '/';
        if ((!re || re.test(name)) && (!type || type === n.type)) out.push(path);
        if (n.type === 'd') {
          if (!self.can(n, 0)) { denied.push('find: \'' + path + '\': Permission denied'); return; }
          Object.keys(n.children).sort().forEach(function (k) { walk(n.children[k], (path === '/' ? '' : path) + '/' + k); });
        }
      })(node, start === '.' ? '.' : abs);
      return out.concat(denied).join('\n');
    },
    base64: function (args, input) {
      var p = flags(args);
      var text = p.rest.length ? this.readFile(p.rest[0], 'base64') : (input || '');
      if (p.f.d) {
        try { return b64decode(text.trim()); } catch (e) { throw new Error('base64: invalid input'); }
      }
      return b64encode(text);
    },
    xxd: function (args, input) {
      var p = flags(args);
      var text = p.rest.length ? this.readFile(p.rest[0], 'xxd') : (input || '');
      if (p.f.r) {
        var hex = text.replace(/[^0-9a-fA-F]/g, '');
        var s = '';
        for (var i = 0; i + 1 < hex.length; i += 2) s += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
        return s;
      }
      var h = '';
      for (var j = 0; j < text.length; j++) h += text.charCodeAt(j).toString(16).padStart(2, '0');
      return h;
    },
    tr: function (args, input) {
      if (args.length < 2) throw new Error("usage: tr 'set1' 'set2'   (reads from a pipe)");
      var a = expandTr(args[0]), b = expandTr(args[1]);
      return (input || '').split('').map(function (c) {
        var i = a.indexOf(c);
        return i < 0 ? c : (b[i] !== undefined ? b[i] : b[b.length - 1]);
      }).join('');
    },
    sudo: function () { throw new Error(this.user + ' is not in the sudoers file. This incident will be reported.'); },
    rm: function () { throw new Error('rm: disabled in the lab. Hackers read, they do not wreck.'); },
    man: function (args) { return 'No manual here. Try "help". In a real Linux, "man ' + (args[0] || 'ls') + '" explains a command.'; }
  };

  function headTail(args, input, head) {
    var n = 10, files = [];
    for (var i = 0; i < args.length; i++) {
      if (args[i] === '-n') { n = parseInt(args[++i], 10) || 10; }
      else if (/^-\d+$/.test(args[i])) n = parseInt(args[i].slice(1), 10);
      else files.push(args[i]);
    }
    var text = files.length ? this.readFile(files[0], head ? 'head' : 'tail') : (input || '');
    var l = lines(text);
    return (head ? l.slice(0, n) : l.slice(-n)).join('\n');
  }

  // ---------- terminal UI ----------
  function mountTerminal(el, shell, intro) {
    el.classList.add('term');
    el.innerHTML = '';
    var out = document.createElement('div');
    out.className = 'term-out';
    var row = document.createElement('label');
    row.className = 'term-row';
    var pr = document.createElement('span');
    pr.className = 'term-prompt';
    var input = document.createElement('input');
    input.className = 'term-in';
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('aria-label', 'Terminal command');
    input.setAttribute('enterkeyhint', 'go');
    row.appendChild(pr);
    row.appendChild(input);
    el.appendChild(out);
    el.appendChild(row);
    var hIdx = 0;

    function print(text, cls) {
      var d = document.createElement('div');
      if (cls) d.className = cls;
      d.textContent = text;
      out.appendChild(d);
    }
    function refresh() { pr.textContent = shell.prompt() + ' '; el.scrollTop = el.scrollHeight; }

    if (intro) print(intro, 'term-dim');
    refresh();

    function submit(cmd) {
      print(shell.prompt() + ' ' + cmd, 'term-echo');
      var res = shell.run(cmd);
      if (res === '\u0000CLEAR') out.innerHTML = '';
      else if (res) print(res);
      hIdx = shell.history.length;
      refresh();
      shell.onOutput(cmd, res);
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var v = input.value;
        input.value = '';
        submit(v);
      } else if (e.key === 'ArrowUp') {
        if (hIdx > 0) { hIdx--; input.value = shell.history[hIdx]; }
        e.preventDefault();
      } else if (e.key === 'ArrowDown') {
        if (hIdx < shell.history.length - 1) { hIdx++; input.value = shell.history[hIdx]; } else { hIdx = shell.history.length; input.value = ''; }
        e.preventDefault();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        var c = shell.complete(input.value);
        if (c) input.value = c;
      } else if (e.key === 'l' && e.ctrlKey) {
        e.preventDefault(); out.innerHTML = '';
      }
    });
    el.addEventListener('click', function () {
      if (!window.getSelection || String(window.getSelection()) === '') input.focus({ preventScroll: true });
    });
    return { input: input, run: function (cmd) { submit(cmd); }, print: print };
  }

  window.Hack = window.Hack || {};
  window.Hack.Shell = Shell;
  window.Hack.mountTerminal = mountTerminal;
  window.Hack.b64encode = b64encode;
  window.Hack.b64decode = b64decode;
})();
