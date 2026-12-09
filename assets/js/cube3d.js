/* A 3x3 cube drawn with CSS 3D transforms: 26 cubies whose layers turn with eased animation.
 * No libraries. Understands the full notation the app uses: face turns (U R F D L B), wide
 * turns (u r f d l b, Uw Rw …), slices (M E S) and rotations (x y z), each with ' or 2.
 *
 * Coordinates are maths-style: x right (R), y up (U), z towards the viewer (F). Facelets follow
 * the engine's order (U R F D L B faces, nine each, read row by row).
 *
 *   var cube = new Cube3D(element, { facelets: '…' });
 *   cube.play("R U R' U'", { onMove: function (i) {} }).then(…);
 */
(function () {
  'use strict';

  var FACES = 'URFDLB';
  // Each face's outward normal and how a sticker's (row, col) maps to a cubie position.
  var FACE_INFO = {
    U: { n: [0, 1, 0], pos: function (r, c) { return [c - 1, 1, r - 1]; } },
    R: { n: [1, 0, 0], pos: function (r, c) { return [1, 1 - r, 1 - c]; } },
    F: { n: [0, 0, 1], pos: function (r, c) { return [c - 1, 1 - r, 1]; } },
    D: { n: [0, -1, 0], pos: function (r, c) { return [c - 1, -1, 1 - r]; } },
    L: { n: [-1, 0, 0], pos: function (r, c) { return [-1, 1 - r, c - 1]; } },
    B: { n: [0, 0, -1], pos: function (r, c) { return [1 - c, 1 - r, -1]; } }
  };
  // Move letter: axis (0 x, 1 y, 2 z), the layers it turns, and the quarter-turn angle sign.
  var MOVES = {
    U: [1, [1], -1], D: [1, [-1], 1], E: [1, [0], 1], u: [1, [1, 0], -1], d: [1, [-1, 0], 1], y: [1, [-1, 0, 1], -1],
    R: [0, [1], -1], L: [0, [-1], 1], M: [0, [0], 1], r: [0, [1, 0], -1], l: [0, [-1, 0], 1], x: [0, [-1, 0, 1], -1],
    F: [2, [1], -1], B: [2, [-1], 1], S: [2, [0], -1], f: [2, [1, 0], -1], b: [2, [-1, 0], 1], z: [2, [-1, 0, 1], -1]
  };

  function parse(text) {
    var out = [];
    String(text || '').replace(/[()\[\]]/g, ' ').split(/\s+/).forEach(function (tok) {
      if (!tok) return;
      var m = /^([URFDLBEMSxyzurfdlb])(w?)(2|')?(')?$/.exec(tok);
      if (!m) return;
      var letter = m[2] ? m[1].toLowerCase() : m[1];
      var spec = MOVES[letter];
      if (!spec) return;
      var turns = m[3] === '2' ? 2 : 1;
      var sign = (m[3] === "'" || m[4] === "'") ? -1 : 1;
      out.push({ text: tok, axis: spec[0], layers: spec[1], angle: spec[2] * sign * turns * 90 });
    });
    return out;
  }

  function rotation(axis, deg) {
    var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
    if (axis === 1) return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
    return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
  }
  function mul(a, b) {
    var r = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) for (var k = 0; k < 3; k++) r[i][j] += a[i][k] * b[k][j];
    return r;
  }
  function apply(m, v) {
    return [0, 1, 2].map(function (i) { return m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2]; });
  }
  function round(m) { return m.map(function (row) { return row.map(Math.round); }); }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // A CSS matrix3d for rotation m and position p (in cubie units), converting y up to CSS's y down.
  function css(m, p, unit) {
    var f = [1, -1, 1];
    var e = [];
    for (var col = 0; col < 3; col++) for (var row = 0; row < 3; row++) e.push(m[row][col] * f[row] * f[col]);
    return 'matrix3d(' + e[0] + ',' + e[1] + ',' + e[2] + ',0,' + e[3] + ',' + e[4] + ',' + e[5] + ',0,' +
      e[6] + ',' + e[7] + ',' + e[8] + ',0,' + (p[0] * unit) + ',' + (-p[1] * unit) + ',' + (p[2] * unit) + ',1)';
  }

  // Where each face's tile sits on a cubie, in CSS terms.
  var FACE_CSS = {
    '0,1,0': 'rotateX(90deg)', '0,-1,0': 'rotateX(-90deg)', '1,0,0': 'rotateY(90deg)',
    '-1,0,0': 'rotateY(-90deg)', '0,0,1': '', '0,0,-1': 'rotateY(180deg)'
  };

  function Cube3D(el, opts) {
    opts = opts || {};
    this.el = el;
    this.unit = opts.unit || 64;
    this.speed = opts.speed || 1;
    this.reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.view = { x: opts.tiltX != null ? opts.tiltX : -26, y: opts.tiltY != null ? opts.tiltY : -36 };
    this.build();
    this.setFacelets(opts.facelets || 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB');
    if (opts.draggable !== false) this.enableDrag();
  }

  Cube3D.parse = parse;

  Cube3D.prototype.build = function () {
    var self = this, u = this.unit;
    this.el.classList.add('c3d');
    this.el.style.setProperty('--u', u + 'px');
    this.root = document.createElement('div');
    this.root.className = 'c3d__cube';
    this.el.appendChild(this.root);
    this.cubies = [];
    for (var x = -1; x <= 1; x++) for (var y = -1; y <= 1; y++) for (var z = -1; z <= 1; z++) {
      if (!x && !y && !z) continue;
      var node = document.createElement('div');
      node.className = 'c3d__cubie';
      var faces = {};
      Object.keys(FACE_CSS).forEach(function (key) {
        var f = document.createElement('div');
        f.className = 'c3d__face';
        f.style.transform = FACE_CSS[key] + ' translateZ(' + (u / 2) + 'px)';
        var tile = document.createElement('i');
        f.appendChild(tile);
        node.appendChild(f);
        faces[key] = tile;
      });
      this.root.appendChild(node);
      this.cubies.push({ home: [x, y, z], pos: [x, y, z], rot: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], node: node, tiles: faces });
    }
    this.orient();
    this.cubies.forEach(function (c) { self.place(c); });
  };

  Cube3D.prototype.orient = function () {
    this.root.style.transform = 'rotateX(' + this.view.x + 'deg) rotateY(' + this.view.y + 'deg)';
  };

  Cube3D.prototype.place = function (c, extra) {
    var m = extra ? mul(extra, c.rot) : c.rot;
    var p = extra ? apply(extra, c.pos) : c.pos;
    c.node.style.transform = css(m, p, this.unit);
  };

  // Paints the stickers from a 54-letter facelet string; every cubie goes back to its home.
  Cube3D.prototype.setFacelets = function (facelets) {
    var self = this;
    this.cubies.forEach(function (c) {
      c.pos = c.home.slice();
      c.rot = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      Object.keys(c.tiles).forEach(function (k) { c.tiles[k].className = ''; });
    });
    for (var fi = 0; fi < 6; fi++) {
      var info = FACE_INFO[FACES[fi]];
      for (var i = 0; i < 9; i++) {
        var p = info.pos(Math.floor(i / 3), i % 3);
        var cubie = this.find(p);
        if (cubie) cubie.tiles[info.n.join(',')].className = 'c3d__t--' + facelets.charAt(fi * 9 + i);
      }
    }
    this.cubies.forEach(function (c) { self.place(c); });
  };

  Cube3D.prototype.find = function (p) {
    for (var i = 0; i < this.cubies.length; i++) {
      var q = this.cubies[i].pos;
      if (q[0] === p[0] && q[1] === p[1] && q[2] === p[2]) return this.cubies[i];
    }
    return null;
  };

  // Turns one move instantly (no animation).
  Cube3D.prototype.commit = function (move) {
    var m = round(rotation(move.axis, move.angle)), self = this;
    this.cubies.forEach(function (c) {
      if (move.layers.indexOf(c.pos[move.axis]) < 0) return;
      c.pos = apply(m, c.pos).map(Math.round);
      c.rot = round(mul(m, c.rot));
      self.place(c);
    });
  };

  Cube3D.prototype.apply = function (text) {
    var self = this;
    parse(text).forEach(function (m) { self.commit(m); });
  };

  // Animates one move; resolves when it has landed.
  Cube3D.prototype.turn = function (move, ms) {
    var self = this;
    if (this.reduced || ms <= 0) { this.commit(move); return Promise.resolve(); }
    var moving = this.cubies.filter(function (c) { return move.layers.indexOf(c.pos[move.axis]) >= 0; });
    var duration = ms * (Math.abs(move.angle) > 90 ? 1.45 : 1);
    return new Promise(function (resolve) {
      var start = null;
      function frame(t) {
        if (self.stopped) { resolve(); return; }
        if (start === null) start = t;
        var k = Math.min(1, (t - start) / duration);
        var r = rotation(move.axis, move.angle * ease(k));
        moving.forEach(function (c) { self.place(c, r); });
        if (k < 1) requestAnimationFrame(frame);
        else { self.commit(move); resolve(); }
      }
      requestAnimationFrame(frame);
    });
  };

  // Plays a sequence. opts: ms per quarter turn, gap between moves, onMove(index, move).
  Cube3D.prototype.play = function (text, opts) {
    opts = opts || {};
    var self = this, moves = parse(text), i = 0;
    var ms = (opts.ms != null ? opts.ms : 320) / this.speed, gap = opts.gap != null ? opts.gap : 60;
    this.stopped = false;
    var token = this.token = {};
    function next() {
      if (self.token !== token || self.stopped || i >= moves.length) return Promise.resolve(i >= moves.length);
      var m = moves[i];
      if (opts.onMove) opts.onMove(i, m);
      i++;
      return self.turn(m, ms).then(function () { return wait(gap); }).then(next);
    }
    return next();
  };

  Cube3D.prototype.stop = function () { this.stopped = true; this.token = null; };

  Cube3D.prototype.enableDrag = function () {
    var self = this, start = null;
    this.el.addEventListener('pointerdown', function (e) {
      start = { x: e.clientX, y: e.clientY, vx: self.view.x, vy: self.view.y };
      self.el.setPointerCapture(e.pointerId);
      self.el.classList.add('is-dragging');
    });
    this.el.addEventListener('pointermove', function (e) {
      if (!start) return;
      self.view.y = start.vy + (e.clientX - start.x) * 0.4;
      self.view.x = Math.max(-80, Math.min(80, start.vx - (e.clientY - start.y) * 0.4));
      self.orient();
    });
    function end() { start = null; self.el.classList.remove('is-dragging'); }
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', end);
  };

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  Cube3D.wait = wait;

  window.Cube3D = Cube3D;
})();
