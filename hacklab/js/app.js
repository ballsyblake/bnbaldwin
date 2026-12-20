// Hacklab app shell: progress (localStorage), routing (#/...), and the
// home, module and challenge screens. Content lives in content-*.js.
(function () {
  'use strict';
  var H = window.Hack;
  var KEY = 'hacklab.v1';
  var view = document.getElementById('view');
  var state = load();

  var RANKS = [
    [0, 'Visitor'], [150, 'Apprentice'], [400, 'Operator'], [800, 'Specialist'], [1300, 'Pentester'], [1900, 'Red teamer']
  ];

  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.solved) return s; } catch (e) {}
    return { solved: {}, hints: {}, read: {} };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  function allChallenges() { return H.modules.reduce(function (a, m) { return a.concat(m.challenges.map(function (c) { c.module = m; return c; })); }, []); }
  function find(id) { return allChallenges().filter(function (c) { return c.id === id; })[0]; }
  function xp() { return Object.keys(state.solved).reduce(function (n, k) { return n + (state.solved[k] || 0); }, 0); }
  function rank(x) { var r = RANKS[0]; RANKS.forEach(function (k) { if (x >= k[0]) r = k; }); return r; }
  function nextRank(x) { return RANKS.filter(function (k) { return k[0] > x; })[0]; }
  function worth(c) { var used = state.hints[c.id] || 0; return Math.max(Math.round(c.xp * 0.4), Math.round(c.xp * (1 - 0.15 * used))); }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function h(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }

  function header() {
    var x = xp(), r = rank(x), n = nextRank(x);
    var pct = n ? Math.round(100 * (x - r[0]) / (n[0] - r[0])) : 100;
    document.getElementById('rank').innerHTML =
      '<span class="rk">' + esc(r[1]) + '</span><span class="xp">' + x + ' XP</span>' +
      '<span class="bar" title="' + (n ? (n[0] - x) + ' XP to ' + esc(n[1]) : 'Top rank') + '"><i style="width:' + pct + '%"></i></span>';
  }

  // ---------- screens ----------
  function home() {
    var total = allChallenges().length, done = Object.keys(state.solved).length;
    var html = '<section class="hero"><h1>Learn to hack, <span>legally.</span></h1>' +
      '<p>Short lessons, then hands-on challenges against fake targets that live inside this page. Find the <code>FLAG{...}</code>, paste it in, level up.</p>' +
      '<p class="muted">' + done + ' of ' + total + ' challenges solved. Progress saves on this device.</p></section><div class="mods">';
    H.modules.forEach(function (m) {
      var solved = m.challenges.filter(function (c) { return state.solved[c.id] != null; }).length;
      html += '<a class="mod" href="#/m/' + m.id + '" style="--c:' + m.color + '">' +
        '<span class="num">' + String(m.num).padStart(2, '0') + '</span>' +
        '<h2>' + esc(m.title) + '</h2><p>' + esc(m.tag) + '</p>' +
        '<span class="prog"><i style="width:' + (100 * solved / m.challenges.length) + '%"></i></span>' +
        '<span class="cnt">' + solved + '/' + m.challenges.length + (solved === m.challenges.length ? ' &#10003;' : '') + '</span></a>';
    });
    html += '</div><p class="foot muted">Everything here is simulated. Real systems are off limits unless you own them or have written permission. ' +
      '<button class="link" data-act="reset">Reset progress</button></p>';
    view.innerHTML = html;
  }

  function moduleView(id) {
    var m = H.modules.filter(function (x) { return x.id === id; })[0];
    if (!m) return home();
    state.read[m.id] = true; save();
    var html = '<a class="back" href="#/">&larr; All modules</a>' +
      '<article class="lesson" style="--c:' + m.color + '"><span class="num">Module ' + m.num + '</span><h1>' + esc(m.title) + '</h1>' + m.lesson + '</article>' +
      '<h2 class="sub">Challenges</h2><ol class="chals">';
    m.challenges.forEach(function (c) {
      var s = state.solved[c.id];
      html += '<li><a href="#/c/' + c.id + '" class="' + (s != null ? 'done' : '') + '"><span class="tick">' + (s != null ? '&#10003;' : '') + '</span>' +
        '<span class="t">' + esc(c.title) + '</span><span class="x">' + (s != null ? s : c.xp) + ' XP</span></a></li>';
    });
    view.innerHTML = html + '</ol>';
  }

  function challengeView(id) {
    var c = find(id);
    if (!c) return home();
    var m = c.module;
    var idx = m.challenges.indexOf(c);
    var solved = state.solved[c.id] != null;
    view.innerHTML =
      '<a class="back" href="#/m/' + m.id + '">&larr; ' + esc(m.title) + '</a>' +
      '<article class="chal" style="--c:' + m.color + '">' +
      '<header><span class="num">' + m.num + '.' + (idx + 1) + '</span><h1>' + esc(c.title) + '</h1><span class="x" id="worth"></span></header>' +
      '<div class="brief">' + c.brief + '</div>' +
      '<div class="sandbox" id="sandbox"></div>' +
      (c.type === 'quiz' ? '' :
        '<div class="hints" id="hints"></div>' +
        '<form class="flag" id="flagForm" autocomplete="off"><input id="flagIn" placeholder="FLAG{...}" aria-label="Flag" spellcheck="false" autocapitalize="off"><button>Submit</button></form>' +
        '<p class="msg" id="msg" role="status"></p>') +
      '<div class="learned" id="learned" hidden></div>' +
      '</article>';

    var box = document.getElementById('sandbox');
    if (c.type === 'shell') {
      var cfg = typeof c.shell === 'function' ? c.shell() : c.shell;
      var sh = new H.Shell(cfg);
      H.mountTerminal(box, sh, cfg.intro || 'Type "help" to see the commands.');
    } else if (c.type === 'widget') {
      c.widget(box, { solve: function () { win(c); } });
    } else if (c.type === 'quiz') {
      quiz(box, c);
    }

    function setWorth() { var w = document.getElementById('worth'); if (w) w.textContent = (state.solved[c.id] != null ? state.solved[c.id] : worth(c)) + ' XP'; }
    setWorth();

    if (c.type !== 'quiz') {
      var hintsEl = document.getElementById('hints');
      var renderHints = function () {
        var used = state.hints[c.id] || 0;
        var html = '';
        for (var i = 0; i < used && i < c.hints.length; i++) html += '<p class="hint"><b>Hint ' + (i + 1) + '</b> ' + c.hints[i] + '</p>';
        if (used < c.hints.length) html += '<button class="ghost" data-act="hint">' + (used ? 'Another hint' : 'Show a hint') + (solved ? '' : ' (-15% XP)') + '</button>';
        hintsEl.innerHTML = html;
      };
      renderHints();
      hintsEl.addEventListener('click', function (e) {
        if (e.target.dataset.act !== 'hint') return;
        state.hints[c.id] = (state.hints[c.id] || 0) + 1; save();
        renderHints(); setWorth();
      });
      document.getElementById('flagForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = document.getElementById('flagIn').value.trim();
        var msg = document.getElementById('msg');
        if (!v) return;
        if (norm(v) === norm(c.flag)) win(c);
        else { msg.className = 'msg bad'; msg.textContent = near(v, c.flag) ? 'Close. Check the spelling and the exact characters.' : 'Not the flag. Keep digging.'; }
      });
    }
    if (solved) showLearned(c, true);
    if (c.type === 'shell') { var inp = box.querySelector('input'); if (inp && matchMedia('(pointer:fine)').matches) inp.focus({ preventScroll: true }); }
  }

  function norm(s) { s = s.trim(); var m = /^flag\{(.*)\}$/i.exec(s); return (m ? m[1] : s).trim(); }
  function near(a, b) { return norm(a).toLowerCase() === norm(b).toLowerCase(); }

  function win(c) {
    var first = state.solved[c.id] == null;
    if (first) { state.solved[c.id] = worth(c); save(); }
    header();
    var msg = document.getElementById('msg');
    if (msg) { msg.className = 'msg good'; msg.textContent = first ? 'Flag captured! +' + state.solved[c.id] + ' XP' : 'Already captured.'; }
    var fi = document.getElementById('flagIn');
    if (fi && c.flag) fi.value = c.flag;
    showLearned(c, false);
  }

  function showLearned(c, quiet) {
    var el = document.getElementById('learned');
    if (!el) return;
    var m = c.module, i = m.challenges.indexOf(c);
    var next = m.challenges[i + 1];
    var nextMod = H.modules[H.modules.indexOf(m) + 1];
    el.hidden = false;
    el.innerHTML = '<h2>What just happened</h2>' + c.learned +
      '<div class="nav">' + (next ? '<a class="btn" href="#/c/' + next.id + '">Next: ' + esc(next.title) + ' &rarr;</a>' :
        nextMod ? '<a class="btn" href="#/m/' + nextMod.id + '">Module complete. Next: ' + esc(nextMod.title) + ' &rarr;</a>' :
        '<a class="btn" href="#/">All done. Back to modules</a>') + '</div>';
    if (!quiet) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function quiz(box, c) {
    var answers = {};
    var html = '<ol class="quiz">';
    c.quiz.forEach(function (q, qi) {
      html += '<li><p>' + q.q + '</p><div class="opts">';
      q.options.forEach(function (o, oi) { html += '<button data-q="' + qi + '" data-o="' + oi + '">' + esc(o) + '</button>'; });
      html += '</div><p class="why" hidden></p></li>';
    });
    box.innerHTML = html + '</ol><p class="msg" id="msg" role="status"></p>';
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-q]');
      if (!b) return;
      var qi = +b.dataset.q, oi = +b.dataset.o, q = c.quiz[qi];
      var li = b.closest('li');
      li.querySelectorAll('button').forEach(function (x) { x.classList.remove('right', 'wrong'); });
      var ok = oi === q.answer;
      b.classList.add(ok ? 'right' : 'wrong');
      var why = li.querySelector('.why');
      why.hidden = false;
      why.innerHTML = (ok ? '<b>Correct.</b> ' : '<b>Not quite.</b> ') + (ok ? q.why : (q.hint || 'Try another answer.'));
      answers[qi] = ok;
      if (c.quiz.every(function (_, i) { return answers[i]; })) win(c);
    });
  }

  // ---------- router ----------
  function route() {
    var p = location.hash.replace(/^#\/?/, '').split('/');
    if (p[0] === 'm' && p[1]) moduleView(p[1]);
    else if (p[0] === 'c' && p[1]) challengeView(p[1]);
    else home();
    header();
    window.scrollTo(0, 0);
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-act="reset"]');
    if (!a) return;
    if (!a.dataset.armed) { a.dataset.armed = '1'; a.textContent = 'Tap again to wipe all progress'; return; }
    state = { solved: {}, hints: {}, read: {} }; save(); route();
  });

  H.esc = esc;
  window.addEventListener('hashchange', route);
  route();
})();
