// Hacklab content: modules 3 to 6 (passwords, recon, web attacks, where next).
(function () {
  'use strict';
  var H = window.Hack;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  // ---------- SHA-256 (synchronous, so it works on any page, https or not) ----------
  var K = [];
  (function () {
    var n = 2, found = 0;
    function frac(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
    while (found < 64) {
      var prime = true;
      for (var f = 2; f * f <= n; f++) if (n % f === 0) { prime = false; break; }
      if (prime) { K[found++] = frac(Math.pow(n, 1 / 3)); }
      n++;
    }
  })();
  function sha256(str) {
    var bytes = unescape(encodeURIComponent(str)).split('').map(function (c) { return c.charCodeAt(0); });
    var l = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var s = 7; s >= 0; s--) bytes.push(s >= 4 ? 0 : (l >>> (s * 8)) & 0xff);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    function r(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var i = 0; i < bytes.length; i += 64) {
      for (var t = 0; t < 16; t++) w[t] = (bytes[i + 4 * t] << 24) | (bytes[i + 4 * t + 1] << 16) | (bytes[i + 4 * t + 2] << 8) | bytes[i + 4 * t + 3];
      for (t = 16; t < 64; t++) {
        var s0 = r(w[t - 15], 7) ^ r(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = r(w[t - 2], 17) ^ r(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (t = 0; t < 64; t++) {
        var t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
        var t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
      h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    return h.map(function (x) { return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
  }
  H.sha256 = sha256;

  var WORDLIST = ('123456 password 123456789 12345678 qwerty abc123 111111 letmein iloveyou admin welcome monkey dragon football ' +
    'baseball sunshine princess master shadow 1234567 superman trustno1 hello freedom whatever qazwsx michael ninja mustang ' +
    'password1 jessica charlie pokemon starwars batman 654321 secret zaq12wsx summer2024 winter2023 hunter2 computer ' +
    'monkey123 football1 iloveyou2 chelsea liverpool arsenal canberra sydney melbourne kangaroo vegemite matilda ' +
    'qwerty123 1q2w3e4r passw0rd p@ssword admin123 changeme').split(' ');

  // ---------------------------------------------------------------- 3
  var LEAK = [
    { user: 'admin', pass: 'monkey123' },
    { user: 'alice', pass: 'liverpool' },
    { user: 'bob', pass: 'T7#vR2!mQz9w' },
    { user: 'carol', pass: 'liverpool' }
  ];

  H.modules.push({
    id: 'passwords', num: 3, color: '#dc2626', title: 'Passwords', tag: 'Hashing, cracking a leaked hash, and what actually stops it.',
    lesson:
      '<p>A website should never store your actual password. It stores a <b>hash</b>: a fingerprint made by a one-way function. When you log in, it hashes what you typed and compares fingerprints.</p>' +
      '<div class="concept"><h3>Hash properties</h3><ul><li>Same input, same hash, every time.</li><li>Tiny change in input, completely different hash.</li><li>Can\'t be reversed.</li></ul>' +
      '<pre>sha256("password")  = 5e884898da2804...\nsha256("Password")  = e7cf3ef4f17c39...</pre></div>' +
      '<div class="concept"><h3>So how are hashes cracked?</h3><p>You can\'t reverse one, but you can <b>guess</b>: hash a candidate, compare, repeat. A <b>wordlist</b> (like the real "rockyou.txt", 14 million leaked passwords) makes guesses smart. ' +
      'A gaming GPU can try billions of SHA-256 guesses per second.</p></div>' +
      '<div class="concept"><h3>What stops it</h3><ul>' +
      '<li><b>Salt</b>: random text stored next to each hash and mixed in, so two people with the same password get different hashes, and attackers must crack each user separately.</li>' +
      '<li><b>Slow hashes</b>: bcrypt, scrypt, Argon2 are deliberately slow (thousands of guesses a second, not billions).</li>' +
      '<li><b>Long passwords</b>: every extra character multiplies the guesses needed. Passphrases of 4+ random words win.</li>' +
      '<li><b>MFA</b>: a second factor means a cracked password alone isn\'t enough.</li></ul></div>',
    challenges: [
      {
        id: 'pw-1', title: 'The leaked database', xp: 120, type: 'widget',
        brief: '<p>A forum got breached and its user table leaked. The passwords are SHA-256 hashes with <b>no salt</b>. Crack the admin\'s password with the wordlist, then log in as admin.</p>',
        widget: function (el) {
          var rows = LEAK.map(function (u) { return { user: u.user, hash: sha256(u.pass), cracked: null }; });
          el.innerHTML =
            '<div class="tool"><label>users.csv (leaked)</label><div class="tbl-wrap"><table class="tbl" id="leak"></table></div>' +
            '<label for="g">Hash a guess</label><input id="g" placeholder="type a password" autocapitalize="off" spellcheck="false"><pre class="pt small" id="gh"></pre>' +
            '<button id="run">Run wordlist attack (' + WORDLIST.length + ' common passwords)</button><pre class="log" id="log" hidden></pre></div>' +
            '<div class="site"><div class="site-bar">forum.lab/login</div><div class="site-body"><form id="lf"><input id="lu" placeholder="username" autocapitalize="off"><input id="lp" type="password" placeholder="password"><button>Log in</button></form><div id="lr"></div></div></div>';
          var tbl = el.querySelector('#leak');
          function draw() {
            tbl.innerHTML = '<tr><th>user</th><th>sha256(password)</th><th>cracked</th></tr>' + rows.map(function (r) {
              return '<tr><td>' + r.user + '</td><td class="mono">' + r.hash.slice(0, 24) + '&hellip;</td><td>' + (r.cracked ? '<b class="ok">' + esc(r.cracked) + '</b>' : '<span class="muted">?</span>') + '</td></tr>';
            }).join('');
          }
          draw();
          var g = el.querySelector('#g'), gh = el.querySelector('#gh');
          function guess() {
            var hv = sha256(g.value);
            var hit = rows.filter(function (r) { return r.hash === hv; });
            gh.textContent = g.value ? hv + (hit.length ? '\nMATCH: ' + hit.map(function (r) { r.cracked = g.value; return r.user; }).join(', ') : '') : '';
            if (hit.length) draw();
          }
          g.addEventListener('input', guess);
          var log = el.querySelector('#log'), run = el.querySelector('#run'), timer;
          run.addEventListener('click', function () {
            clearInterval(timer);
            log.hidden = false; log.textContent = '';
            var i = 0;
            run.disabled = true;
            timer = setInterval(function () {
              for (var k = 0; k < 3 && i < WORDLIST.length; k++, i++) {
                var w = WORDLIST[i], hv = sha256(w);
                var hit = rows.filter(function (r) { return r.hash === hv; });
                hit.forEach(function (r) { r.cracked = w; });
                log.textContent += (hit.length ? '[+] ' + w + '  ->  ' + hit.map(function (r) { return r.user; }).join(', ') + '\n' : '[-] ' + w + '\n');
              }
              log.scrollTop = log.scrollHeight;
              draw();
              if (i >= WORDLIST.length) {
                clearInterval(timer); run.disabled = false;
                var left = rows.filter(function (r) { return !r.cracked; }).length;
                log.textContent += '\nDone. ' + (rows.length - left) + ' of ' + rows.length + ' cracked in ' + WORDLIST.length + ' guesses.';
                log.scrollTop = log.scrollHeight;
              }
            }, 30);
          });
          el.querySelector('#lf').addEventListener('submit', function (e) {
            e.preventDefault();
            var u = el.querySelector('#lu').value.trim(), p = el.querySelector('#lp').value;
            var acc = LEAK.filter(function (x) { return x.user === u && x.pass === p; })[0];
            var out = el.querySelector('#lr');
            if (!acc) out.innerHTML = '<p class="bad">Invalid username or password.</p>';
            else if (acc.user === 'admin') out.innerHTML = '<p class="ok">Welcome back, admin. Moderator key: <code>FLAG{unsalted_hashes_crack_fast}</code></p>';
            else out.innerHTML = '<p>Logged in as ' + esc(acc.user) + '. Nothing interesting here.</p>';
          });
        },
        flag: 'FLAG{unsalted_hashes_crack_fast}',
        hints: ['Press the wordlist attack button and watch which hashes match.', 'The admin\'s password is in the list. Log in with username <code>admin</code> and that password.'],
        learned: '<p>Three of four passwords fell to a list of 60 guesses. Real attackers use lists of billions. Only bob\'s random 12-character password survived.</p>' +
          '<p>Did you notice alice and carol had <b>identical hashes</b>? Without salt, cracking one cracks both, and an attacker can tell who shares a password at a glance. With salt, their hashes would look completely different.</p>' +
          '<p><b>Defence:</b> store passwords with Argon2 or bcrypt (salted and slow by design). As a user: a password manager, unique passwords everywhere, and MFA.</p>'
      },
      {
        id: 'pw-2', title: 'Length beats complexity', xp: 100, type: 'widget',
        brief: '<p>An attacker has a GPU rig making <b>100 billion</b> guesses a second against a fast hash. Make a password that would take them <b>over 100 years</b> to brute-force and isn\'t in any wordlist. Don\'t use a real password of yours.</p>',
        widget: function (el) {
          el.innerHTML = '<div class="tool"><label for="pw">Test password</label><input id="pw" placeholder="try: correct horse battery staple" autocapitalize="off" spellcheck="false" autocomplete="off">' +
            '<div class="meter"><i id="mbar"></i></div><dl class="stats" id="st"></dl><p id="res"></p></div>';
          var pw = el.querySelector('#pw'), st = el.querySelector('#st'), res = el.querySelector('#res'), bar = el.querySelector('#mbar');
          function human(sec) {
            if (sec < 1) return 'instantly';
            var u = [['years', 31557600], ['days', 86400], ['hours', 3600], ['minutes', 60], ['seconds', 1]];
            for (var i = 0; i < u.length; i++) if (sec >= u[i][1]) {
              var v = sec / u[i][1];
              if (u[i][0] === 'years' && v > 1e6) return v.toExponential(1).replace('e+', ' x 10^') + ' years';
              return Math.round(v).toLocaleString() + ' ' + u[i][0];
            }
          }
          function upd() {
            var p = pw.value, pool = 0;
            if (/[a-z]/.test(p)) pool += 26;
            if (/[A-Z]/.test(p)) pool += 26;
            if (/[0-9]/.test(p)) pool += 10;
            if (/[^a-zA-Z0-9]/.test(p)) pool += 33;
            var base = p.toLowerCase().replace(/[^a-z]+$/, '').replace(/^[^a-z]+/, '');
            var listed = WORDLIST.indexOf(p.toLowerCase()) > -1 || (base.length > 2 && WORDLIST.indexOf(base) > -1);
            var combos = Math.pow(pool, p.length);
            var fast = listed ? 0 : combos / 2 / 1e11, slow = listed ? 0 : combos / 2 / 1e4;
            st.innerHTML = p ? '<dt>Length</dt><dd>' + p.length + '</dd><dt>Character pool</dt><dd>' + pool + '</dd>' +
              '<dt>Combinations</dt><dd>' + (combos > 1e6 ? combos.toExponential(1).replace('e+', ' x 10^') : Math.round(combos).toLocaleString()) + '</dd>' +
              '<dt>Fast hash (SHA-256)</dt><dd>' + human(fast) + '</dd><dt>Slow hash (bcrypt)</dt><dd>' + human(slow) + '</dd>' : '';
            var yrs = fast / 31557600;
            bar.style.width = Math.min(100, Math.log10(1 + fast) * 100 / 10.5) + '%';
            bar.className = yrs >= 100 ? 'good' : yrs > 0.01 ? 'mid' : '';
            if (!p) res.innerHTML = '';
            else if (listed) res.innerHTML = '<span class="bad">That is in a common-password wordlist (or is one with numbers stuck on). Cracked in the first second.</span>';
            else if (yrs >= 100) res.innerHTML = '<span class="ok">Survives a fast-hash attack. Flag: <code>FLAG{long_passphrases_win}</code></span>';
            else res.innerHTML = 'Not yet. Try making it <b>longer</b> rather than weirder.';
          }
          pw.addEventListener('input', upd); upd();
        },
        flag: 'FLAG{long_passphrases_win}',
        hints: ['Compare adding one symbol versus adding four more lowercase letters. Which grows the combinations faster?', 'Four or five random words in a row, like <code>tulip anchor gravy velvet</code>, usually does it.'],
        learned: '<p>Combinations = pool<sup>length</sup>. Length is the exponent, so each character multiplies the work. <code>P@ss1!</code> looks complex but is short, and attackers\' rules already try swaps like @ for a and ! on the end.</p>' +
          '<p>This calculator is optimistic: it assumes random characters. Real cracking tools try words, names, dates and patterns first, which is why the words in a passphrase must be <b>random</b>, not a song lyric.</p>' +
          '<p>Also see the slow-hash row: the same password lasts millions of times longer when the site uses bcrypt. Good security needs both sides doing their part.</p>'
      }
    ]
  });

  // ---------------------------------------------------------------- 4
  var TARGET = 'target.lab', TARGET_IP = '10.10.14.7';
  var PAGES = {
    '/': { headers: ['HTTP/1.1 200 OK', 'Server: nginx/1.18.0 (Ubuntu)', 'Content-Type: text/html; charset=UTF-8', 'X-Powered-By: PHP/7.4.3', 'X-Dev-Note: FLAG{always_read_the_headers}', 'Set-Cookie: PHPSESSID=8f2b1c0e; path=/'],
      body: '<!DOCTYPE html>\n<html>\n<head><title>Larkspur Logistics</title></head>\n<body>\n  <h1>Larkspur Logistics</h1>\n  <p>Moving freight across the region since 1998.</p>\n  <!-- TODO: remove the dev header before launch -->\n  <a href="/contact">Contact</a>\n</body>\n</html>' },
    '/robots.txt': { body: 'User-agent: *\nDisallow: /staff-portal-2019/\nDisallow: /cgi-bin/' },
    '/staff-portal-2019/': { body: '<!DOCTYPE html>\n<html>\n<body>\n  <h2>Staff portal (old)</h2>\n  <p>This page has moved. Please use the new intranet.</p>\n  <!-- dev: temp login for the migration is migrate / FLAG{robots_txt_is_a_map} -->\n</body>\n</html>' },
    '/contact': { body: '<html><body><p>Email: hello@target.lab</p></body></html>' },
    '/admin/': { status: '403 Forbidden', body: '<h1>403 Forbidden</h1>' },
    '/backup/': { body: '<html><body><h1>Index of /backup/</h1>\n<pre>\n<a href="site-2019.tar.gz">site-2019.tar.gz</a>   12-Mar-2019   8.1M\n<a href="db.sql.old">db.sql.old</a>         02-Jul-2021    14K\n</pre></body></html>' },
    '/backup/db.sql.old': { body: '-- MySQL dump 10.13\n-- Host: localhost    Database: larkspur\nCREATE TABLE users (id int, username varchar(50), password varchar(255));\nINSERT INTO users VALUES (1,\'admin\',\'$2y$10$Q9...\');\n-- note to self: FLAG{forced_browsing_finds_backups}' },
    '/backup/site-2019.tar.gz': { body: '(binary data)' }
  };
  var DIRB_LIST = ['admin', 'backup', 'cgi-bin', 'config', 'images', 'login', 'old', 'test', 'uploads', 'wp-admin', '.git', 'api'];

  function netShell() {
    function host(h) {
      h = (h || '').replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
      return h === TARGET || h === TARGET_IP ? TARGET : null;
    }
    function path(u) {
      var p = u.replace(/^https?:\/\//, '');
      var i = p.indexOf('/');
      p = i < 0 ? '/' : p.slice(i);
      if (PAGES[p]) return p;
      if (PAGES[p + '/']) return p + '/';
      return p;
    }
    return {
      user: 'student', host: 'kali',
      intro: 'Your attack box is on the lab network. The target is ' + TARGET + ' (' + TARGET_IP + '). Type "help".',
      fs: { '/home/student/scope.txt': 'Authorised targets: ' + TARGET + ' (' + TARGET_IP + ') only.\nAnything else is out of scope.' },
      commands: {
        nmap: function (args) {
          var t = args.filter(function (a) { return a[0] !== '-'; })[0];
          if (!t) throw new Error('usage: nmap <host>   e.g. nmap ' + TARGET);
          if (!host(t)) return 'Starting Nmap 7.94\nNote: Host seems down.\n(Also: only scan targets you are authorised to test. See scope.txt.)';
          return 'Starting Nmap 7.94 ( https://nmap.org )\nNmap scan report for ' + TARGET + ' (' + TARGET_IP + ')\nHost is up (0.0021s latency).\nNot shown: 996 closed tcp ports\n' +
            'PORT     STATE    SERVICE  VERSION\n22/tcp   open     ssh      OpenSSH 8.2p1 Ubuntu\n80/tcp   open     http     nginx 1.18.0\n2121/tcp open     ftp?\n3306/tcp filtered mysql\n\nNmap done: 1 IP address (1 host up) scanned in 4.12 seconds';
        },
        nc: function (args) {
          var a = args.filter(function (x) { return x[0] !== '-'; });
          if (a.length < 2) throw new Error('usage: nc <host> <port>   connects and prints what the service says first');
          if (!host(a[0])) return 'nc: connect to ' + a[0] + ' failed: no route to host';
          var banners = {
            22: 'SSH-2.0-OpenSSH_8.2p1 Ubuntu-4ubuntu0.5',
            80: 'HTTP/1.1 400 Bad Request\nServer: nginx/1.18.0 (Ubuntu)',
            2121: '220 (vsFTPd 2.3.4)\n220-Larkspur internal file drop. Support ref: FLAG{banner_grabbing_101}',
            3306: '(no response: filtered by a firewall)'
          };
          return banners[a[1]] || 'nc: connect to ' + a[0] + ' port ' + a[1] + ' (tcp) failed: Connection refused';
        },
        curl: function (args) {
          var head = args.indexOf('-I') > -1, inc = args.indexOf('-i') > -1;
          var url = args.filter(function (x) { return x[0] !== '-'; })[0];
          if (!url) throw new Error('usage: curl [-I] <url>   e.g. curl http://' + TARGET + '/');
          if (!host(url)) return 'curl: (6) Could not resolve host: ' + url.replace(/^https?:\/\//, '').split('/')[0];
          var p = path(url), page = PAGES[p];
          var status = page ? (page.status || '200 OK') : '404 Not Found';
          var hdr = page && page.headers ? page.headers : ['HTTP/1.1 ' + status, 'Server: nginx/1.18.0 (Ubuntu)', 'Content-Type: text/html'];
          var body = page ? page.body : '<html><body><h1>404 Not Found</h1></body></html>';
          if (head) return hdr.join('\n');
          return (inc ? hdr.join('\n') + '\n\n' : '') + body;
        },
        dirb: function (args) {
          var url = args[0];
          if (!url) throw new Error('usage: dirb <url>   tries common folder names, e.g. dirb http://' + TARGET);
          if (!host(url)) return 'dirb: could not connect to ' + url;
          var out = ['DIRB v2.22', 'URL_BASE: http://' + TARGET + '/', 'WORDLIST: common.txt (' + DIRB_LIST.length + ' words)', '', '---- Scanning URL: http://' + TARGET + '/ ----'];
          DIRB_LIST.forEach(function (w) {
            var pg = PAGES['/' + w + '/'] || PAGES['/' + w];
            if (pg) out.push('+ http://' + TARGET + '/' + w + '/ (CODE:' + (pg.status ? pg.status.split(' ')[0] : '200') + ')');
          });
          out.push('', 'FOUND: ' + (out.length - 5) + ' directories');
          return out.join('\n');
        },
        ping: function (args) {
          if (!host(args[0])) return 'ping: ' + (args[0] || '') + ': Name or service not known';
          return 'PING ' + TARGET + ' (' + TARGET_IP + ') 56 bytes of data.\n64 bytes from ' + TARGET_IP + ': icmp_seq=1 ttl=63 time=2.1 ms\n64 bytes from ' + TARGET_IP + ': icmp_seq=2 ttl=63 time=1.9 ms';
        }
      }
    };
  }

  H.modules.push({
    id: 'recon', num: 4, color: '#0891b2', title: 'Recon', tag: 'Scan ports, grab banners, and read what servers give away.',
    lesson:
      '<p><b>Reconnaissance</b> is gathering information before attacking. Professionals spend most of their time here, because the more you know, the less you have to guess.</p>' +
      '<div class="concept"><h3>Ports and services</h3><p>A server has 65,535 numbered <b>ports</b>, like doors. Programs listen on them: 22 is SSH (remote login), 80 is HTTP (web), 443 is HTTPS, 3306 is MySQL. ' +
      '<code>nmap</code> knocks on doors to see which are open. Many services announce their name and version when you connect, called a <b>banner</b>. <code>nc</code> (netcat) connects so you can read it.</p>' +
      '<pre>nmap target.lab          # which ports are open?\nnc target.lab 22         # what does port 22 say?</pre></div>' +
      '<div class="concept"><h3>How the web talks</h3><p>Your browser sends a <b>request</b> (GET /page) and the server sends a <b>response</b>: a status code (200 OK, 404 Not Found, 403 Forbidden), <b>headers</b> (metadata), and a <b>body</b> (the HTML). ' +
      '<code>curl</code> does this from the terminal and shows you everything, including the HTML comments browsers hide.</p>' +
      '<pre>curl http://target.lab/            # the page source\ncurl -I http://target.lab/         # headers only\ncurl http://target.lab/robots.txt</pre></div>' +
      '<div class="concept"><h3>Hidden paths</h3><p><code>robots.txt</code> asks search engines not to index some paths, which also tells attackers where to look. ' +
      'Tools like <code>dirb</code> guess common folder names (<b>forced browsing</b>) to find pages nobody linked to.</p></div>' +
      '<div class="concept warn"><h3>Scope</h3><p>Scanning is the step that most often gets people in trouble. Only scan hosts you are authorised to test. Here that is <code>target.lab</code>.</p></div>',
    challenges: [
      {
        id: 'recon-1', title: 'Knock on every door', xp: 100, type: 'shell', shell: netShell,
        brief: '<p>Scan <code>target.lab</code>. One open port is running something unusual. Connect to it and read its banner.</p>',
        flag: 'FLAG{banner_grabbing_101}',
        hints: ['Run <code>nmap target.lab</code>. Which port is not a standard number?', '<code>nc target.lab 2121</code>'],
        learned: '<p>Port 2121 is a non-standard port for FTP, and the banner gave away the exact software: <b>vsFTPd 2.3.4</b>. That version is infamous: in 2011 someone slipped a backdoor into its source code. A tester who sees this banner checks a vulnerability database (search "vsftpd 2.3.4 CVE") and knows exactly what to try next.</p>' +
          '<p><b>Defence:</b> close ports you don\'t need, keep software patched, and hide version numbers in banners.</p>'
      },
      {
        id: 'recon-2', title: 'Please do not look here', xp: 100, type: 'shell', shell: netShell,
        brief: '<p>The website on <code>target.lab</code> has a <code>robots.txt</code>. See what it asks search engines to avoid, then visit it yourself and read the page source.</p>',
        flag: 'FLAG{robots_txt_is_a_map}',
        hints: ['<code>curl http://target.lab/robots.txt</code>', 'Request the disallowed path with <code>curl</code> and read the HTML comment.'],
        learned: '<p><code>robots.txt</code> is a polite request, not a lock. Listing a secret path there advertises it. And HTML comments ship to every visitor: your browser hides them, <code>curl</code> and "View source" don\'t.</p><p><b>Defence:</b> protect private pages with real authentication, and strip developer comments in the build.</p>'
      },
      {
        id: 'recon-3', title: 'Forced browsing', xp: 110, type: 'shell', shell: netShell,
        brief: '<p>Nobody links to it, but there is more on this web server. Use <code>dirb</code> to guess common folder names, then dig into what it finds.</p>',
        flag: 'FLAG{forced_browsing_finds_backups}',
        hints: ['<code>dirb http://target.lab</code>', 'A folder called backup with a directory listing? <code>curl http://target.lab/backup/</code>, then fetch the old database file.'],
        learned: '<p>Two mistakes stacked: a backup left on a public web server, and <b>directory listing</b> turned on so the server printed every file in the folder. Database dumps often contain password hashes (module 3).</p><p><code>/admin/</code> returned 403 Forbidden: that means it exists. Testers note that too.</p><p><b>Defence:</b> backups go off the web server, directory listing off.</p>'
      },
      {
        id: 'recon-4', title: 'Read the headers', xp: 80, type: 'shell', shell: netShell,
        brief: '<p>A developer comment on the home page mentions a "dev header". Headers are not shown in the page. Fetch them.</p>',
        flag: 'FLAG{always_read_the_headers}',
        hints: ['<code>curl -I</code> shows only the response headers.', '<code>curl -I http://target.lab/</code>'],
        learned: '<p>Headers leaked a debug note, plus <code>X-Powered-By: PHP/7.4.3</code> and <code>Server: nginx/1.18.0</code>: exact versions an attacker can look up. This category is called <b>security misconfiguration</b>.</p><p><b>Defence:</b> turn off version headers and remove debug output before going live.</p>'
      }
    ]
  });

  // ---------------------------------------------------------------- 5
  function bankDB() {
    return {
      users: { cols: ['id', 'username', 'password', 'role'], rows: [
        { id: 1, username: 'admin', password: 'Xk#9!pL2vQ', role: 'admin' },
        { id: 2, username: 'jsmith', password: 'summer2024', role: 'customer' },
        { id: 3, username: 'mlee', password: 'Tr0ub4dor&3', role: 'customer' }
      ] }
    };
  }
  function shopDB() {
    var t = {
      products: { cols: ['id', 'name', 'price', 'stock'], rows: [
        { id: 1, name: 'Trail Shoes', price: '129.00', stock: 12 }, { id: 2, name: 'Rain Shell', price: '189.00', stock: 4 },
        { id: 3, name: 'Head Torch', price: '49.95', stock: 30 }, { id: 4, name: 'Trail Mix', price: '6.50', stock: 200 },
        { id: 5, name: 'Water Bottle', price: '24.00', stock: 50 }, { id: 6, name: 'Shell Jacket Kids', price: '89.00', stock: 0 }
      ] },
      users: { cols: ['id', 'username', 'password'], rows: [
        { id: 1, username: 'owner', password: '$2y$10$abcdefghijklmnopqrstuv' }, { id: 2, username: 'packer', password: '$2y$10$zyxwvutsrqponmlkjihgfe' }
      ] },
      staff_notes: { cols: ['id', 'note'], rows: [
        { id: 1, note: 'Supplier invoice due Friday' }, { id: 2, note: 'FLAG{union_select_dumps_everything}' }
      ] }
    };
    var names = Object.keys(t);
    t['information_schema.tables'] = { cols: ['table_name', 'table_schema'], rows: names.map(function (n) { return { table_name: n, table_schema: 'shop' }; }) };
    var cols = [];
    names.forEach(function (n) { t[n].cols.forEach(function (c) { cols.push({ table_name: n, column_name: c }); }); });
    t['information_schema.columns'] = { cols: ['table_name', 'column_name'], rows: cols };
    return t;
  }

  function queryBox(sql) {
    return '<div class="query"><span>Server runs:</span><code>' + esc(sql) + '</code></div>';
  }

  // XSS sandbox: the guestbook page is rendered in a sandboxed iframe with no
  // same-origin access and a CSP that blocks all network requests, so any
  // script the learner writes is trapped inside it.
  function xssFrame(container, commentsHtml, flag, onAlert) {
    var prelude = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:">' +
      '<script>(function(){var send=function(t){parent.postMessage({hacklab:"alert",text:String(t)},"*")};' +
      'try{Object.defineProperty(document,"cookie",{get:function(){return "session=' + flag + '; role=admin"},set:function(){}})}catch(e){}' +
      'window.alert=send;window.confirm=function(t){send(t);return true};window.prompt=function(t){send(t);return ""};' +
      'window.print=function(){send("print()")};})();<\/script>' +
      '<style>body{font:14px system-ui,sans-serif;margin:0;padding:12px;background:#fffdf7;color:#222}h2{margin:0 0 8px;font-size:16px}.c{border-top:1px solid #e6dfcf;padding:8px 0}.c b{color:#8a5a00}</style>';
    var f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('title', 'Guestbook as the admin sees it');
    f.className = 'xss-frame';
    f.srcdoc = '<!DOCTYPE html><html><head>' + prelude + '</head><body><h2>Guestbook: admin review queue</h2>' + commentsHtml + '</body></html>';
    container.innerHTML = '';
    container.appendChild(f);
    function onMsg(e) {
      if (e.source !== f.contentWindow || !e.data || e.data.hacklab !== 'alert') return;
      onAlert(e.data.text);
    }
    window.addEventListener('message', onMsg);
    var obs = new MutationObserver(function () { if (!document.body.contains(f)) { window.removeEventListener('message', onMsg); obs.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  function xssWidget(filter, flag) {
    return function (el) {
      var comments = [{ who: 'Priya', text: 'Lovely cafe, the scones are great!' }, { who: 'Tom', text: 'Wifi password please?' }];
      el.innerHTML = '<div class="site"><div class="site-bar">cafe.lab/guestbook</div><div class="site-body">' +
        '<form id="gf"><input id="gn" placeholder="your name" value="hacker" autocapitalize="off"><textarea id="gt" rows="3" placeholder="leave a comment" autocapitalize="off" spellcheck="false"></textarea><button>Post comment</button></form>' +
        '<p class="muted small" id="gnote"></p></div></div><label class="lbl">Admin\'s browser (sandboxed)</label><div id="gframe"></div><div class="popup" id="pop" hidden></div>';
      var frame = el.querySelector('#gframe'), pop = el.querySelector('#pop'), note = el.querySelector('#gnote');
      function render() {
        var html = comments.map(function (c) {
          var body = c.mine ? filter(c.text) : esc(c.text);
          return '<div class="c"><b>' + esc(c.who) + ':</b> ' + body + '</div>';
        }).join('');
        xssFrame(frame, html, flag, function (t) {
          pop.hidden = false;
          pop.innerHTML = '<div><b>cafe.lab says</b><pre></pre><button>OK</button></div>';
          pop.querySelector('pre').textContent = t;
          pop.querySelector('button').onclick = function () { pop.hidden = true; };
        });
      }
      render();
      el.querySelector('#gf').addEventListener('submit', function (e) {
        e.preventDefault();
        var t = el.querySelector('#gt').value;
        if (!t.trim()) return;
        comments.push({ who: el.querySelector('#gn').value || 'anon', text: t, mine: true });
        note.textContent = filter === xssFilters.none ? 'Posted. The admin\'s browser just loaded it.' : 'Posted. The server "cleaned" your comment to: ' + filter(t);
        el.querySelector('#gt').value = '';
        render();
      });
    };
  }
  var xssFilters = {
    none: function (t) { return t; },
    noScript: function (t) { return t.replace(/<\s*\/?\s*script[^>]*>/gi, ''); }
  };

  H.modules.push({
    id: 'web', num: 5, color: '#ea580c', title: 'Web attacks', tag: 'SQL injection, XSS and IDOR against fake websites.',
    lesson:
      '<p>Most real-world breaches start with a web app. The root cause is nearly always the same: <b>the app trusts input from the user</b>.</p>' +
      '<div class="concept"><h3>SQL injection</h3><p>Apps store data in databases and ask for it in <b>SQL</b>:</p><pre>SELECT * FROM users WHERE username = \'blake\' AND password = \'hunter2\'</pre>' +
      '<p>If the app glues your input straight into that text, a single quote <code>\'</code> ends the string early and whatever follows becomes <b>code</b>. ' +
      '<code>--</code> starts a comment, so the rest of the query is ignored. <code>OR 1=1</code> is always true.</p></div>' +
      '<div class="concept"><h3>Cross-site scripting (XSS)</h3><p>If a site shows your input as raw HTML, you can post a <code>&lt;script&gt;</code>. It then runs in <i>other people\'s</i> browsers, as them, on that site: it can read their session cookie and act as them.</p></div>' +
      '<div class="concept"><h3>IDOR (insecure direct object reference)</h3><p>The URL says <code>?id=1042</code> and you are allowed to see invoice 1042. Does the server check you own invoice 1041 before showing it? Often, no.</p></div>' +
      '<div class="concept"><h3>The fixes</h3><ul><li><b>Parameterised queries</b>: input is sent separately from the SQL and can never become code.</li><li><b>Output encoding</b>: turn <code>&lt;</code> into <code>&amp;lt;</code> so input displays as text.</li><li><b>Authorisation checks</b> on every request, on the server.</li></ul></div>',
    challenges: [
      {
        id: 'web-1', title: 'Log in without a password', xp: 150, type: 'widget',
        brief: '<p>Bluefin Bank\'s login builds its SQL by gluing your input into a string. The live query is shown under the form (real sites don\'t show you this, but error messages often leak it). Log in as <b>admin</b> without knowing the password.</p>',
        widget: function (el) {
          var db = bankDB();
          el.innerHTML = '<div class="site"><div class="site-bar">bluefin.lab/login</div><div class="site-body"><form id="bf"><input id="bu" placeholder="username" autocapitalize="off" spellcheck="false"><input id="bp" placeholder="password" autocapitalize="off" spellcheck="false"><button>Log in</button></form><div id="br"></div></div></div><div id="bq"></div>';
          var bu = el.querySelector('#bu'), bp = el.querySelector('#bp'), bq = el.querySelector('#bq'), br = el.querySelector('#br');
          function sql() { return "SELECT * FROM users WHERE username = '" + bu.value + "' AND password = '" + bp.value + "'"; }
          function show() { bq.innerHTML = queryBox(sql()); }
          bu.addEventListener('input', show); bp.addEventListener('input', show); show();
          el.querySelector('#bf').addEventListener('submit', function (e) {
            e.preventDefault();
            try {
              var r = H.sql(sql(), db);
              if (!r.rows.length) { br.innerHTML = '<p class="bad">Invalid username or password.</p>'; return; }
              var u = r.rows[0], ui = r.cols.indexOf('username'), ri = r.cols.indexOf('role');
              var name = ui > -1 ? u[ui] : u[0], role = ri > -1 ? u[ri] : '';
              if (role === 'admin') br.innerHTML = '<p class="ok">Welcome, <b>' + esc(name) + '</b> (admin). Vault code: <code>FLAG{sql_injection_login_bypass}</code></p>';
              else br.innerHTML = '<p>Welcome, ' + esc(name) + '. Balance: $1,204.17. (You wanted admin.)</p>';
            } catch (err) {
              br.innerHTML = '<p class="bad mono small">Database error: ' + esc(err.message) + '</p>';
            }
          });
        },
        flag: 'FLAG{sql_injection_login_bypass}',
        hints: ['Type a single quote <code>\'</code> as the username and watch the query. Your quote closed the string.', 'Username <code>admin\' -- </code> (with spaces) comments out the password check. Or try <code>\' OR 1=1 -- </code>.'],
        learned: '<p>With <code>admin\' -- </code> the server ran <code>WHERE username = \'admin\' -- \' AND password = ...</code>. Everything after <code>--</code> is a comment, so the password check vanished.</p>' +
          '<p>The database error you may have triggered is a second bug: it told you the query structure. Real apps show a generic error.</p>' +
          '<p><b>Fix:</b> parameterised queries. In PHP: <code>$stmt = $pdo-&gt;prepare("SELECT * FROM users WHERE username = ?"); $stmt-&gt;execute([$u]);</code> The database treats <code>?</code> as data only, so a quote is just a character. Then compare a password hash, not the password.</p>'
      },
      {
        id: 'web-2', title: 'Dump the database', xp: 200, type: 'widget',
        brief: '<p>Gearhub\'s product search is injectable too. The results table only shows two columns, but with <code>UNION</code> you can stick rows from <i>any</i> table onto the results. Somewhere in this database is a staff note with a flag.</p>' +
          '<p class="muted">MySQL keeps a list of its own tables in <code>information_schema.tables</code> (column <code>table_name</code>) and their columns in <code>information_schema.columns</code>.</p>',
        widget: function (el) {
          var db = shopDB();
          el.innerHTML = '<div class="site"><div class="site-bar">gearhub.lab/search</div><div class="site-body"><form id="sf"><input id="sq" placeholder="search products" value="shell" autocapitalize="off" spellcheck="false"><button>Search</button></form><div id="sr"></div></div></div><div id="sqq"></div>';
          var sq = el.querySelector('#sq'), sr = el.querySelector('#sr'), qq = el.querySelector('#sqq');
          function sql() { return "SELECT name, price FROM products WHERE name LIKE '%" + sq.value + "%'"; }
          function show() { qq.innerHTML = queryBox(sql()); }
          function search() {
            try {
              var r = H.sql(sql(), db);
              sr.innerHTML = r.rows.length ? '<div class="tbl-wrap"><table class="tbl"><tr><th>Product</th><th>Price</th></tr>' + r.rows.map(function (row) {
                return '<tr><td>' + esc(row[0]) + '</td><td>' + (row.length > 1 ? esc(row[1]) : '') + '</td></tr>';
              }).join('') + '</table></div>' : '<p class="muted">No products found.</p>';
            } catch (err) {
              sr.innerHTML = '<p class="bad mono small">Database error: ' + esc(err.message) + '</p>';
            }
          }
          sq.addEventListener('input', show);
          el.querySelector('#sf').addEventListener('submit', function (e) { e.preventDefault(); search(); });
          show(); search();
        },
        flag: 'FLAG{union_select_dumps_everything}',
        hints: ['A UNION needs the same number of columns as the original query (2). Start with: <code>\' UNION SELECT table_name, 1 FROM information_schema.tables -- </code>',
          'Found a table that looks interesting? List its columns: <code>\' UNION SELECT column_name, 1 FROM information_schema.columns WHERE table_name = \'staff_notes\' -- </code>',
          'Now read it: <code>\' UNION SELECT note, id FROM staff_notes -- </code>'],
        learned: '<p>That is how real breaches dump whole databases from one search box: find the column count, list the tables, list the columns, read the data. Tools like <b>sqlmap</b> automate exactly these steps.</p>' +
          '<p>Notice the app never meant to show the <code>users</code> table either. SQL injection gives the attacker the app\'s database permissions, not the app\'s intended behaviour.</p>' +
          '<p><b>Fix:</b> parameterised queries again, plus give the app\'s database account only the permissions it needs.</p>'
      },
      {
        id: 'web-3', title: 'Steal the admin\'s cookie', xp: 150, type: 'widget',
        brief: '<p>Café guestbook comments are shown to the admin as raw HTML. The admin\'s session cookie is the flag. Post a comment that runs JavaScript in the admin\'s browser and pops up <code>document.cookie</code>.</p>' +
          '<p class="muted">The admin\'s browser below is a locked sandbox: your script can\'t reach this page, your real cookies, or the internet.</p>',
        widget: xssWidget(xssFilters.none, 'FLAG{xss_runs_in_their_browser}'),
        flag: 'FLAG{xss_runs_in_their_browser}',
        hints: ['HTML <code>&lt;script&gt;</code> tags run JavaScript. <code>alert(...)</code> shows a pop-up.', 'Post: <code>&lt;script&gt;alert(document.cookie)&lt;/script&gt;</code>'],
        learned: '<p>Your comment became part of the page, so the admin\'s browser ran it with the admin\'s privileges. A real attacker wouldn\'t pop an alert. They would quietly send the cookie to their own server, then paste it into their browser and <b>be</b> the admin. This is <b>stored XSS</b>.</p>' +
          '<p><b>Fix:</b> encode output (<code>&lt;</code> becomes <code>&amp;lt;</code>) so input shows as text, mark session cookies <code>HttpOnly</code> so scripts can\'t read them, and add a Content Security Policy.</p>'
      },
      {
        id: 'web-4', title: 'Beat the filter', xp: 175, type: 'widget',
        brief: '<p>The café "fixed" it: the server now deletes any <code>&lt;script&gt;</code> tag. But scripts can run from lots of places in HTML. Get <code>document.cookie</code> again.</p>',
        widget: xssWidget(xssFilters.noScript, 'FLAG{blocklists_always_leak}'),
        flag: 'FLAG{blocklists_always_leak}',
        hints: ['HTML elements can run code on events, like an image that fails to load: <code>onerror</code>.', 'Post: <code>&lt;img src=x onerror=alert(document.cookie)&gt;</code>'],
        learned: '<p>Blocking bad words is a <b>blocklist</b>, and attackers only need one thing you forgot: <code>onerror</code>, <code>onload</code>, <code>&lt;svg&gt;</code>, <code>javascript:</code> links, odd capitalisation, and hundreds more.</p><p><b>Fix:</b> don\'t filter, encode. Or if you must allow some HTML, use a well-tested sanitiser library with an <b>allowlist</b> of safe tags.</p>'
      },
      {
        id: 'web-5', title: 'Someone else\'s invoice', xp: 120, type: 'widget',
        brief: '<p>You are logged in to Larkspur\'s billing portal as customer <b>student</b>. Your invoice is open. The company\'s first ever invoice was an internal one. Have a look at it.</p>',
        widget: function (el) {
          var names = ['Ava Chen', 'Liam Ford', 'Noah Patel', 'Mia Rossi', 'Zoe Kim'];
          function inv(id) {
            if (id === 1042) return { to: 'student (you)', item: 'Hacklab course', amt: '$0.00' };
            if (id === 1001) return { to: 'INTERNAL: Larkspur admin', item: 'Root server credentials. Ref: FLAG{idor_change_the_number}', amt: '$0.00' };
            if (id > 1001 && id < 1060) return { to: names[id % names.length], item: 'Freight, ' + (id % 7 + 1) + ' pallets', amt: '$' + (id * 3 % 900 + 100) + '.00' };
            return null;
          }
          el.innerHTML = '<div class="site"><form class="site-bar url" id="uf"><span>https://billing.lab/invoice?id=</span><input id="uid" value="1042" inputmode="numeric" aria-label="Invoice id"><button>Go</button></form><div class="site-body" id="ib"></div></div>';
          function go() {
            var id = parseInt(el.querySelector('#uid').value, 10), v = inv(id), ib = el.querySelector('#ib');
            ib.innerHTML = v ? '<h3>Invoice #' + id + '</h3><dl class="stats"><dt>Billed to</dt><dd>' + esc(v.to) + '</dd><dt>Item</dt><dd>' + esc(v.item) + '</dd><dt>Amount</dt><dd>' + v.amt + '</dd></dl>' : '<p class="bad">404: invoice not found.</p>';
          }
          el.querySelector('#uf').addEventListener('submit', function (e) { e.preventDefault(); go(); });
          go();
        },
        flag: 'FLAG{idor_change_the_number}',
        hints: ['Look at the number in the address bar. What happens if you change it?', 'Invoice numbers count up. Try <code>1001</code>.'],
        learned: '<p>The server checked that you were logged in, but not that the invoice was <b>yours</b>. That\'s <b>IDOR</b>, part of "broken access control", the number one web risk on the OWASP list. It needs no tools at all, which is why it is so common in bug bounty reports, including real breaches like the 2022 Optus incident, which was widely reported as involving an unauthenticated API with sequential customer IDs.</p>' +
          '<p><b>Fix:</b> on every request, the server checks the logged-in user owns the record. Random IDs help a little but are not a fix on their own.</p>'
      },
      {
        id: 'web-6', title: 'Patch it', xp: 100, type: 'quiz',
        brief: '<p>Attacking is half the job. Pick the real fix for each bug you exploited.</p>',
        quiz: [
          { q: 'Login SQL injection. The best fix?', options: ['Remove quotes from user input', 'Use parameterised queries (prepared statements)', 'Hide the database error message'], answer: 1, why: 'Input is sent separately from the SQL, so it can never become code. Stripping quotes breaks names like O\'Brien and misses other tricks; hiding errors only hides the symptom.', hint: 'One option fixes the cause; the others patch symptoms.' },
          { q: 'Stored XSS in the guestbook. The best fix?', options: ['Block the word "script"', 'Encode output so < shows as &lt;', 'Limit comments to 100 characters'], answer: 1, why: 'Encoding makes the browser display input as text. You saw blocklists fail in "Beat the filter".', hint: 'You already beat one of these.' },
          { q: 'The invoice IDOR. The best fix?', options: ['Check on the server that the invoice belongs to the logged-in user', 'Hide the id from the URL by using a POST form', 'Disable right-click'], answer: 0, why: 'Only a server-side ownership check works. Anything in the browser can be changed by the user.', hint: 'Assume the user controls everything their browser sends.' },
          { q: 'The leaked forum hashes. The best fix?', options: ['SHA-256 twice', 'Encrypt passwords with a key on the server', 'Argon2 or bcrypt with a unique salt per user'], answer: 2, why: 'Purpose-built slow, salted password hashes. Encryption can be reversed by whoever steals the key; double SHA-256 is still fast.', hint: 'You want slow and salted.' }
        ],
        learned: '<p>Notice the pattern: every fix stops the server from trusting the client. That one principle prevents most of the OWASP Top 10.</p>'
      }
    ]
  });

  // ---------------------------------------------------------------- 6
  H.modules.push({
    id: 'next', num: 6, color: '#ca8a04', title: 'Where next', tag: 'The OWASP Top 10, and real places to keep practising legally.',
    lesson:
      '<p>The <b>OWASP Top 10</b> is the industry\'s list of the most critical web app risks, updated every few years. The current edition (2025):</p>' +
      '<ol class="owasp"><li><b>Broken Access Control</b>: users reach things they shouldn\'t (your IDOR)</li><li><b>Security Misconfiguration</b>: debug headers, directory listing, defaults</li>' +
      '<li><b>Software Supply Chain Failures</b>: vulnerable or tampered dependencies</li><li><b>Cryptographic Failures</b>: weak or missing crypto (your unsalted hashes)</li>' +
      '<li><b>Injection</b>: SQL injection, XSS, command injection</li><li><b>Insecure Design</b>: flaws baked in before any code</li>' +
      '<li><b>Authentication Failures</b>: weak logins, no MFA, brute force allowed</li><li><b>Software or Data Integrity Failures</b>: trusting unverified updates and data</li>' +
      '<li><b>Security Logging and Alerting Failures</b>: nobody notices the attack (your auth.log)</li><li><b>Mishandling of Exceptional Conditions</b>: errors that leak data or fail open</li></ol>' +
      '<div class="concept"><h3>Keep practising (free and legal)</h3><ul>' +
      '<li><a href="https://overthewire.org/wargames/bandit/" rel="noopener">OverTheWire: Bandit</a>: real Linux over SSH, the natural next step after module 1.</li>' +
      '<li><a href="https://portswigger.net/web-security" rel="noopener">PortSwigger Web Security Academy</a>: the best free web hacking course, with labs for everything in module 5 and far more.</li>' +
      '<li><a href="https://picoctf.org/" rel="noopener">picoCTF</a>: beginner CTF challenges from Carnegie Mellon, open all year.</li>' +
      '<li><a href="https://tryhackme.com/" rel="noopener">TryHackMe</a>: guided rooms in the browser (free tier). <a href="https://www.hackthebox.com/" rel="noopener">Hack The Box</a> when you want harder.</li>' +
      '<li><a href="https://owasp.org/www-project-juice-shop/" rel="noopener">OWASP Juice Shop</a>: a deliberately broken web shop to run on your own computer.</li>' +
      '<li><a href="https://downunderctf.com/" rel="noopener">DownUnderCTF</a>: Australia\'s big annual CTF, beginner-friendly categories included.</li></ul></div>' +
      '<div class="concept"><h3>Tools worth learning</h3><p>Kali Linux (in a virtual machine), nmap, Burp Suite Community (intercepts web traffic), Wireshark, and Python for writing your own scripts.</p></div>',
    challenges: [{
      id: 'next-quiz', title: 'Name that risk', xp: 100, type: 'quiz',
      brief: '<p>Match each thing you did in Hacklab to its OWASP Top 10 category.</p>',
      quiz: [
        { q: 'Changing ?id=1042 to ?id=1001 to read another customer\'s invoice.', options: ['Injection', 'Broken Access Control', 'Insecure Design'], answer: 1, why: 'The server failed to check you were allowed to see that record.' },
        { q: 'admin\' -- in the login box.', options: ['Injection', 'Authentication Failures', 'Security Misconfiguration'], answer: 0, why: 'Your input was run as SQL code.' },
        { q: 'X-Dev-Note and X-Powered-By headers giving away secrets and versions.', options: ['Cryptographic Failures', 'Security Misconfiguration', 'Software Supply Chain Failures'], answer: 1, why: 'Debug output and version banners left on in production.' },
        { q: 'Passwords stored as unsalted SHA-256.', options: ['Cryptographic Failures', 'Broken Access Control', 'Injection'], answer: 0, why: 'Wrong crypto for the job: fast and unsalted.' }
      ],
      learned: '<p>You have now used the core moves of a penetration test: recon, exploitation, and explaining the fix. Next stop: Bandit for Linux, then PortSwigger\'s Academy for web. Good hunting, and stay in scope.</p>'
    }]
  });
})();
