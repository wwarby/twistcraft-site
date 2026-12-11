/* Twistcraft · marketing site behaviour.
   1. Page chrome: sticky nav, active section, scroll reveal, language menu.
   2. The hero cube: it scrambles itself, then plays the engine's real solution.
   3. Learn: the same cube solved with each method, stage by stage. */
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Chrome ---------- */
  var nav = document.querySelector('[data-nav]');
  function onScroll() { if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 8); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Language menus: remember the choice so automatic language detection never overrides it.
  document.querySelectorAll('[data-lang-menu]').forEach(function (menu) {
    menu.addEventListener('change', function () {
      var opt = menu.options[menu.selectedIndex];
      try { localStorage.setItem('lang', opt.getAttribute('data-code')); } catch (e) { /* private mode */ }
      window.location.href = menu.value;
    });
  });

  if ('IntersectionObserver' in window) {
    var revealables = document.querySelectorAll('.section__head, .step, .viewfinder, .solution, .player, .learn, .extra, .feature, .timer, .plan, .qa, .look, .puzzle, .desktop figure');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    revealables.forEach(function (el, i) {
      el.classList.add('reveal');
      el.style.transitionDelay = (i % 4) * 70 + 'ms';
      io.observe(el);
    });

    var links = document.querySelectorAll('.nav__links a');
    if (links.length) {
      var byId = {};
      links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var a = byId[e.target.id];
          if (a && e.isIntersecting) {
            links.forEach(function (l) { l.classList.remove('is-active'); });
            a.classList.add('is-active');
          }
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(byId).forEach(function (id) { var s = document.getElementById(id); if (s) spy.observe(s); });
    }
  }

  // cube3d.js loads deferred after this file; wait for it.
  function whenCube(fn) {
    if (window.Cube3D) fn(); else window.addEventListener('load', function () { if (window.Cube3D) fn(); });
  }

  // Runs `fn` while `el` is on screen; `stop` when it leaves.
  function whileVisible(el, start, stop) {
    if (!('IntersectionObserver' in window)) { start(); return; }
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) start(); else stop(); });
    }, { threshold: 0.15 }).observe(el);
  }

  /* ---------- Hero ---------- */
  whenCube(function () {
    var hero = document.querySelector('[data-hero]');
    if (!hero) return;
    var D = hero.dataset;
    var holder = hero.querySelector('[data-cube]');
    var status = hero.querySelector('[data-status]');
    var strip = hero.querySelector('[data-strip]');
    var unit = Math.round(Math.min(holder.clientWidth, 560) / (holder.clientWidth < 480 ? 7.2 : 6.4));
    var cube = new Cube3D(holder, { unit: unit });
    var solution = window.Cube3D.parse(D.solution);
    solution.forEach(function (m) {
      var li = document.createElement('li');
      li.textContent = m.text;
      strip.appendChild(li);
    });
    var items = strip.querySelectorAll('li');

    if (reduceMotion) {
      cube.setFacelets(D.facelets);
      status.textContent = D.tScrambled;
      return;
    }

    var running = false, generation = 0;
    function mark(i) {
      items.forEach(function (li, k) {
        li.classList.toggle('is-done', k < i);
        li.classList.toggle('is-now', k === i);
      });
      var now = items[Math.max(0, i)];
      if (now) strip.style.setProperty('--shift', Math.max(0, now.offsetLeft - strip.clientWidth / 2 + now.clientWidth / 2) + 'px');
    }
    function loop(gen) {
      if (gen !== generation) return;
      cube.setFacelets('UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB');
      status.textContent = D.tSolved;
      hero.classList.remove('is-solving');
      mark(-1);
      Cube3D.wait(1400).then(function () {
        if (gen !== generation) return;
        status.textContent = D.tScrambling;
        return cube.play(D.scramble, { ms: 110, gap: 10 });
      }).then(function () {
        if (gen !== generation) return;
        status.textContent = D.tScrambled;
        return Cube3D.wait(1100);
      }).then(function () {
        if (gen !== generation) return;
        status.textContent = D.tSolving.replace('{n}', solution.length);
        hero.classList.add('is-solving');
        return cube.play(D.solution, { ms: 330, gap: 70, onMove: function (i) { mark(i); } });
      }).then(function () {
        if (gen !== generation) return;
        mark(solution.length);
        status.textContent = D.tSolved;
        hero.classList.remove('is-solving');
        hero.classList.add('is-done');
        return Cube3D.wait(2600);
      }).then(function () {
        hero.classList.remove('is-done');
        loop(gen);
      });
    }
    whileVisible(hero, function () {
      if (running) return;
      running = true;
      loop(++generation);
    }, function () {
      running = false;
      generation++;
      cube.stop();
    });
  });

  /* ---------- Learn ---------- */
  whenCube(function () {
    var learn = document.querySelector('[data-learn]');
    if (!learn) return;
    var holder = learn.querySelector('[data-cube]');
    var unit = Math.round(Math.min(holder.clientWidth || 300, 360) / 6.2);
    var cube = new Cube3D(holder, { unit: unit, tiltX: -24, tiltY: -40 });
    holder.cube3d = cube; // for the site tests
    var facelets = learn.dataset.facelets;
    cube.setFacelets(facelets);
    var tabs = learn.querySelectorAll('[data-tab]');
    var panels = learn.querySelectorAll('[data-panel]');
    var session = 0;

    function reset() {
      session++;
      cube.stop();
      cube.setFacelets(facelets);
      learn.querySelectorAll('.stage-row').forEach(function (r) { r.classList.remove('is-now', 'is-done'); });
      learn.querySelectorAll('[data-play]').forEach(function (b) { b.textContent = b.dataset.tPlay; b.disabled = false; });
    }

    function select(key) {
      tabs.forEach(function (t) {
        var on = t.dataset.tab === key;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      panels.forEach(function (p) { p.hidden = p.dataset.panel !== key; });
      reset();
    }

    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t.dataset.tab); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (doc.dir === 'rtl') d = -d;
        if (!d) return;
        var next = tabs[(i + d + tabs.length) % tabs.length];
        next.focus();
        select(next.dataset.tab);
      });
    });

    learn.querySelectorAll('[data-play]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        reset();
        var mine = session;
        var rows = btn.closest('[data-panel]').querySelectorAll('.stage-row');
        btn.textContent = btn.dataset.tPlaying;
        btn.disabled = true;
        var chain = Promise.resolve();
        rows.forEach(function (row) {
          chain = chain.then(function () {
            if (mine !== session) return;
            rows.forEach(function (r) { r.classList.remove('is-now'); });
            row.classList.add('is-now');
            return cube.play(row.dataset.moves, { ms: 230, gap: 40 }).then(function () {
              row.classList.remove('is-now');
              row.classList.add('is-done');
              return Cube3D.wait(350);
            });
          });
        });
        chain.then(function () {
          if (mine !== session) return;
          btn.textContent = btn.dataset.tPlay;
          btn.disabled = false;
        });
      });
    });
  });

  /* ---------- Timer flourish ---------- */
  var timer = document.querySelector('[data-timer]');
  if (timer && !reduceMotion && 'IntersectionObserver' in window) {
    var raf = null, t0 = 0;
    whileVisible(timer, function () {
      if (raf) return;
      t0 = performance.now();
      (function tick(now) {
        var s = ((now - t0) / 1000) % 12;
        timer.textContent = s.toFixed(2);
        raf = requestAnimationFrame(tick);
      })(t0);
    }, function () { if (raf) cancelAnimationFrame(raf); raf = null; });
  }
})();
