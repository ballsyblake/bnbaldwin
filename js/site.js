// Small enhancements for the home page. Everything here is optional:
// the page reads fine with JavaScript off.
(function () {
  var root = document.documentElement;
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    } catch (e) { return null; }
  }

  // ---- Light/dark toggle. Starts from the system setting; a click pins a choice.
  var themeBtn = document.getElementById('theme-toggle');
  function effectiveTheme() {
    var t = root.getAttribute('data-theme');
    if (t) return t;
    return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function setTheme(t) {
    if (t) root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
    store('theme', t || null);
    syncThemeBtn();
  }
  function syncThemeBtn() {
    if (!themeBtn) return;
    var dark = effectiveTheme() === 'dark';
    themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    themeBtn.innerHTML = dark
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';
  }
  if (themeBtn) {
    themeBtn.hidden = false;
    themeBtn.addEventListener('click', function () { setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); });
    syncThemeBtn();
  }

  // ---- Fade sections in as they scroll into view (skipped for reduced motion).
  if (!reduceMotion && 'IntersectionObserver' in window) {
    var items = document.querySelectorAll('main .panel .wrap > :not(.grid):not(.timeline):not(.skills), main .card, main .tl-item, main .skills > div, .article section, .article figure');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    items.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < innerHeight) return; // already on screen: never hide it
      el.classList.add('reveal');
      io.observe(el);
    });
  }

  // ---- Game cards: short muted clips play on hover or keyboard focus.
  // Phones (no hover) and reduced-motion users keep the still image.
  var canHover = window.matchMedia && matchMedia('(hover: hover)').matches;
  var saveData = navigator.connection && navigator.connection.saveData;
  if (canHover && !reduceMotion && !saveData) {
    document.querySelectorAll('.card[data-clip]').forEach(function (card) {
      var img = card.querySelector('img');
      if (!img) return;
      var video = null;
      function start() {
        if (!video) {
          video = document.createElement('video');
          video.src = card.getAttribute('data-clip');
          video.muted = true; video.loop = true; video.playsInline = true;
          video.setAttribute('aria-hidden', 'true');
          video.className = img.className + ' clip';
          video.poster = img.currentSrc || img.src;
          img.parentNode.insertBefore(video, img.nextSibling);
        }
        card.classList.add('playing');
        var p = video.play();
        if (p && p.catch) p.catch(function () {});
      }
      function stop() {
        card.classList.remove('playing');
        if (video) video.pause();
      }
      card.addEventListener('mouseenter', start);
      card.addEventListener('mouseleave', stop);
      card.addEventListener('focusin', start);
      card.addEventListener('focusout', function (e) { if (!card.contains(e.relatedTarget)) stop(); });
    });
  }

  // ---- Recent GitHub activity, straight from GitHub's public API.
  // Unauthenticated calls are limited to 60 an hour per visitor, so results
  // are cached for the session and the section stays hidden if anything fails.
  var gh = document.getElementById('activity');
  if (gh && window.fetch) loadGitHub(gh);

  function loadGitHub(section) {
    var KEY = 'gh-activity-v1';
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (cached && Date.now() - cached.at < 30 * 60 * 1000) return render(section, cached);
    var user = 'ballsyblake';
    var opts = { headers: { Accept: 'application/vnd.github+json' } };
    Promise.all([
      fetch('https://api.github.com/users/' + user + '/events/public?per_page=50', opts).then(ok),
      fetch('https://api.github.com/users/' + user + '/repos?per_page=100&sort=pushed', opts).then(ok)
    ]).then(function (res) {
      var events = res[0], repos = res[1];
      var pushes = [];
      events.forEach(function (ev) {
        if (ev.type !== 'PushEvent' || !ev.payload || !ev.payload.commits || !ev.payload.commits.length) return;
        var c = ev.payload.commits[ev.payload.commits.length - 1];
        pushes.push({ repo: ev.repo.name.split('/')[1], msg: (c.message || '').split('\n')[0], at: ev.created_at });
      });
      var seen = {}, recent = [];
      pushes.forEach(function (p) { if (!seen[p.repo] && recent.length < 5) { seen[p.repo] = 1; recent.push(p); } });
      var langs = {};
      repos.forEach(function (r) { if (!r.fork && r.language) langs[r.language] = (langs[r.language] || 0) + 1; });
      var data = { at: Date.now(), recent: recent, langs: langs, repos: repos.filter(function (r) { return !r.fork; }).length };
      try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
      render(section, data);
    }).catch(function () { /* rate limited or offline: leave the section hidden */ });
  }
  function ok(r) { if (!r.ok) throw new Error(r.status); return r.json(); }

  function ago(iso) {
    var s = (Date.now() - new Date(iso).getTime()) / 1000;
    var units = [[86400 * 30, 'month'], [86400 * 7, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
    for (var i = 0; i < units.length; i++) {
      var n = Math.floor(s / units[i][0]);
      if (n >= 1) return n + ' ' + units[i][1] + (n > 1 ? 's' : '') + ' ago';
    }
    return 'just now';
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function render(section, data) {
    if (!data.recent.length && !Object.keys(data.langs).length) return;
    var list = section.querySelector('.gh-list');
    var bar = section.querySelector('.gh-bar');
    var legend = section.querySelector('.gh-legend');
    list.textContent = ''; bar.textContent = ''; legend.textContent = '';
    data.recent.forEach(function (p) {
      var li = el('li');
      var a = el('a', null, p.repo);
      a.href = 'https://github.com/ballsyblake/' + encodeURIComponent(p.repo);
      li.appendChild(a);
      li.appendChild(el('span', 'gh-msg', p.msg));
      li.appendChild(el('em', null, ago(p.at)));
      list.appendChild(li);
    });
    var entries = Object.keys(data.langs).map(function (k) { return [k, data.langs[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; });
    var top = entries.slice(0, 5), rest = entries.slice(5).reduce(function (n, e) { return n + e[1]; }, 0);
    if (rest) top.push(['Other', rest]);
    var total = top.reduce(function (n, e) { return n + e[1]; }, 0);
    top.forEach(function (e, i) {
      var seg = el('span', 'gh-seg c' + i);
      seg.style.flexGrow = e[1];
      bar.appendChild(seg);
      var item = el('li');
      item.appendChild(el('i', 'gh-dot c' + i));
      item.appendChild(document.createTextNode(e[0] + ' ' + Math.round(e[1] / total * 100) + '%'));
      legend.appendChild(item);
    });
    bar.setAttribute('aria-label', 'Languages across ' + data.repos + ' public repositories: ' +
      top.map(function (e) { return e[0] + ' ' + Math.round(e[1] / total * 100) + '%'; }).join(', '));
    section.hidden = false;
  }

  // ---- Terminal mode: loaded only when someone opens it.
  var termBtn = document.getElementById('terminal-open');
  function openTerminal() {
    if (window.__openTerminal) return window.__openTerminal();
    var s = document.createElement('script');
    s.src = 'js/terminal.js';
    s.onload = function () { window.__openTerminal && window.__openTerminal(); };
    document.head.appendChild(s);
  }
  if (termBtn) {
    termBtn.hidden = false;
    termBtn.addEventListener('click', openTerminal);
    document.addEventListener('keydown', onKey);
  }
  function onKey(e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === '`' || e.key === '~') { e.preventDefault(); openTerminal(); }
  }

  // ---- Top bar: turns solid once you scroll past the top, and underlines
  // the section you are reading.
  var bar = document.querySelector('.topbar');
  if (bar) {
    var onScroll = function () { bar.classList.toggle('solid', window.scrollY > 40); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    var navLinks = document.querySelectorAll('.nav a[href^="#"]');
    if (navLinks.length && 'IntersectionObserver' in window) {
      var byId = {};
      navLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          navLinks.forEach(function (a) { a.removeAttribute('aria-current'); });
          var a = byId[e.target.id];
          if (a) a.setAttribute('aria-current', 'true');
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(byId).concat(['top', 'about']).forEach(function (id) { var s = document.getElementById(id); if (s) spy.observe(s); });
    }
  }

  // ---- The sky: a slow constellation of drifting points joined by faint
  // lines, drawn on a fixed canvas behind the page. It only shows through
  // the hero, the section banners and the footer. Reduced-motion visitors
  // get one still frame; the loop stops while the tab is hidden.
  var sky = document.getElementById('sky');
  if (sky && sky.getContext) startSky(sky);

  function startSky(canvas) {
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = 0, h = 0, pts = [], link = 140, mouse = null, raf = 0;
    function resize() {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      link = w < 600 ? 110 : 140;
      var want = Math.max(28, Math.min(90, Math.round(w * h / 15000)));
      while (pts.length < want) pts.push(spawn());
      pts.length = want;
      if (reduceMotion) draw();
    }
    function spawn() {
      var a = Math.random() * Math.PI * 2, v = 0.08 + Math.random() * 0.22;
      return { x: Math.random() * w, y: Math.random() * h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 1 + Math.random() * 1.4 };
    }
    function draw() {
      ctx.clearRect(0, 0, w, h);
      var i, j, p, q, dx, dy, d;
      ctx.lineWidth = 1;
      for (i = 0; i < pts.length; i++) {
        p = pts[i];
        for (j = i + 1; j < pts.length; j++) {
          q = pts[j]; dx = p.x - q.x; dy = p.y - q.y;
          if (dx > link || dx < -link || dy > link || dy < -link) continue;
          d = Math.sqrt(dx * dx + dy * dy);
          if (d < link) {
            ctx.strokeStyle = 'rgba(190, 205, 230,' + (0.28 * (1 - d / link)).toFixed(3) + ')';
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
        }
        if (mouse) {
          dx = p.x - mouse.x; dy = p.y - mouse.y; d = Math.sqrt(dx * dx + dy * dy);
          if (d < link * 1.4) {
            ctx.strokeStyle = 'rgba(160, 200, 255,' + (0.45 * (1 - d / (link * 1.4))).toFixed(3) + ')';
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
          }
        }
      }
      ctx.fillStyle = 'rgba(225, 232, 245, 0.75)';
      for (i = 0; i < pts.length; i++) {
        p = pts[i];
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    function step() {
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < -20) p.x = w + 20; else if (p.x > w + 20) p.x = -20;
        if (p.y < -20) p.y = h + 20; else if (p.y > h + 20) p.y = -20;
      }
      draw();
      raf = requestAnimationFrame(step);
    }
    window.addEventListener('resize', resize);
    resize();
    if (reduceMotion) return;
    if (canHover) {
      window.addEventListener('mousemove', function (e) { mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });
      document.addEventListener('mouseleave', function () { mouse = null; });
    }
    document.addEventListener('visibilitychange', function () {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(step);
    });
    raf = requestAnimationFrame(step);
  }
})();
