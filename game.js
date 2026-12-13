(function () {
  'use strict';

  var A = window.HorrorAudio;
  function $(id) { return document.getElementById(id); }

  /* ---------- 画布 ---------- */
  var cv = $('game'), ct = cv.getContext('2d');
  var fxCv = $('fx'), ft = fxCv.getContext('2d');
  var bcv = $('blood'), bctx = bcv.getContext('2d');
  var shadeCv = document.createElement('canvas'), sctx = shadeCv.getContext('2d');

  var VW = 800, VH = 600, DPR = 1;
  var grainTiles = [];

  /* ---------- 存档 ---------- */
  var SAVE_KEY = 'ward7-save-v2';
  var SAVE = loadSave();

  function loadSave() {
    var d = { visits: 0, deaths: 0, cleared: 0, runs: 0 };
    try {
      var raw = window.localStorage.getItem(SAVE_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        for (var k in d) { if (typeof o[k] === 'number') d[k] = o[k]; }
      }
    } catch (e) {}
    return d;
  }
  function saveNow() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) {}
  }
  SAVE.visits += 1;
  saveNow();

  var LEVELS = window.LEVELS;
  var META_LINES = window.META_LINES;
  var ENDING = window.ENDING;

  /* ---------- 状态 ---------- */
  var G = {
    phase: 'title', t: 0, level: 0, relics: 0, need: 6, fear: 0,
    shake: 0, shakeX: 0, shakeY: 0, scarUntil: 0, scarDur: 1, scarSeed: 1,
    heartAt: 0, flick: 0, stepAcc: 0, noise: 0, moving: false,
    evTimer: 12, eyesFlash: 0, drips: [], ghost: null,
    exitOpen: false, lightR: 680, fakeDone: false, trapHit: 0,
    metaT: 14, bloodT: 0, deaths: 0, chasing: 0,
    scarKind: 'face', valvesDone: 0, needValves: 0,
    doorArmed: false, trapUsed: false, freeze: 0, doorAnim: 0, holdOn: false,
    blackout: 0, metaOpen: false, metaClock: 0, followerT: 0, gazeMsg: -9, markSeen: {},
    gaze: 0, penalty: 0, lostNote: '', popN: 0,
    obj: 'collect', padsDone: 0, scanOn: false, scanT: 0, scanN: 0, scanCD: 8,
    scanPunish: 0, pushT: 0, objProg: 0, lightMax: 680
  };

  var player = { x: 0, y: 0, r: 19, ang: -Math.PI / 2, speed: 188, slow: 0 };

  function newEnemy(i) {
    return {
      idx: i, x: 0, y: 0, r: 24, alive: false, speed: 170,
      mode: 'patrol', path: [], think: 0, lastSeen: -99,
      target: null, moving: false, spotCool: 0, blinkT: 7
    };
  }
  var enemy = newEnemy(0), enemy2 = newEnemy(1);
  var enemies = [enemy, enemy2];

  var traps = [];
  var valves = [];
  var pads = [];
  var props = [];
  var marks = [];
  var mouse = { x: 0, y: 0, active: false };
  var touch = { active: false, dx: 0, dy: 0, id: null, ox: 0, oy: 0 };
  var keys = {};

  var CELL = 96, COLS = 25, ROWS = 17, ZOOM = 1.14;
  var maze = null, worldImg = null, LEVEL = LEVELS[0];
  var START = { gx: 1, gy: 1, x: 0, y: 0 };
  var EXIT = { gx: 1, gy: 1, x: 0, y: 0 };
  var relics = [], eyes = [];
  var TYPES = ['eye', 'tongue', 'finger', 'heart', 'teeth', 'placenta'];
  var TALK = ['你叫什么名字？', '我认识你。', '你昨天也来过。', '别跑。', '爸爸。', '你身上有她的味道。'];
  var NOTES = window.NOTES;
  var notesList = [];
  var paT = 20, paIdx = 0;

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function rnd(a, b) { return a + Math.random() * (b - a); }

  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  function angLerp(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function genMaze(w, h) {
    var g = [], x, y;
    for (y = 0; y < h; y++) {
      var row = [];
      for (x = 0; x < w; x++) row.push(1);
      g.push(row);
    }
    var stack = [[1, 1]];
    g[1][1] = 0;
    var dirs = [[0, -2], [2, 0], [0, 2], [-2, 0]];
    var guard = 0;
    while (stack.length && guard++ < 40000) {
      var top = stack[stack.length - 1];
      var cx = top[0], cy = top[1];
      var opts = [];
      for (var i = 0; i < 4; i++) {
        var dx = dirs[i][0], dy = dirs[i][1];
        var nx = cx + dx, ny = cy + dy;
        if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && g[ny][nx] === 1) {
          opts.push([nx, ny, dx, dy]);
        }
      }
      if (!opts.length) { stack.pop(); continue; }
      var o = opts[(Math.random() * opts.length) | 0];
      g[cy + o[3] / 2][cx + o[2] / 2] = 0;
      g[o[1]][o[0]] = 0;
      stack.push([o[0], o[1]]);
    }
    /* 打通死路，制造环路 */
    for (y = 1; y < h - 1; y += 2) {
      for (x = 1; x < w - 1; x += 2) {
        var open = 0;
        var nbs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        for (var k = 0; k < 4; k++) {
          if (g[y + nbs[k][1]] && g[y + nbs[k][1]][x + nbs[k][0]] === 0) open++;
        }
        if (open <= 1 && Math.random() < 0.8) {
          var cand = [];
          for (var k2 = 0; k2 < 4; k2++) {
            var ddx = nbs[k2][0], ddy = nbs[k2][1];
            var tx = x + ddx, ty = y + ddy;
            if (tx > 0 && ty > 0 && tx < w - 1 && ty < h - 1 && g[ty][tx] === 1) {
              cand.push([ddx, ddy]);
            }
          }
          if (cand.length) {
            var c2 = cand[(Math.random() * cand.length) | 0];
            g[y + c2[1]][x + c2[0]] = 0;
          }
        }
      }
    }
    /* 外圈封闭 */
    for (x = 0; x < w; x++) { g[0][x] = 1; g[h - 1][x] = 1; }
    for (y = 0; y < h; y++) { g[y][0] = 1; g[y][w - 1] = 1; }
    g[1][1] = 0;
    return g;
  }

  function bfs(g, sx, sy) {
    var h = g.length, w = g[0].length;
    var dist = new Array(w * h);
    for (var i = 0; i < dist.length; i++) dist[i] = -1;
    var q = [sy * w + sx];
    dist[sy * w + sx] = 0;
    var head = 0;
    var nbs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    while (head < q.length) {
      var idx = q[head++];
      var x = idx % w, y = (idx / w) | 0;
      var d = dist[idx];
      for (var k = 0; k < 4; k++) {
        var nx = x + nbs[k][0], ny = y + nbs[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (g[ny][nx] !== 0) continue;
        var ni = ny * w + nx;
        if (dist[ni] !== -1) continue;
        dist[ni] = d + 1;
        q.push(ni);
      }
    }
    return dist;
  }

  function drawFloor(g, px, py) {
    var base = 38 + Math.random() * 18;
    g.fillStyle = 'rgb(' + ((base + 26) | 0) + ',' + ((base * 0.64) | 0) + ',' + ((base * 0.6) | 0) + ')';
    g.fillRect(px, py, CELL, CELL);

    for (var i = 0; i < 9; i++) {
      var bx = px + Math.random() * CELL, by = py + Math.random() * CELL;
      var r = 4 + Math.random() * 24;
      var rg = g.createRadialGradient(bx, by, 0, bx, by, r);
      var a = 0.07 + Math.random() * 0.16;
      rg.addColorStop(0, 'rgba(150,54,48,' + a + ')');
      rg.addColorStop(1, 'rgba(40,10,10,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.fill();
    }

    for (var v = 0; v < 3; v++) {
      var sx = px + Math.random() * CELL, sy = py + Math.random() * CELL;
      g.beginPath();
      g.moveTo(sx, sy);
      g.bezierCurveTo(
        sx + (Math.random() - 0.5) * 100, sy + (Math.random() - 0.5) * 100,
        sx + (Math.random() - 0.5) * 100, sy + (Math.random() - 0.5) * 100,
        sx + (Math.random() - 0.5) * CELL, sy + (Math.random() - 0.5) * CELL
      );
      g.strokeStyle = 'rgba(126,34,38,' + (0.24 + Math.random() * 0.32) + ')';
      g.lineWidth = 0.7 + Math.random() * 1.7;
      g.stroke();
    }

    g.strokeStyle = 'rgba(0,0,0,0.42)';
    g.lineWidth = 1;
    g.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
  }

  function drawWall(g, px, py) {
    var grd = g.createLinearGradient(px, py, px + CELL, py + CELL);
    grd.addColorStop(0, '#4a2721');
    grd.addColorStop(0.5, '#5c3229');
    grd.addColorStop(1, '#2d1714');
    g.fillStyle = grd;
    g.fillRect(px, py, CELL, CELL);

    for (var i = 0; i < 7; i++) {
      var yy = py + Math.random() * CELL;
      g.beginPath();
      g.moveTo(px, yy);
      g.quadraticCurveTo(px + CELL / 2, yy + (Math.random() - 0.5) * 30, px + CELL, yy + (Math.random() - 0.5) * 12);
      g.strokeStyle = 'rgba(9,3,3,' + (0.22 + Math.random() * 0.3) + ')';
      g.lineWidth = 1 + Math.random() * 3;
      g.stroke();
    }

    g.strokeStyle = 'rgba(160,100,90,0.09)';
    g.lineWidth = 3;
    g.strokeRect(px + 2, py + 2, CELL - 4, CELL - 4);

    if (Math.random() < 0.55) {
      var horiz = Math.random() < 0.5;
      var sx = px + (horiz ? 8 : Math.random() * CELL * 0.7);
      var sy = py + (horiz ? Math.random() * CELL * 0.7 : 8);
      var len = 42 + Math.random() * 42;
      g.strokeStyle = 'rgba(12,5,5,0.92)';
      g.lineWidth = 2.2;
      g.beginPath();
      if (horiz) { g.moveTo(sx, sy); g.lineTo(sx + len, sy); }
      else { g.moveTo(sx, sy); g.lineTo(sx, sy + len); }
      g.stroke();

      g.strokeStyle = 'rgba(198,168,148,0.3)';
      g.lineWidth = 1.2;
      for (var s = 0; s < 8; s++) {
        var tt = s / 8;
        var cxx = horiz ? sx + tt * len : sx;
        var cyy = horiz ? sy : sy + tt * len;
        g.beginPath();
        g.moveTo(cxx - (horiz ? 0 : 4), cyy - (horiz ? 4 : 0));
        g.lineTo(cxx + (horiz ? 0 : 4), cyy + (horiz ? 4 : 0));
        g.stroke();
      }
    }

    if (Math.random() < 0.13) {
      var tx = px + 12 + Math.random() * (CELL - 24);
      var ty = py + 12 + Math.random() * (CELL - 24);
      g.fillStyle = 'rgba(196,178,150,0.72)';
      g.beginPath();
      g.moveTo(tx - 4, ty);
      g.lineTo(tx + 4, ty);
      g.lineTo(tx + (Math.random() - 0.5) * 3, ty + 9 + Math.random() * 7);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(40,20,16,0.6)';
      g.lineWidth = 0.8;
      g.stroke();
    }
  }

  function buildWorld() {
    var w = COLS * CELL, h = ROWS * CELL;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');

    g.fillStyle = '#0e0707';
    g.fillRect(0, 0, w, h);

    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        var px = x * CELL, py = y * CELL;
        if (maze[y][x] === 0) drawFloor(g, px, py);
        else drawWall(g, px, py);
      }
    }

    /* 走廊内阴影：墙与地的高差 */
    for (var y2 = 1; y2 < ROWS - 1; y2++) {
      for (var x2 = 1; x2 < COLS - 1; x2++) {
        if (maze[y2][x2] !== 0) continue;
        var fx = x2 * CELL, fy = y2 * CELL;
        if (maze[y2 - 1][x2] !== 0) {
          var gt = g.createLinearGradient(0, fy, 0, fy + 32);
          gt.addColorStop(0, 'rgba(0,0,0,0.72)');
          gt.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gt; g.fillRect(fx, fy, CELL, 32);
        }
        if (maze[y2 + 1][x2] !== 0) {
          var gb = g.createLinearGradient(0, fy + CELL, 0, fy + CELL - 32);
          gb.addColorStop(0, 'rgba(0,0,0,0.72)');
          gb.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gb; g.fillRect(fx, fy + CELL - 32, CELL, 32);
        }
        if (maze[y2][x2 - 1] !== 0) {
          var gl = g.createLinearGradient(fx, 0, fx + 32, 0);
          gl.addColorStop(0, 'rgba(0,0,0,0.72)');
          gl.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gl; g.fillRect(fx, fy, 32, CELL);
        }
        if (maze[y2][x2 + 1] !== 0) {
          var gr = g.createLinearGradient(fx + CELL, 0, fx + CELL - 32, 0);
          gr.addColorStop(0, 'rgba(0,0,0,0.72)');
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.fillRect(fx + CELL - 32, fy, 32, CELL);
        }
      }
    }

    for (var i = 0; i < 30; i++) {
      var bx = Math.random() * w, by = Math.random() * h;
      var r = 24 + Math.random() * 80;
      var rg = g.createRadialGradient(bx, by, 0, bx, by, r);
      rg.addColorStop(0, 'rgba(88,8,10,0.5)');
      rg.addColorStop(0.6, 'rgba(60,4,6,0.2)');
      rg.addColorStop(1, 'rgba(30,0,0,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.fill();
    }

    /* 拖拽的血痕 */
    for (var s2 = 0; s2 < 12; s2++) {
      var x0 = Math.random() * w, y0 = Math.random() * h;
      var a0 = Math.random() * Math.PI * 2;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(
        x0 + Math.cos(a0) * 60, y0 + Math.sin(a0) * 60,
        x0 + Math.cos(a0 + 0.6) * 150, y0 + Math.sin(a0 + 0.6) * 150
      );
      g.strokeStyle = 'rgba(70,4,6,0.45)';
      g.lineWidth = 3 + Math.random() * 9;
      g.lineCap = 'round';
      g.stroke();
    }
    return c;
  }

  function solidAt(x, y) {
    var gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
    if (gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS) return true;
    return maze[gy][gx] !== 0;
  }

  function circleHits(x, y, r) {
    var x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    var y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL);
    for (var gy = y0; gy <= y1; gy++) {
      for (var gx = x0; gx <= x1; gx++) {
        if (gx < 0 || gy < 0 || gx >= COLS || gy >= ROWS) return true;
        if (maze[gy][gx] !== 0) {
          var bx = gx * CELL, by = gy * CELL;
          var nx = Math.max(bx, Math.min(x, bx + CELL));
          var ny = Math.max(by, Math.min(y, by + CELL));
          var dx = x - nx, dy = y - ny;
          if (dx * dx + dy * dy < r * r) return true;
        }
      }
    }
    return false;
  }

  function hasLOS(x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0;
    var dist = Math.hypot(dx, dy);
    if (dist < 1) return true;
    var steps = Math.ceil(dist / 14);
    for (var i = 1; i < steps; i++) {
      var t = i / steps;
      if (solidAt(x0 + dx * t, y0 + dy * t)) return false;
    }
    return true;
  }

  function lightPoly(ox, oy, ang, spread, radius) {
    var pts = [];
    var steps = 54;
    for (var i = 0; i <= steps; i++) {
      var a = ang - spread + (i / steps) * spread * 2;
      var ca = Math.cos(a), sa = Math.sin(a);
      var d = 0;
      while (d < radius) {
        d += 14;
        if (d > radius) { d = radius; break; }
        if (solidAt(ox + ca * d, oy + sa * d)) { d = Math.max(16, d - 7); break; }
      }
      pts.push([ox + ca * d, oy + sa * d]);
    }
    return pts;
  }

  function drawOrgan(c, type, t) {
    c.save();
    var p = 1 + Math.sin(t * 3.1) * 0.05;
    c.scale(p, p);

    if (type === 'eye') {
      c.beginPath(); c.ellipse(0, 0, 15, 10, 0, 0, Math.PI * 2);
      c.fillStyle = '#ddd2c4'; c.fill();
      c.strokeStyle = 'rgba(90,10,10,0.55)'; c.lineWidth = 1.4; c.stroke();
      for (var i = 0; i < 6; i++) {
        c.beginPath();
        c.moveTo(rnd(-13, -6), rnd(-8, 8));
        c.quadraticCurveTo(rnd(-4, 4), rnd(-6, 6), rnd(4, 12), rnd(-4, 4));
        c.strokeStyle = 'rgba(150,20,20,0.5)'; c.lineWidth = 0.8; c.stroke();
      }
      c.beginPath(); c.arc(rnd(-2, 2), rnd(-1, 1), 6, 0, Math.PI * 2);
      c.fillStyle = '#6a3b2a'; c.fill();
      c.beginPath(); c.arc(0, 0, 2.6, 0, Math.PI * 2);
      c.fillStyle = '#080404'; c.fill();

    } else if (type === 'tongue') {
      c.beginPath();
      c.moveTo(0, -16);
      c.bezierCurveTo(10, -6, 9, 8, 0, 16);
      c.bezierCurveTo(-9, 8, -10, -6, 0, -16);
      c.fillStyle = '#a4453f'; c.fill();
      c.strokeStyle = 'rgba(60,8,8,0.7)'; c.lineWidth = 1.2; c.stroke();
      for (var b = 0; b < 12; b++) {
        c.beginPath();
        c.arc(rnd(-4, 4), rnd(-12, 12), rnd(0.8, 2), 0, Math.PI * 2);
        c.fillStyle = 'rgba(210,120,110,0.35)'; c.fill();
      }

    } else if (type === 'finger') {
      c.strokeStyle = '#b99283';
      c.lineCap = 'round';
      for (var f = 0; f < 3; f++) {
        var ax = -6 + f * 5;
        c.lineWidth = 5.5;
        c.beginPath();
        c.moveTo(ax, 14);
        c.quadraticCurveTo(ax + rnd(-3, 3), 0, ax + rnd(-6, 6), -12);
        c.stroke();
        c.beginPath();
        c.arc(ax + rnd(-5, 5), -14, 3.2, 0, Math.PI * 2);
        c.fillStyle = '#d9c3b4'; c.fill();
      }

    } else if (type === 'heart') {
      var beat = 1 + Math.sin(t * 6) * 0.08;
      c.scale(beat, beat);
      c.beginPath();
      c.moveTo(0, 14);
      c.bezierCurveTo(-20, -2, -10, -18, 0, -8);
      c.bezierCurveTo(10, -18, 20, -2, 0, 14);
      c.fillStyle = '#7a1418'; c.fill();
      c.strokeStyle = 'rgba(40,0,0,0.8)'; c.lineWidth = 1.5; c.stroke();
      c.beginPath(); c.moveTo(-3, -10); c.lineTo(-8, -20);
      c.moveTo(4, -9); c.lineTo(9, -19);
      c.strokeStyle = '#8c2226'; c.lineWidth = 3.4; c.stroke();
      c.beginPath(); c.ellipse(-4, -1, 3, 5, -0.4, 0, Math.PI * 2);
      c.fillStyle = 'rgba(220,120,120,0.3)'; c.fill();

    } else if (type === 'teeth') {
      for (var i2 = 0; i2 < 5; i2++) {
        var tx = -11 + i2 * 5.5;
        c.beginPath();
        c.moveTo(tx - 2.6, -8);
        c.lineTo(tx + 2.6, -8);
        c.lineTo(tx + (i2 % 2 ? 1 : -1), 9 + Math.random() * 3);
        c.closePath();
        c.fillStyle = i2 % 2 ? '#cdbda2' : '#b8a88d';
        c.fill();
        c.strokeStyle = 'rgba(50,30,20,0.5)'; c.lineWidth = 0.7; c.stroke();
      }

    } else {
      c.beginPath();
      var n = 14;
      for (var k = 0; k < n; k++) {
        var a = k / n * Math.PI * 2;
        var r = 12 + Math.sin(a * 3 + t) * 4 + Math.random() * 3;
        var x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.fillStyle = '#5d1216'; c.fill();
      c.strokeStyle = 'rgba(30,0,0,0.9)'; c.lineWidth = 1.2; c.stroke();
      c.beginPath();
      c.ellipse(0, 0, 5, 7, 0.4, 0, Math.PI * 2);
      c.fillStyle = 'rgba(190,150,140,0.35)'; c.fill();
    }
    c.restore();
  }

  function drawRelics(c) {
    for (var i = 0; i < relics.length; i++) {
      var r = relics[i];
      if (r.taken) continue;
      var pulse = 1 + Math.sin(G.t * 3 + i * 1.7) * 0.07;
      c.save();
      c.translate(r.x, r.y);
      var g = c.createRadialGradient(0, 0, 2, 0, 0, 54 * pulse);
      g.addColorStop(0, 'rgba(255,70,48,0.26)');
      g.addColorStop(0.5, 'rgba(150,16,10,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 54 * pulse, 0, Math.PI * 2); c.fill();
      drawOrgan(c, r.type, G.t + i);
      c.restore();
    }
  }

  function drawExit(c) {
    var open = G.exitOpen;
    var t = G.t;
    c.save();
    c.translate(EXIT.x, EXIT.y);
    var glow = open ? 118 : 64;
    var g = c.createRadialGradient(0, 0, 2, 0, 0, glow);
    g.addColorStop(0, open ? 'rgba(255,120,95,0.42)' : 'rgba(150,24,20,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, glow, 0, Math.PI * 2); c.fill();

    var w = (open ? 42 : 30) + Math.sin(t * (open ? 4.5 : 2)) * 3;
    var h = 72;
    c.beginPath();
    c.moveTo(0, -h);
    c.bezierCurveTo(w, -h * 0.6, w, h * 0.6, 0, h);
    c.bezierCurveTo(-w, h * 0.6, -w, -h * 0.6, 0, -h);
    c.closePath();
    c.fillStyle = open ? '#3a0606' : '#180606';
    c.fill();
    c.strokeStyle = open ? 'rgba(255,130,100,0.85)' : 'rgba(150,44,40,0.5)';
    c.lineWidth = 3;
    c.stroke();

    if (open) {
      for (var i = 0; i < 5; i++) {
        var yy = -h * 0.7 + i * (h * 1.4 / 5);
        c.beginPath();
        c.moveTo(-w * 0.8, yy);
        c.quadraticCurveTo(0, yy + Math.sin(t * 5 + i) * 8, w * 0.8, yy);
        c.strokeStyle = 'rgba(255,90,70,0.25)';
        c.lineWidth = 1.5;
        c.stroke();
      }
    }
    c.restore();
  }

  function drawEyes(c) {
    for (var i = 0; i < eyes.length; i++) {
      var e = eyes[i];
      var blink = Math.max(0, Math.sin(G.t * e.spd + e.ph));
      var open = Math.pow(blink, 0.35);
      if (G.eyesFlash > 0) open = 1;
      if (open < 0.06) continue;
      c.save();
      c.translate(e.x, e.y);
      c.scale(1, 0.75 + open * 0.25);
      c.beginPath();
      c.ellipse(-4.6, 0, 5.2, 3.1 * open, 0, 0, Math.PI * 2);
      c.ellipse(4.6, 0, 5.2, 3.1 * open, 0, 0, Math.PI * 2);
      c.fillStyle = 'rgba(226,214,198,' + (0.5 + open * 0.45) + ')';
      c.fill();
      c.beginPath();
      c.arc(-4.6, 0, 1.5, 0, Math.PI * 2);
      c.arc(4.6, 0, 1.5, 0, Math.PI * 2);
      c.fillStyle = 'rgba(18,4,4,0.95)';
      c.fill();
      c.restore();
    }
  }

  function drawEnemyImpl(c) {
    var t = G.t;
    var hunting = enemy.mode === 'hunt';
    var sway = Math.sin(t * 2.3) * 3.4;
    var breathe = 1 + Math.sin(t * 3.1) * 0.02;

    c.save();
    c.translate(enemy.x, enemy.y);
    c.scale(1.22, 1.22);

    /* 影子 */
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath(); c.ellipse(0, 24, 30, 12, 0, 0, Math.PI * 2); c.fill();

    /* 光环（狩猎时） */
    if (hunting) {
      var ag = c.createRadialGradient(0, -10, 4, 0, -6, 64);
      ag.addColorStop(0, 'rgba(180,20,14,0.22)');
      ag.addColorStop(1, 'rgba(120,0,0,0)');
      c.fillStyle = ag;
      c.beginPath(); c.arc(0, -6, 64, 0, Math.PI * 2); c.fill();
    }

    /* 腿 */
    var legPhase = t * (enemy.moving ? 7 : 1);
    c.strokeStyle = '#160b0a';
    c.lineCap = 'round';
    c.lineWidth = 6.5;
    for (var i = 0; i < 2; i++) {
      var dir = i === 0 ? 1 : -1;
      var swing = Math.sin(legPhase + i * 2.6) * 6;
      c.beginPath();
      c.moveTo(dir * 4, 6);
      c.quadraticCurveTo(dir * (10 + swing * 0.4), 18, dir * 8 + swing, 30);
      c.stroke();
      c.strokeStyle = '#c4ad9a';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(dir * 8 + swing, 29);
      c.lineTo(dir * 8 + swing + dir * 4, 33);
      c.stroke();
      c.strokeStyle = '#160b0a';
      c.lineWidth = 6.5;
    }

    /* 长臂 */
    var reach = hunting ? 30 : 16;
    for (var a = 0; a < 2; a++) {
      var d3 = a === 0 ? 1 : -1;
      var wob = Math.sin(t * 3.4 + a * 2) * 4;
      c.strokeStyle = '#1d100e';
      c.lineWidth = 5.4;
      c.beginPath();
      c.moveTo(d3 * 10, -26);
      c.quadraticCurveTo(d3 * (20 + reach * 0.5), -10 + wob, d3 * (9 + reach * 0.55), 20 + wob * 0.5);
      c.stroke();
      /* 手 */
      c.save();
      c.translate(d3 * (9 + reach * 0.55), 21 + wob * 0.5);
      c.fillStyle = '#c9b3a0';
      c.beginPath(); c.ellipse(0, 0, 4.2, 5.4, 0.2 * d3, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#c9b3a0';
      c.lineWidth = 1.5;
      for (var f = 0; f < 3; f++) {
        c.beginPath();
        c.moveTo((f - 1) * 2.6, 3);
        c.lineTo((f - 1) * 3.4 + (hunting ? 2 : 0), 10 + Math.sin(t * 6 + f) * 1.6);
        c.stroke();
      }
      c.restore();
    }

    /* 躯干 */
    c.save();
    c.scale(breathe, breathe);
    c.beginPath();
    c.moveTo(-14, -30);
    c.quadraticCurveTo(-20, 0, -8, 12);
    c.lineTo(8, 12);
    c.quadraticCurveTo(20, 0, 14, -30);
    c.closePath();
    var g = c.createLinearGradient(-16, -32, 16, 14);
    g.addColorStop(0, '#553029');
    g.addColorStop(0.45, '#331b16');
    g.addColorStop(1, '#140a08');
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = 'rgba(8,3,3,0.85)';
    c.lineWidth = 1.4;
    c.stroke();

    /* 肋骨 */
    c.strokeStyle = 'rgba(198,166,150,0.2)';
    c.lineWidth = 1.3;
    for (var r = 0; r < 5; r++) {
      c.beginPath();
      c.moveTo(-10, -22 + r * 6);
      c.quadraticCurveTo(0, -18 + r * 6, 10, -22 + r * 6);
      c.stroke();
    }
    /* 胸口的缝合口 */
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(0, 8);
    c.strokeStyle = 'rgba(90,16,12,0.9)';
    c.lineWidth = 2.6;
    c.stroke();
    c.strokeStyle = 'rgba(10,4,4,0.9)';
    c.lineWidth = 0.9;
    for (var st = 0; st < 6; st++) {
      var yy = -22 + st * 5.5;
      c.beginPath();
      c.moveTo(-4, yy);
      c.lineTo(4, yy);
      c.stroke();
    }
    c.restore();

    /* 脖子 + 头 */
    c.save();
    c.translate(0, -34 + sway * 0.35);
    c.rotate(Math.sin(t * 1.5) * 0.1);
    c.strokeStyle = '#231310';
    c.lineWidth = 7;
    c.beginPath(); c.moveTo(0, 6); c.lineTo(0, 14); c.stroke();

    c.beginPath();
    c.ellipse(0, 0, 11.5, 16.5, 0, 0, Math.PI * 2);
    var hg = c.createRadialGradient(-3, -6, 1, 0, 2, 18);
    hg.addColorStop(0, '#e2cebb');
    hg.addColorStop(0.55, '#b7a08c');
    hg.addColorStop(1, '#5d4638');
    c.fillStyle = hg;
    c.fill();
    c.strokeStyle = 'rgba(50,24,18,0.7)';
    c.lineWidth = 1.2;
    c.stroke();

    /* 眼 */
    c.fillStyle = hunting ? 'rgba(255,64,40,1)' : 'rgba(14,3,3,0.95)';
    if (hunting) { c.shadowColor = 'rgba(255,50,32,0.95)'; c.shadowBlur = 16; }
    c.beginPath(); c.ellipse(-4.2, -5, 2.6, 3.4, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(4.4, -4.4, 2.2, 3.0, 0, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;

    /* 缝起来的嘴 */
    c.strokeStyle = '#3a0c0a';
    c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(-8, 7);
    for (var s2 = 0; s2 <= 6; s2++) {
      c.lineTo(-8 + s2 * 2.7, 7 + (s2 % 2 ? 3.8 : -1.4));
    }
    c.stroke();
    c.lineWidth = 0.9;
    c.strokeStyle = 'rgba(0,0,0,0.8)';
    for (var s3 = 0; s3 < 7; s3++) {
      var mx = -8 + s3 * 2.7;
      c.beginPath();
      c.moveTo(mx - 1.6, 4.4);
      c.lineTo(mx + 1.6, 9.2);
      c.stroke();
    }
    c.restore();

    c.restore();
  }

  function drawGhostFigure(c, g) {
    var t = G.t;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.38)';
    c.beginPath(); c.ellipse(0, 24, 22, 9, 0, 0, Math.PI * 2); c.fill();

    c.beginPath();
    c.moveTo(-12, -26);
    c.quadraticCurveTo(-18, 4, -6, 14);
    c.lineTo(6, 14);
    c.quadraticCurveTo(18, 4, 12, -26);
    c.closePath();
    c.fillStyle = 'rgba(9,4,4,0.96)';
    c.fill();

    c.beginPath();
    c.ellipse(0, -34, 10, 14, Math.sin(t * 1.3) * 0.12, 0, Math.PI * 2);
    c.fillStyle = 'rgba(206,189,169,0.92)';
    c.fill();

    c.fillStyle = 'rgba(8,3,3,0.95)';
    c.beginPath(); c.ellipse(-3.6, -37, 2.3, 3.1, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(3.9, -36.6, 2.0, 2.8, 0, 0, Math.PI * 2); c.fill();

    c.strokeStyle = 'rgba(46,8,8,0.95)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-6, -27.5);
    c.lineTo(6, -27.5);
    c.stroke();
    c.restore();
  }

  function drawPlayer(c) {
    var t = G.t;
    c.save();
    c.translate(player.x, player.y);

    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.beginPath(); c.ellipse(0, 13, 18, 8, 0, 0, Math.PI * 2); c.fill();

    c.beginPath();
    var n = 14;
    for (var i = 0; i <= n; i++) {
      var a = i / n * Math.PI * 2;
      var rr = 12 + Math.sin(a * 3 + t * 2.5) * 1.7;
      var x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.92;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    var g = c.createRadialGradient(0, -4, 2, 0, 2, 18);
    g.addColorStop(0, '#5c4a44');
    g.addColorStop(1, '#1a1110');
    c.fillStyle = g; c.fill();

    c.beginPath(); c.arc(0, -3, 7.4, 0, Math.PI * 2);
    c.fillStyle = '#c7b1a2'; c.fill();
    c.beginPath(); c.arc(0, -5, 7.4, Math.PI * 1.03, Math.PI * 1.97);
    c.fillStyle = '#211514'; c.fill();

    c.save();
    c.rotate(player.ang);
    c.fillStyle = '#e8d9b8';
    c.fillRect(6, -2.2, 10, 4.4);
    c.fillStyle = 'rgba(255,238,200,0.85)';
    c.beginPath(); c.arc(16, 0, 2.2, 0, Math.PI * 2); c.fill();
    c.restore();

    c.restore();
  }

  function drawFog(px, py, aim) {
    var R = G.lightR || 680;
    var Rs = R * ZOOM;
    var flick = 1;
    if (G.flick > 0.001) flick = 1 - G.flick * (0.5 + Math.random() * 0.45);
    flick = clamp(flick, 0.15, 1);

    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
    sctx.clearRect(0, 0, VW, VH);
    sctx.fillStyle = 'rgba(3,1,1,0.925)';
    sctx.fillRect(0, 0, VW, VH);
    sctx.globalCompositeOperation = 'destination-out';

    var i, p;

    /* 身体余光 */
    var hr = 178 * ZOOM;
    var hg = sctx.createRadialGradient(px, py, 0, px, py, hr);
    hg.addColorStop(0, 'rgba(0,0,0,1)');
    hg.addColorStop(0.4, 'rgba(0,0,0,0.74)');
    hg.addColorStop(0.72, 'rgba(0,0,0,0.26)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = hg;
    sctx.beginPath(); sctx.arc(px, py, hr, 0, Math.PI * 2); sctx.fill();

    /* 手电筒锥（被墙挡住） */
    var poly = lightPoly(player.x, player.y, aim, 0.42, R);
    sctx.beginPath();
    sctx.moveTo(px, py);
    for (i = 0; i < poly.length; i++) {
      p = poly[i];
      sctx.lineTo(px + (p[0] - player.x) * ZOOM, py + (p[1] - player.y) * ZOOM);
    }
    sctx.closePath();
    var cg = sctx.createRadialGradient(px, py, 12, px, py, Rs);
    cg.addColorStop(0, 'rgba(0,0,0,' + flick + ')');
    cg.addColorStop(0.6, 'rgba(0,0,0,' + (0.86 * flick) + ')');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    sctx.fillStyle = cg;
    sctx.fill();

    sctx.globalCompositeOperation = 'source-over';
    ct.drawImage(shadeCv, 0, 0, VW, VH);

    /* 暖光叠加 */
    ct.save();
    ct.globalCompositeOperation = 'lighter';
    var wg = ct.createRadialGradient(px, py, 0, px, py, Rs * 0.92);
    wg.addColorStop(0, 'rgba(255,200,144,' + (0.15 * flick) + ')');
    wg.addColorStop(0.45, 'rgba(255,152,96,' + (0.075 * flick) + ')');
    wg.addColorStop(1, 'rgba(0,0,0,0)');
    ct.fillStyle = wg;
    ct.beginPath(); ct.arc(px, py, Rs * 0.92, 0, Math.PI * 2); ct.fill();
    ct.restore();
  }

  function drawBeacons(px, py) {
    ct.save();
    ct.globalCompositeOperation = 'lighter';
    for (var i = 0; i < relics.length; i++) {
      var r = relics[i];
      if (r.taken) continue;
      var d = Math.hypot(r.x - player.x, r.y - player.y);
      var a = 0.5 * Math.pow(clamp(1 - d / 1900, 0, 1), 0.8) * (0.7 + Math.sin(G.t * 2.4 + i) * 0.3);
      if (a <= 0.004) continue;
      var sx = px + (r.x - player.x) * ZOOM;
      var sy = py + (r.y - player.y) * ZOOM;
      var gr = 74 * ZOOM;
      var g = ct.createRadialGradient(sx, sy, 0, sx, sy, gr);
      g.addColorStop(0, 'rgba(255,66,44,' + a + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ct.fillStyle = g;
      ct.beginPath(); ct.arc(sx, sy, gr, 0, Math.PI * 2); ct.fill();
    }
    for (var v = 0; v < valves.length; v++) {
      var V = valves[v];
      if (V.done) continue;
      var dv = Math.hypot(V.x - player.x, V.y - player.y);
      var av = 0.5 * Math.pow(clamp(1 - dv / 1900, 0, 1), 0.8) * (0.7 + Math.sin(G.t * 3 + v) * 0.3);
      var vx = px + (V.x - player.x) * ZOOM, vy = py + (V.y - player.y) * ZOOM;
      var vg2 = ct.createRadialGradient(vx, vy, 0, vx, vy, 74 * ZOOM);
      vg2.addColorStop(0, 'rgba(255,160,60,' + av + ')');
      vg2.addColorStop(1, 'rgba(0,0,0,0)');
      ct.fillStyle = vg2;
      ct.beginPath(); ct.arc(vx, vy, 74 * ZOOM, 0, Math.PI * 2); ct.fill();
    }
    for (var k2 = 0; k2 < pads.length; k2++) {
      var PD = pads[k2];
      if (PD.on) continue;
      var dp = Math.hypot(PD.x - player.x, PD.y - player.y);
      var ap = 0.45 * Math.pow(clamp(1 - dp / 1900, 0, 1), 0.8) * (0.7 + Math.sin(G.t * 2.2 + k2) * 0.3);
      var pxk = px + (PD.x - player.x) * ZOOM, pyk = py + (PD.y - player.y) * ZOOM;
      var pg2 = ct.createRadialGradient(pxk, pyk, 0, pxk, pyk, 70 * ZOOM);
      pg2.addColorStop(0, 'rgba(110,255,190,' + ap + ')');
      pg2.addColorStop(1, 'rgba(0,0,0,0)');
      ct.fillStyle = pg2;
      ct.beginPath(); ct.arc(pxk, pyk, 70 * ZOOM, 0, Math.PI * 2); ct.fill();
    }
    if (G.exitOpen) {
      var dd = Math.hypot(EXIT.x - player.x, EXIT.y - player.y);
      var aa = clamp(1 - dd / 1500, 0, 1) * 0.5 * (0.7 + Math.sin(G.t * 3) * 0.3);
      var ex = px + (EXIT.x - player.x) * ZOOM;
      var ey = py + (EXIT.y - player.y) * ZOOM;
      var er = 130 * ZOOM;
      var eg = ct.createRadialGradient(ex, ey, 0, ex, ey, er);
      eg.addColorStop(0, 'rgba(255,120,90,' + aa + ')');
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ct.fillStyle = eg;
      ct.beginPath(); ct.arc(ex, ey, er, 0, Math.PI * 2); ct.fill();
    }
    ct.restore();
  }

  function drawDrips() {
    for (var i = 0; i < G.drips.length; i++) {
      var d = G.drips[i];
      var grad = ft.createLinearGradient(d.x, 0, d.x, d.y);
      grad.addColorStop(0, 'rgba(70,2,4,0)');
      grad.addColorStop(0.6, 'rgba(88,4,6,0.5)');
      grad.addColorStop(1, 'rgba(120,8,8,0.85)');
      ft.strokeStyle = grad;
      ft.lineWidth = d.w;
      ft.lineCap = 'round';
      ft.beginPath();
      ft.moveTo(d.x, 0);
      ft.lineTo(d.x, d.y);
      ft.stroke();
      ft.beginPath();
      ft.ellipse(d.x, d.y, d.w * 0.9, d.w * 1.2, 0, 0, Math.PI * 2);
      ft.fillStyle = 'rgba(120,8,8,0.9)';
      ft.fill();
    }
  }

  function drawScareFace() {
    var prog = clamp(1 - (G.scarUntil - G.t * 1000) / G.scarDur, 0, 1);
    var rnd = mulberry32(G.scarSeed);
    var w = VW, h = VH;

    ft.save();
    ft.translate((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24);
    ft.fillStyle = '#050202';
    ft.fillRect(-60, -60, w + 120, h + 120);

    var cx = w * 0.5 + (rnd() - 0.5) * w * 0.05;
    var cy = h * 0.5 + (rnd() - 0.5) * h * 0.04;
    var grow = 0.78 + prog * 0.46;
    var ry = Math.min(h * 0.68, w * 0.92) * grow;
    var rx = ry * (0.55 + rnd() * 0.08);

    /* ---------- 头骨 ---------- */
    ft.beginPath();
    ft.moveTo(cx, cy - ry);
    ft.bezierCurveTo(cx + rx * 1.2, cy - ry * 0.52, cx + rx * 1.02, cy + ry * 0.18, cx + rx * 0.56, cy + ry * 0.56);
    ft.bezierCurveTo(cx + rx * 0.31, cy + ry * 0.9, cx + rx * 0.13, cy + ry * 1.0, cx, cy + ry * 1.03);
    ft.bezierCurveTo(cx - rx * 0.13, cy + ry * 1.0, cx - rx * 0.31, cy + ry * 0.9, cx - rx * 0.56, cy + ry * 0.56);
    ft.bezierCurveTo(cx - rx * 1.02, cy + ry * 0.18, cx - rx * 1.2, cy - ry * 0.52, cx, cy - ry);
    ft.closePath();

    ft.save();
    ft.clip();

    /* 皮肤 */
    var sk = ft.createRadialGradient(cx - rx * 0.18, cy - ry * 0.42, rx * 0.05, cx, cy + ry * 0.1, ry * 1.3);
    sk.addColorStop(0, '#a89080');
    sk.addColorStop(0.3, '#7d6757');
    sk.addColorStop(0.62, '#443228');
    sk.addColorStop(0.86, '#1b110d');
    sk.addColorStop(1, '#080404');
    ft.fillStyle = sk;
    ft.fillRect(cx - rx * 1.4, cy - ry * 1.4, rx * 2.8, ry * 2.8);

    /* 颊窝 / 眼窝阴影 */
    var holes = [
      [cx - rx * 0.52, cy + ry * 0.12, rx * 0.34, ry * 0.5],
      [cx + rx * 0.52, cy + ry * 0.12, rx * 0.34, ry * 0.5],
      [cx - rx * 0.46, cy - ry * 0.28, rx * 0.4, ry * 0.3],
      [cx + rx * 0.46, cy - ry * 0.28, rx * 0.4, ry * 0.3]
    ];
    for (var hh = 0; hh < holes.length; hh++) {
      var H = holes[hh];
      var hg = ft.createRadialGradient(H[0], H[1], 0, H[0], H[1], H[2] * 1.6);
      hg.addColorStop(0, 'rgba(6,3,3,0.62)');
      hg.addColorStop(1, 'rgba(6,3,3,0)');
      ft.fillStyle = hg;
      ft.beginPath();
      ft.ellipse(H[0], H[1], H[2] * 1.6, H[3] * 1.5, 0, 0, Math.PI * 2);
      ft.fill();
    }

    /* 皮下斑点 / 斑 */
    for (var sp = 0; sp < 90; sp++) {
      var px2 = cx + (rnd() - 0.5) * rx * 2;
      var py2 = cy + (rnd() - 0.5) * ry * 2.1;
      var rr2 = 2 + rnd() * rx * 0.08;
      ft.beginPath();
      ft.ellipse(px2, py2, rr2, rr2 * (0.5 + rnd()), rnd() * 3, 0, Math.PI * 2);
      var dark = rnd() < 0.72;
      ft.fillStyle = dark
        ? 'rgba(22,12,10,' + (0.1 + rnd() * 0.35) + ')'
        : 'rgba(150,110,95,' + (0.04 + rnd() * 0.1) + ')';
      ft.fill();
    }

    /* 静脉 */
    for (var vn = 0; vn < 60; vn++) {
      var sx = cx + (rnd() - 0.5) * rx * 1.9;
      var sy = cy + (rnd() - 0.5) * ry * 2;
      ft.beginPath();
      ft.moveTo(sx, sy);
      ft.bezierCurveTo(
        sx + (rnd() - 0.5) * rx * 0.6, sy + (rnd() - 0.5) * ry * 0.3,
        sx + (rnd() - 0.5) * rx * 0.6, sy + (rnd() - 0.5) * ry * 0.3,
        sx + (rnd() - 0.5) * rx * 0.9, sy + (rnd() - 0.5) * ry * 0.7
      );
      ft.strokeStyle = 'rgba(58,4,6,' + (0.14 + rnd() * 0.3) + ')';
      ft.lineWidth = 0.6 + rnd() * 1.6;
      ft.stroke();
    }

    /* 缝合的旧疤 */
    for (var sc = 0; sc < 3; sc++) {
      var x0 = cx + (rnd() - 0.5) * rx * 1.1;
      var y0 = cy + (rnd() - 0.5) * ry * 1.4;
      var ang = (rnd() - 0.5) * 1.2;
      var len = rx * (0.3 + rnd() * 0.5);
      var x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
      ft.strokeStyle = 'rgba(40,0,0,0.75)';
      ft.lineWidth = 2;
      ft.beginPath(); ft.moveTo(x0, y0); ft.lineTo(x1, y1); ft.stroke();
      ft.strokeStyle = 'rgba(0,0,0,0.85)';
      ft.lineWidth = 0.9;
      var nSt = 7;
      for (var st = 0; st < nSt; st++) {
        var tt = st / nSt;
        var mx2 = x0 + (x1 - x0) * tt, my2 = y0 + (y1 - y0) * tt;
        var nx2 = -Math.sin(ang) * 5, ny2 = Math.cos(ang) * 5;
        ft.beginPath();
        ft.moveTo(mx2 - nx2, my2 - ny2);
        ft.lineTo(mx2 + nx2, my2 + ny2);
        ft.stroke();
      }
    }
    ft.restore();

    /* ---------- 眼睛 ---------- */
    function drawEye(ex, ey, erx, ery, lidDrop) {
      var sock = ft.createRadialGradient(ex, ey, 0, ex, ey, erx * 1.7);
      sock.addColorStop(0, 'rgba(4,2,2,0.98)');
      sock.addColorStop(0.65, 'rgba(14,5,4,0.95)');
      sock.addColorStop(1, 'rgba(16,6,5,0)');
      ft.fillStyle = sock;
      ft.beginPath();
      ft.ellipse(ex, ey, erx * 1.7, ery * 1.9, 0, 0, Math.PI * 2);
      ft.fill();

      ft.save();
      ft.beginPath();
      ft.ellipse(ex, ey, erx, ery * 0.95, (rnd() - 0.5) * 0.25, 0, Math.PI * 2);
      ft.clip();

      var eg = ft.createRadialGradient(ex, ey - ery * 0.4, 1, ex, ey, erx);
      eg.addColorStop(0, '#cfc4b2');
      eg.addColorStop(0.55, '#9a8b78');
      eg.addColorStop(1, '#3a2c24');
      ft.fillStyle = eg;
      ft.fillRect(ex - erx * 2, ey - ery * 2, erx * 4, ery * 4);

      /* 血丝 */
      for (var bl = 0; bl < 14; bl++) {
        ft.beginPath();
        ft.moveTo(ex + (rnd() - 0.5) * erx * 1.6, ey + (rnd() - 0.5) * ery);
        ft.quadraticCurveTo(
          ex + (rnd() - 0.5) * erx * 1.4, ey + (rnd() - 0.5) * ery,
          ex + (rnd() - 0.5) * erx * 1.9, ey + (rnd() - 0.5) * ery
        );
        ft.strokeStyle = 'rgba(140,12,12,' + (0.2 + rnd() * 0.4) + ')';
        ft.lineWidth = 0.6 + rnd() * 1.2;
        ft.stroke();
      }

      /* 虹膜 */
      var ir = erx * (0.34 + rnd() * 0.16);
      ft.beginPath();
      ft.arc(ex + (rnd() - 0.5) * erx * 0.2, ey + ery * 0.08, ir, 0, Math.PI * 2);
      ft.fillStyle = '#8c7326';
      ft.fill();
      ft.beginPath();
      ft.arc(ex + (rnd() - 0.5) * erx * 0.2, ey + ery * 0.08, ir * 0.96, 0, Math.PI * 2);
      ft.strokeStyle = 'rgba(30,16,2,0.8)';
      ft.lineWidth = 1.4;
      ft.stroke();
      ft.beginPath();
      ft.arc(ex + (rnd() - 0.5) * erx * 0.2, ey + ery * 0.08, ir * 0.55, 0, Math.PI * 2);
      ft.fillStyle = '#000';
      ft.fill();

      /* 上眼睑（遮住大半，露出凶光） */
      ft.beginPath();
      ft.moveTo(ex - erx * 1.1, ey - ery * (1.2 - lidDrop));
      ft.quadraticCurveTo(ex, ey - ery * (0.2 - lidDrop), ex + erx * 1.1, ey - ery * (1.15 - lidDrop));
      ft.lineTo(ex + erx * 1.1, ey - ery * 2.4);
      ft.lineTo(ex - erx * 1.1, ey - ery * 2.4);
      ft.closePath();
      ft.fillStyle = '#080505';
      ft.fill();

      ft.restore();

      /* 血的痕迹 */
      if (rnd() < 0.9) {
        ft.beginPath();
        ft.moveTo(ex + (rnd() - 0.5) * erx * 0.4, ey + ery * 0.7);
        ft.bezierCurveTo(
          ex + erx * 0.2, ey + ery * 2.2,
          ex - erx * 0.1, ey + ery * 3.4,
          ex + (rnd() - 0.5) * erx, ey + ery * (3.6 + rnd() * 2.4)
        );
        ft.strokeStyle = 'rgba(74,2,4,0.65)';
        ft.lineWidth = 2 + rnd() * 4.5;
        ft.lineCap = 'round';
        ft.stroke();
      }
    }

    var eyeY = cy - ry * 0.24;
    drawEye(cx - rx * 0.44, eyeY + (rnd() - 0.5) * ry * 0.06, rx * 0.24, ry * 0.125, 0.55 + rnd() * 0.2);
    drawEye(cx + rx * 0.42, eyeY + (rnd() - 0.5) * ry * 0.08, rx * 0.21, ry * 0.1, 0.45 + rnd() * 0.25);

    /* ---------- 鼻（两个塌陷的洞） ---------- */
    for (var nn = 0; nn < 2; nn++) {
      var nx3 = cx + (nn === 0 ? -1 : 1) * rx * 0.1;
      var ny3 = cy + ry * 0.1;
      ft.beginPath();
      ft.ellipse(nx3, ny3, rx * 0.06, ry * 0.05, (rnd() - 0.5) * 0.5, 0, Math.PI * 2);
      ft.fillStyle = 'rgba(4,2,2,0.95)';
      ft.fill();
      ft.beginPath();
      ft.ellipse(nx3, ny3 - ry * 0.01, rx * 0.075, ry * 0.06, 0, 0, Math.PI * 2);
      ft.strokeStyle = 'rgba(30,14,10,0.5)';
      ft.lineWidth = 1.2;
      ft.stroke();
    }

    /* ---------- 嘴 ---------- */
    var mw = rx * 1.16;
    var mh = ry * 0.42;
    var my = cy + ry * 0.36;
    var segs = 11;
    ft.beginPath();
    ft.moveTo(cx - mw / 2, my);
    for (var i = 1; i <= segs; i++) {
      var t1 = i / segs;
      ft.lineTo(cx - mw / 2 + mw * t1, my + (i % 2 ? -1 : 1) * (1 + rnd() * 9));
    }
    for (var i2 = segs; i2 >= 1; i2--) {
      var t2 = i2 / segs;
      ft.lineTo(cx - mw / 2 + mw * t2, my + mh + (i2 % 2 ? 1 : -1) * (2 + rnd() * 11));
    }
    ft.closePath();
    ft.fillStyle = '#050203';
    ft.fill();
    ft.strokeStyle = 'rgba(52,4,6,0.85)';
    ft.lineWidth = 2.4;
    ft.stroke();

    /* 牙（大小不一、也有缺的） */
    for (var t3 = 0; t3 < 19; t3++) {
      var tx3 = cx - mw * 0.465 + mw * 0.93 * (t3 / 18);
      if (rnd() < 0.16) continue;
      var wide = mw * (0.022 + rnd() * 0.016);
      var lenU = mh * (0.18 + rnd() * 0.62);
      ft.beginPath();
      ft.moveTo(tx3, my + 2);
      ft.lineTo(tx3 + wide, my + 2);
      ft.lineTo(tx3 + wide * 0.5 + (rnd() - 0.5) * 4, my + 2 + lenU);
      ft.closePath();
      ft.fillStyle = 'rgba(206,194,170,' + (0.72 + rnd() * 0.24) + ')';
      ft.fill();
      if (rnd() < 0.14) {
        ft.strokeStyle = 'rgba(40,10,6,0.6)';
        ft.lineWidth = 1;
        ft.beginPath();
        ft.moveTo(tx3 + wide * 0.3, my + 6);
        ft.lineTo(tx3 + wide * 0.6, my + 6 + lenU * 0.6);
        ft.stroke();
      }

      var lenD = mh * (0.14 + rnd() * 0.46);
      ft.beginPath();
      ft.moveTo(tx3, my + mh - 2);
      ft.lineTo(tx3 + wide, my + mh - 2);
      ft.lineTo(tx3 + wide * 0.5 + (rnd() - 0.5) * 4, my + mh - 2 - lenD);
      ft.closePath();
      ft.fillStyle = 'rgba(182,170,148,' + (0.72 + rnd() * 0.2) + ')';
      ft.fill();
    }

    /* 嘴里的血 */
    ft.beginPath();
    ft.moveTo(cx - mw * 0.34, my + mh * 0.55);
    ft.bezierCurveTo(cx - mw * 0.1, my + mh * 1.05, cx + mw * 0.1, my + mh * 1.1, cx + mw * 0.3, my + mh * 0.5);
    ft.lineTo(cx + mw * 0.3, my + mh + 6);
    ft.lineTo(cx - mw * 0.34, my + mh + 6);
    ft.closePath();
    ft.fillStyle = 'rgba(92,3,6,0.55)';
    ft.fill();

    /* 嘴角缝合 */
    for (var cs = 0; cs < 2; cs++) {
      var dir = cs === 0 ? -1 : 1;
      var bx = cx + dir * mw * 0.5;
      ft.strokeStyle = 'rgba(0,0,0,0.9)';
      ft.lineWidth = 1.8;
      ft.beginPath();
      ft.moveTo(bx, my + mh * 0.1);
      ft.lineTo(bx + dir * rx * 0.16, my + mh * 0.55);
      ft.stroke();
      ft.lineWidth = 1;
      for (var st2 = 0; st2 < 5; st2++) {
        var tt2 = (st2 + 0.5) / 5;
        var mx3 = bx + dir * rx * 0.16 * tt2;
        var my3 = my + mh * (0.1 + 0.45 * tt2);
        ft.beginPath();
        ft.moveTo(mx3 - 4, my3 - 4);
        ft.lineTo(mx3 + 4, my3 + 4);
        ft.stroke();
      }
    }

    /* 头发：几缕湿的 */
    for (var hr = 0; hr < 14; hr++) {
      var hx = cx + (rnd() - 0.5) * rx * 1.5;
      ft.beginPath();
      ft.moveTo(hx, cy - ry * (0.85 + rnd() * 0.1));
      ft.bezierCurveTo(
        hx + (rnd() - 0.5) * 40, cy - ry * 0.4,
        hx + (rnd() - 0.5) * 60, cy + ry * 0.1,
        hx + (rnd() - 0.5) * 50, cy + ry * (0.3 + rnd() * 0.4)
      );
      ft.strokeStyle = 'rgba(6,4,4,' + (0.35 + rnd() * 0.45) + ')';
      ft.lineWidth = 1 + rnd() * 2.6;
      ft.stroke();
    }

    /* ---------- 撕裂带 / 撕裂 ---------- */
    for (var bar = 0; bar < 20; bar++) {
      var by = Math.random() * h;
      var bh = 1 + Math.random() * 22;
      ft.fillStyle = 'rgba(0,0,0,' + (0.1 + Math.random() * 0.6) + ')';
      ft.fillRect(0, by, w, bh);
    }
    for (var ln = 0; ln < 6; ln++) {
      ft.fillStyle = 'rgba(170,18,12,' + (0.06 + Math.random() * 0.22) + ')';
      ft.fillRect(0, Math.random() * h, w, 1);
    }

    /* ---------- 暗角 ---------- */
    var vg = ft.createRadialGradient(cx, cy, ry * 0.35, cx, cy, ry * 1.5);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.58, 'rgba(0,0,0,0.22)');
    vg.addColorStop(1, 'rgba(0,0,0,0.88)');
    ft.fillStyle = vg;
    ft.fillRect(-60, -60, w + 120, h + 120);

    ft.restore();
  }

  function drawHand(c, x, y, ang, sc, seed) {
    var r = mulberry32(seed || 7);
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    c.scale(sc, sc);

    /* 前臂 */
    var g = c.createLinearGradient(-40, 0, 40, 0);
    g.addColorStop(0, '#3a1512');
    g.addColorStop(0.35, '#93443a');
    g.addColorStop(0.62, '#b85847');
    g.addColorStop(1, '#2d0d0a');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-30, 190);
    c.quadraticCurveTo(-22, 90, -19, 30);
    c.lineTo(19, 30);
    c.quadraticCurveTo(22, 90, 30, 190);
    c.closePath();
    c.fill();

    /* 手掌 */
    c.beginPath();
    c.moveTo(-30, 34);
    c.quadraticCurveTo(-40, -12, -26, -40);
    c.quadraticCurveTo(0, -56, 26, -40);
    c.quadraticCurveTo(40, -12, 30, 34);
    c.quadraticCurveTo(0, 52, -30, 34);
    c.closePath();
    var pg = c.createRadialGradient(-6, -12, 4, 0, 0, 52);
    pg.addColorStop(0, '#c26a55');
    pg.addColorStop(1, '#5c1c15');
    c.fillStyle = pg;
    c.fill();

    /* 手指 */
    c.lineCap = 'round';
    for (var f = 0; f < 4; f++) {
      var a = -0.62 + f * 0.36;
      var bx = Math.sin(a) * 17;
      var by = -38 + Math.abs(a) * 8;
      var len1 = 44 + (f === 1 || f === 2 ? 8 : 0);
      var len2 = 32 + (f === 2 ? 6 : 0);
      var sx = bx + Math.sin(a) * len1;
      var sy = by - Math.cos(a) * len1;
      c.strokeStyle = '#a34d3d';
      c.lineWidth = 16;
      c.beginPath();
      c.moveTo(bx, by);
      c.quadraticCurveTo(bx + Math.sin(a) * len1 * 0.4, by - Math.cos(a) * len1 * 0.7, sx, sy);
      c.stroke();
      c.strokeStyle = '#b25a46';
      c.lineWidth = 13;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx + Math.sin(a) * len2, sy - Math.cos(a) * len2);
      c.stroke();
      c.fillStyle = '#c9b3a2';
      c.beginPath();
      c.arc(sx + Math.sin(a) * len2, sy - Math.cos(a) * len2, 5.4, 0, Math.PI * 2);
      c.fill();
    }
    /* 拇指 */
    c.strokeStyle = '#a34d3d';
    c.lineWidth = 17;
    c.beginPath();
    c.moveTo(-24, -6);
    c.quadraticCurveTo(-52, -22, -54, -48);
    c.stroke();

    /* 湿光 */
    c.fillStyle = 'rgba(255,190,170,0.12)';
    c.beginPath();
    c.ellipse(-8, -18, 14, 22, -0.3, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  /* 无数只手从四边涌进来 */
  function drawScareHands(prog) {
    var w = VW, h = VH;
    ft.fillStyle = '#070202';
    ft.fillRect(-30, -30, w + 60, h + 60);
    var n = 14;
    for (var i = 0; i < n; i++) {
      var side = i % 4;
      var t = (i / n);
      var push = prog * 0.78 + (i % 3) * 0.05;
      var cx, cy, ang;
      if (side === 0) { cx = w * (0.08 + 0.84 * t); cy = h + 190; ang = (t - 0.5) * 0.6; }
      else if (side === 1) { cx = w + 190; cy = h * (0.1 + 0.8 * t); ang = Math.PI / 2 + (t - 0.5) * 0.6; }
      else if (side === 2) { cx = w * (0.08 + 0.84 * t); cy = -190; ang = Math.PI + (t - 0.5) * 0.6; }
      else { cx = -190; cy = h * (0.1 + 0.8 * t); ang = -Math.PI / 2 + (t - 0.5) * 0.6; }
      var tx = w / 2 + (cx - w / 2) * (1 - push);
      var ty = h / 2 + (cy - h / 2) * (1 - push);
      drawHand(ft, tx, ty, ang, 1.5 + (i % 4) * 0.28, 91 + i * 13);
    }
    var vg = ft.createRadialGradient(w / 2, h / 2, h * 0.08, w / 2, h / 2, h * 0.82);
    vg.addColorStop(0, 'rgba(0,0,0,0.05)');
    vg.addColorStop(1, 'rgba(0,0,0,0.78)');
    ft.fillStyle = vg;
    ft.fillRect(0, 0, w, h);
  }

  /* 一张嘴从下方升起来咬合 */
  function drawScareMouth(prog) {
    var w = VW, h = VH;
    ft.fillStyle = '#050101';
    ft.fillRect(-30, -30, w + 60, h + 60);

    var R = Math.min(w, h) * 0.62;
    var cy = h * (1.28 - prog * 0.78);
    var cx = w / 2;

    /* 口腔 */
    ft.beginPath();
    ft.ellipse(cx, cy, R * 1.02, R * 0.72, 0, 0, Math.PI * 2);
    var g = ft.createRadialGradient(cx, cy + R * 0.1, R * 0.05, cx, cy, R * 1.05);
    g.addColorStop(0, '#050000');
    g.addColorStop(0.5, '#160001');
    g.addColorStop(0.85, '#3c0406');
    g.addColorStop(1, '#6b0c10');
    ft.fillStyle = g;
    ft.fill();

    /* 舌根 */
    ft.beginPath();
    ft.ellipse(cx, cy + R * 0.52, R * 0.62, R * 0.2, 0, 0, Math.PI * 2);
    ft.fillStyle = '#4a0d10';
    ft.fill();

    /* 牙：沿椭圆内缘向里长 */
    var n = 30;
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2;
      var rimX = cx + Math.cos(a) * R * 0.98;
      var rimY = cy + Math.sin(a) * R * 0.69;
      var inX = cx + Math.cos(a) * R * 0.72;
      var inY = cy + Math.sin(a) * R * 0.5;
      var base = 7 + (i % 5) * 2;
      ft.beginPath();
      ft.moveTo(rimX + Math.cos(a + 1.57) * base, rimY + Math.sin(a + 1.57) * base * 0.7);
      ft.lineTo(rimX - Math.cos(a + 1.57) * base, rimY - Math.sin(a + 1.57) * base * 0.7);
      ft.lineTo(inX, inY);
      ft.closePath();
      ft.fillStyle = i % 4 === 0 ? 'rgba(154,126,104,0.95)' : 'rgba(214,200,172,0.96)';
      ft.fill();
      ft.strokeStyle = 'rgba(40,14,10,0.5)';
      ft.lineWidth = 1;
      ft.stroke();
    }

    /* 唇 */
    ft.beginPath();
    ft.ellipse(cx, cy, R * 1.02, R * 0.72, 0, 0, Math.PI * 2);
    ft.strokeStyle = 'rgba(118,14,18,0.95)';
    ft.lineWidth = 26;
    ft.stroke();
    ft.strokeStyle = 'rgba(40,2,4,0.9)';
    ft.lineWidth = 9;
    ft.stroke();
  }

  /* 门缝里的眼睛，越睁越大 */
  function drawScareEye(prog) {
    var w = VW, h = VH;
    ft.fillStyle = '#000';
    ft.fillRect(-30, -30, w + 60, h + 60);

    var slitW = w * (0.04 + prog * 0.5);
    var cx = w / 2, cy = h / 2;
    var erx = Math.min(slitW * 0.44, w * 0.3);
    var ery = erx * 0.46;
    var lid = Math.max(0.06, prog) * 1.0;

    /* 缝里的红光 */
    var g = ft.createLinearGradient(cx - slitW / 2, 0, cx + slitW / 2, 0);
    g.addColorStop(0, 'rgba(90,4,4,0)');
    g.addColorStop(0.5, 'rgba(180,30,22,0.55)');
    g.addColorStop(1, 'rgba(90,4,4,0)');
    ft.fillStyle = g;
    ft.fillRect(cx - slitW / 2, 0, slitW, h);

    /* 眼白 + 眼形（上下眼皮曲线） */
    ft.save();
    ft.beginPath();
    ft.moveTo(cx - erx, cy);
    ft.quadraticCurveTo(cx, cy - ery * 2 * lid, cx + erx, cy);
    ft.quadraticCurveTo(cx, cy + ery * 1.55 * lid, cx - erx, cy);
    ft.closePath();
    ft.clip();
    ft.fillStyle = '#cfc3ae';
    ft.fillRect(cx - erx, cy - ery * 2, erx * 2, ery * 4);

    /* 血丝 */
    for (var i = 0; i < 18; i++) {
      ft.beginPath();
      ft.moveTo(cx + (Math.random() - 0.5) * erx * 2, cy + (Math.random() - 0.5) * ery);
      ft.quadraticCurveTo(cx + (Math.random() - 0.5) * erx * 1.6, cy + (Math.random() - 0.5) * ery,
        cx + (Math.random() - 0.5) * erx * 2, cy + (Math.random() - 0.5) * ery);
      ft.strokeStyle = 'rgba(140,12,12,' + (0.2 + Math.random() * 0.35) + ')';
      ft.lineWidth = 1 + Math.random() * 1.6;
      ft.stroke();
    }

    /* 虹膜 */
    var ir = erx * 0.46;
    var ix = cx + Math.sin(G.t * 3) * erx * 0.18;
    ft.beginPath();
    ft.arc(ix, cy, ir, 0, Math.PI * 2);
    ft.fillStyle = '#7d5b18';
    ft.fill();
    for (var k = 0; k < 26; k++) {
      var a = k / 26 * Math.PI * 2;
      ft.beginPath();
      ft.moveTo(ix + Math.cos(a) * ir * 0.35, cy + Math.sin(a) * ir * 0.35);
      ft.lineTo(ix + Math.cos(a) * ir * 0.95, cy + Math.sin(a) * ir * 0.95);
      ft.strokeStyle = 'rgba(40,26,4,0.55)';
      ft.lineWidth = 1.4;
      ft.stroke();
    }
    ft.beginPath();
    ft.arc(ix, cy, ir * 0.42 + Math.sin(G.t * 5) * 1.5, 0, Math.PI * 2);
    ft.fillStyle = '#000';
    ft.fill();
    ft.beginPath();
    ft.arc(ix - ir * 0.24, cy - ir * 0.26, ir * 0.11, 0, Math.PI * 2);
    ft.fillStyle = 'rgba(255,255,255,0.8)';
    ft.fill();
    ft.restore();

    /* 眼皮厚边 */
    ft.lineWidth = 6;
    ft.strokeStyle = '#0a0303';
    ft.beginPath();
    ft.moveTo(cx - erx, cy);
    ft.quadraticCurveTo(cx, cy - ery * 2 * lid, cx + erx, cy);
    ft.stroke();
    ft.beginPath();
    ft.moveTo(cx - erx, cy);
    ft.quadraticCurveTo(cx, cy + ery * 1.55 * lid, cx + erx, cy);
    ft.stroke();

    /* 睫毛 */
    for (var l = 0; l < 16; l++) {
      var tt = l / 15;
      var lx = cx - erx + tt * erx * 2;
      var ly = cy - Math.sin(tt * Math.PI) * ery * 1.6 * lid;
      ft.beginPath();
      ft.moveTo(lx, ly);
      ft.lineTo(lx + (tt - 0.5) * 12, ly - 16 - Math.random() * 10);
      ft.strokeStyle = 'rgba(10,4,4,0.9)';
      ft.lineWidth = 2;
      ft.stroke();
    }

    /* 门框的暗边 */
    var fg = ft.createLinearGradient(cx - slitW / 2 - 60, 0, cx - slitW / 2 + 10, 0);
    fg.addColorStop(0, 'rgba(0,0,0,1)');
    fg.addColorStop(1, 'rgba(0,0,0,0)');
    ft.fillStyle = fg;
    ft.fillRect(cx - slitW / 2 - 60, 0, 70, h);
    var fg2 = ft.createLinearGradient(cx + slitW / 2 + 60, 0, cx + slitW / 2 - 10, 0);
    fg2.addColorStop(0, 'rgba(0,0,0,1)');
    fg2.addColorStop(1, 'rgba(0,0,0,0)');
    ft.fillStyle = fg2;
    ft.fillRect(cx + slitW / 2 - 10, 0, 70, h);
  }

  /* 一条脖子从天花板上垂下来，脸贴到镜头上 */
  function drawScareNeck(prog) {
    var w = VW, h = VH;
    ft.fillStyle = '#040101';
    ft.fillRect(-30, -30, w + 60, h + 60);
    var sway = Math.sin(G.t * 6.5) * w * 0.015;
    var x = w / 2 + sway;
    var drop = h * (0.46 + prog * 0.42);
    var topY = -h * 0.15;
    var hr = Math.min(w, h) * (0.16 + prog * 0.14);

    /* 脖子 */
    ft.beginPath();
    ft.moveTo(x - hr * 0.55, topY);
    ft.quadraticCurveTo(x - hr * 1.05, topY + drop * 0.6, x - hr * 0.62, topY + drop);
    ft.lineTo(x + hr * 0.62, topY + drop);
    ft.quadraticCurveTo(x + hr * 1.05, topY + drop * 0.6, x + hr * 0.55, topY);
    ft.closePath();
    var g = ft.createLinearGradient(x - hr, 0, x + hr, 0);
    g.addColorStop(0, '#140a08');
    g.addColorStop(0.32, '#7d6455');
    g.addColorStop(0.55, '#a08673');
    g.addColorStop(0.78, '#5d4438');
    g.addColorStop(1, '#100807');
    ft.fillStyle = g;
    ft.fill();

    /* 喉结与血管 */
    for (var v = 0; v < 7; v++) {
      ft.beginPath();
      ft.moveTo(x - hr * 0.5 + v * hr * 0.16, topY + drop * 0.12);
      ft.bezierCurveTo(x - hr * 0.3 + v * hr * 0.1, topY + drop * 0.4,
        x + hr * 0.1 - v * hr * 0.05, topY + drop * 0.7,
        x - hr * 0.2 + v * hr * 0.1, topY + drop * 0.98);
      ft.strokeStyle = 'rgba(60,10,10,0.28)';
      ft.lineWidth = 1.6;
      ft.stroke();
    }

    var hy = topY + drop + hr * 0.72;

    /* 头 */
    ft.beginPath();
    ft.moveTo(x, hy - hr * 1.1);
    ft.bezierCurveTo(x + hr * 1.02, hy - hr * 0.55, x + hr * 0.92, hy + hr * 0.25, x + hr * 0.5, hy + hr * 0.75);
    ft.bezierCurveTo(x + hr * 0.24, hy + hr * 1.05, x - hr * 0.24, hy + hr * 1.05, x - hr * 0.5, hy + hr * 0.75);
    ft.bezierCurveTo(x - hr * 0.92, hy + hr * 0.25, x - hr * 1.02, hy - hr * 0.55, x, hy - hr * 1.1);
    ft.closePath();
    var hg = ft.createRadialGradient(x - hr * 0.2, hy - hr * 0.5, hr * 0.1, x, hy, hr * 1.4);
    hg.addColorStop(0, '#c2ab95');
    hg.addColorStop(0.55, '#8d7461');
    hg.addColorStop(1, '#251510');
    ft.fillStyle = hg;
    ft.fill();

    /* 眼窝 */
    for (var e = 0; e < 2; e++) {
      var ex = x + (e === 0 ? -1 : 1) * hr * 0.4;
      var ey = hy - hr * 0.18;
      ft.beginPath();
      ft.ellipse(ex, ey, hr * 0.3, hr * 0.22, 0, 0, Math.PI * 2);
      ft.fillStyle = 'rgba(6,2,2,0.94)';
      ft.fill();
      ft.beginPath();
      ft.ellipse(ex, ey + hr * 0.02, hr * 0.12, hr * 0.1, 0, 0, Math.PI * 2);
      ft.fillStyle = 'rgba(200,190,170,0.85)';
      ft.fill();
      ft.beginPath();
      ft.arc(ex, ey + hr * 0.02, hr * 0.05, 0, Math.PI * 2);
      ft.fillStyle = '#000';
      ft.fill();
      /* 血泪 */
      ft.beginPath();
      ft.moveTo(ex, ey + hr * 0.16);
      ft.lineTo(ex + hr * 0.04, ey + hr * 0.62);
      ft.strokeStyle = 'rgba(96,4,6,0.8)';
      ft.lineWidth = hr * 0.05;
      ft.stroke();
    }

    /* 撕裂的嘴 */
    var mw2 = hr * 0.95;
    var my2 = hy + hr * 0.42;
    ft.beginPath();
    ft.moveTo(x - mw2 / 2, my2);
    for (var m = 1; m <= 8; m++) {
      ft.lineTo(x - mw2 / 2 + mw2 * (m / 8), my2 + (m % 2 ? -1 : 1) * hr * 0.05);
    }
    ft.lineTo(x + mw2 / 2, my2 + hr * 0.2);
    for (var m2 = 8; m2 >= 1; m2--) {
      ft.lineTo(x - mw2 / 2 + mw2 * (m2 / 8), my2 + hr * 0.2 + (m2 % 2 ? 1 : -1) * hr * 0.05);
    }
    ft.closePath();
    ft.fillStyle = 'rgba(10,1,2,0.96)';
    ft.fill();
    for (var t = 0; t < 9; t++) {
      var tx = x - mw2 * 0.44 + mw2 * 0.88 * (t / 8);
      ft.beginPath();
      ft.moveTo(tx, my2 + 2);
      ft.lineTo(tx + mw2 * 0.05, my2 + 2);
      ft.lineTo(tx + mw2 * 0.025, my2 + hr * (0.09 + (t % 3) * 0.02));
      ft.closePath();
      ft.fillStyle = 'rgba(206,192,166,0.92)';
      ft.fill();
    }
  }

  function drawScareByKind() {
    var prog = clamp(1 - (G.scarUntil - G.t * 1000) / G.scarDur, 0, 1);
    ft.save();
    if (G.scarKind === 'hands') drawScareHands(prog);
    else if (G.scarKind === 'mouth') drawScareMouth(prog);
    else if (G.scarKind === 'eye') drawScareEye(prog);
    else if (G.scarKind === 'neck') drawScareNeck(prog);
    else drawScareFace();
    ft.restore();
  }

  function renderFx() {
    ft.clearRect(0, 0, VW, VH);

    /* 恐惧红晕 */
    if (G.fear > 52) {
      var a = (G.fear - 52) / 48;
      ft.fillStyle = 'rgba(118,0,0,' + (a * 0.22 * (0.65 + 0.35 * Math.sin(G.t * 6.4))) + ')';
      ft.fillRect(0, 0, VW, VH);
    }

    /* 颗粒 */
    var tile = grainTiles[(Math.random() * grainTiles.length) | 0];
    if (tile) {
      ft.save();
      ft.globalAlpha = 0.09;
      ft.imageSmoothingEnabled = false;
      ft.drawImage(tile, Math.random() * -70, Math.random() * -70, VW + 140, VH + 140);
      ft.restore();
    }

    drawDrips();

    if (G.t * 1000 < G.scarUntil) drawScareByKind();
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    VW = Math.max(320, window.innerWidth);
    VH = Math.max(320, window.innerHeight);
    [cv, fxCv].forEach(function (c) {
      c.width = Math.round(VW * DPR);
      c.height = Math.round(VH * DPR);
      c.style.width = VW + 'px';
      c.style.height = VH + 'px';
    });
    shadeCv.width = Math.round(VW * DPR);
    shadeCv.height = Math.round(VH * DPR);
    ct.setTransform(DPR, 0, 0, DPR, 0, 0);
    ft.setTransform(DPR, 0, 0, DPR, 0, 0);
    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildGrain();
  }

  function buildGrain() {
    grainTiles = [];
    for (var k = 0; k < 4; k++) {
      var s = 128;
      var c = document.createElement('canvas');
      c.width = s; c.height = s;
      var g = c.getContext('2d');
      var img = g.createImageData(s, s);
      for (var i = 0; i < img.data.length; i += 4) {
        var v = Math.random() * 255;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v;
        img.data[i + 3] = Math.random() * 96;
      }
      g.putImageData(img, 0, 0);
      grainTiles.push(c);
    }
  }

  function pathTo(ax, ay, bx, by) {
    var sx = Math.floor(ax / CELL), sy = Math.floor(ay / CELL);
    var tx = Math.floor(bx / CELL), ty = Math.floor(by / CELL);
    if (!maze[sy] || maze[sy][sx] !== 0) return [];
    if (!maze[ty] || maze[ty][tx] !== 0) return [];

    var w = COLS, h = ROWS;
    var prev = new Array(w * h);
    for (var i = 0; i < prev.length; i++) prev[i] = -2;
    var q = [sy * w + sx];
    prev[sy * w + sx] = -1;
    var head = 0;
    var nbs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    var found = false;
    while (head < q.length) {
      var idx = q[head++];
      if (idx === ty * w + tx) { found = true; break; }
      var x = idx % w, y = (idx / w) | 0;
      for (var k = 0; k < 4; k++) {
        var nx = x + nbs[k][0], ny = y + nbs[k][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (maze[ny][nx] !== 0) continue;
        var ni = ny * w + nx;
        if (prev[ni] !== -2) continue;
        prev[ni] = idx;
        q.push(ni);
      }
    }
    if (!found) return [];
    var out = [];
    var cur = ty * w + tx;
    var guard = 0;
    while (cur !== -1 && guard++ < 800) {
      out.push({ x: cur % w, y: (cur / w) | 0 });
      cur = prev[cur];
    }
    out.reverse();
    out.shift();
    return out;
  }


  /* ============================================================
     关卡
     ============================================================ */

  var RELIC_LINES = {
    eye: '它眨了一下。<br>你没有。',
    tongue: '舌根还在动，它想说点什么。<br>你把它揣进口袋，它开始舔你的手。',
    finger: '七根。比一只手多出两根。<br>它们在掌心里自己蜷了起来。',
    heart: '还在跳。<br>频率和你一样——快了一拍。',
    teeth: '一共三十一颗。<br>你数的时候，自己嘴里少了一颗。',
    placenta: '它裹着一个很小的形状。<br>你不敢展开。<br>它在你怀里动了一下。'
  };

  function resizeAll() {
    resize();
    bcv.width = Math.round(VW * DPR);
    bcv.height = Math.round(VH * DPR);
    bcv.style.width = VW + 'px';
    bcv.style.height = VH + 'px';
    bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function generateLevel(idx) {
    LEVEL = LEVELS[idx];
    G.level = idx;
    CELL = 96;
    COLS = LEVEL.cols; ROWS = LEVEL.rows;
    ZOOM = LEVEL.zoom || 1.14;
    G.lightR = LEVEL.lightR || 680;

    maze = genMaze(COLS, ROWS);

    /* 出生点保底：至少两个出口，绝不卡死 */
    for (var fx = 0; fx < 8; fx++) {
      var op = 0;
      if (maze[2] && maze[2][1] === 0) op++;
      if (maze[1] && maze[1][2] === 0) op++;
      if (op >= 2) break;
      if (maze[2] && maze[2][1] !== 0) maze[2][1] = 0;
      else if (maze[1] && maze[1][2] !== 0) maze[1][2] = 0;
    }

    /* 挖出房间，让地图不像纯迷宫 */
    var roomN = 2 + (idx > 2 ? 1 : 0) + (idx > 5 ? 1 : 0);
    for (var ri = 0; ri < roomN; ri++) {
      var rw = 3 + ((Math.random() * 3) | 0);
      var rh = 3 + ((Math.random() * 2) | 0);
      var rx = 2 + ((Math.random() * Math.max(1, COLS - rw - 4)) | 0);
      var ry = 2 + ((Math.random() * Math.max(1, ROWS - rh - 4)) | 0);
      for (var yy = ry; yy < ry + rh; yy++) {
        for (var xx = rx; xx < rx + rw; xx++) {
          if (xx > 0 && yy > 0 && xx < COLS - 1 && yy < ROWS - 1) maze[yy][xx] = 0;
        }
      }
    }
    START.gx = 1; START.gy = 1;
    START.x = 1.5 * CELL; START.y = 1.5 * CELL;

    var dist = bfs(maze, 1, 1);
    var cells = [];
    for (var y = 1; y < ROWS - 1; y++) {
      for (var x = 1; x < COLS - 1; x++) {
        if (maze[y][x] === 0 && dist[y * COLS + x] > 0) {
          cells.push({ x: x, y: y, d: dist[y * COLS + x] });
        }
      }
    }
    cells.sort(function (a, b) { return b.d - a.d; });
    if (!cells.length) cells.push({ x: 1, y: 1, d: 1 });

    EXIT.gx = cells[0].x; EXIT.gy = cells[0].y;
    EXIT.x = (EXIT.gx + 0.5) * CELL; EXIT.y = (EXIT.gy + 0.5) * CELL;

    relics = [];
    var used = {};
    used[EXIT.gx + ',' + EXIT.gy] = 1;
    var want = LEVEL.relics || 0;
    for (var i = 0; i < cells.length && relics.length < want; i++) {
      var c = cells[i];
      if (used[c.x + ',' + c.y] || c.d < 5) continue;
      var far = true;
      for (var j = 0; j < relics.length; j++) {
        if (Math.abs(relics[j].gx - c.x) + Math.abs(relics[j].gy - c.y) < 5) { far = false; break; }
      }
      if (!far) continue;
      used[c.x + ',' + c.y] = 1;
      relics.push({
        type: TYPES[relics.length % 6], gx: c.x, gy: c.y,
        x: (c.x + 0.5) * CELL, y: (c.y + 0.5) * CELL, taken: false
      });
    }
    for (var i2 = 0; i2 < cells.length && relics.length < want; i2++) {
      var c2 = cells[cells.length - 1 - i2];
      if (used[c2.x + ',' + c2.y]) continue;
      used[c2.x + ',' + c2.y] = 1;
      relics.push({
        type: TYPES[relics.length % 6], gx: c2.x, gy: c2.y,
        x: (c2.x + 0.5) * CELL, y: (c2.y + 0.5) * CELL, taken: false
      });
    }

    /* 墙里的眼睛 */
    eyes = [];
    for (var i3 = 0; i3 < 900 && eyes.length < 30; i3++) {
      var gx2 = 1 + ((Math.random() * (COLS - 2)) | 0);
      var gy2 = 1 + ((Math.random() * (ROWS - 2)) | 0);
      if (maze[gy2][gx2] === 0) continue;
      var nbs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      var open = [];
      for (var k = 0; k < 4; k++) {
        var tx = gx2 + nbs[k][0], ty = gy2 + nbs[k][1];
        if (maze[ty] && maze[ty][tx] === 0) open.push(nbs[k]);
      }
      if (!open.length) continue;
      var od = open[(Math.random() * open.length) | 0];
      eyes.push({
        x: (gx2 + 0.5 + od[0] * 0.35) * CELL,
        y: (gy2 + 0.5 + od[1] * 0.35) * CELL,
        ph: Math.random() * 12, spd: 0.35 + Math.random() * 0.9
      });
    }

    /* 陷阱 */
    traps = [];
    if (LEVEL.traps) {
      var guard = 0;
      while (traps.length < LEVEL.traps && guard++ < 600) {
        var cx = 1 + ((Math.random() * (COLS - 2)) | 0);
        var cy = 1 + ((Math.random() * (ROWS - 2)) | 0);
        if (maze[cy][cx] !== 0) continue;
        if (Math.abs(cx - 1) + Math.abs(cy - 1) < 3) continue;
        var dupT = false;
        for (var ti = 0; ti < traps.length; ti++) {
          if (Math.abs(traps[ti].x - (cx + 0.5) * CELL) < 10 &&
              Math.abs(traps[ti].y - (cy + 0.5) * CELL) < 10) dupT = true;
        }
        if (dupT) continue;
        traps.push({
          x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, r: 30, cool: 0,
          ph: Math.random() * 6.28, spd: 0.85 + Math.random() * 0.5
        });
      }
    }

    /* 病历纸条 */
    notesList = [];
    var ntxt = LEVEL.notes || [];
    for (var ni = 0; ni < ntxt.length; ni++) {
      var nc = null;
      for (var nt = 0; nt < 90; nt++) {
        var nx = 1 + ((Math.random() * (COLS - 2)) | 0);
        var ny = 1 + ((Math.random() * (ROWS - 2)) | 0);
        if (maze[ny][nx] !== 0) continue;
        if (Math.abs(nx - 1) + Math.abs(ny - 1) < 4) continue;
        var dupn = false;
        for (var nd = 0; nd < notesList.length; nd++) {
          if (notesList[nd].gx === nx && notesList[nd].gy === ny) dupn = true;
        }
        if (dupn) continue;
        nc = { x: nx, y: ny };
        break;
      }
      if (!nc) continue;
      notesList.push({
        gx: nc.x, gy: nc.y,
        x: (nc.x + 0.5) * CELL, y: (nc.y + 0.5) * CELL,
        text: NOTES[ntxt[ni]] || '（字迹看不清了）', taken: false
      });
    }

    paT = 16 + Math.random() * 14;
    paIdx = 0;

    /* 阀门目标（第二层） */
    valves = [];
    if (LEVEL.valves) {
      var vg = 0;
      while (valves.length < LEVEL.valves && vg++ < 600) {
        var vx = 1 + ((Math.random() * (COLS - 2)) | 0);
        var vy = 1 + ((Math.random() * (ROWS - 2)) | 0);
        if (maze[vy][vx] !== 0) continue;
        if (Math.abs(vx - 1) + Math.abs(vy - 1) < 4) continue;
        var dupv = false;
        for (var vk = 0; vk < valves.length; vk++) {
          if (Math.abs(valves[vk].x - (vx + 0.5) * CELL) < 40 &&
              Math.abs(valves[vk].y - (vy + 0.5) * CELL) < 40) dupv = true;
        }
        if (dupv) continue;
        valves.push({ x: (vx + 0.5) * CELL, y: (vy + 0.5) * CELL, done: false, prog: 0 });
      }
    }
    G.valvesDone = 0;
    G.needValves = LEVEL.valves || 0;
    G.doorArmed = false;
    G.trapUsed = false;
    G.freeze = 0;
    G.doorAnim = 0;

    /* 环境道具：越往后越多 */
    props = [];
    var propKinds = ['wheelchair', 'bed', 'stand', 'hang', 'hands', 'crawl', 'crib', 'doll'];
    var propN = 5 + idx * 4;
    for (var pi = 0; pi < propN; pi++) {
      var qx = 1 + ((Math.random() * (COLS - 2)) | 0);
      var qy = 1 + ((Math.random() * (ROWS - 2)) | 0);
      if (maze[qy][qx] !== 0) continue;
      if (qx <= 2 && qy <= 2) continue;
      props.push({
        x: (qx + Math.random()) * CELL,
        y: (qy + Math.random()) * CELL,
        type: propKinds[(Math.random() * propKinds.length) | 0],
        rot: Math.random() * Math.PI * 2,
        sc: 0.8 + Math.random() * 0.5
      });
    }

    /* 地板上的血字 */
    marks = [];
    var markTexts = ['不要回头', '她在里面', '第七间', '别数了', '你出去过', '不是你的', '爸爸', '还差一个'];
    var markN = 2 + (idx > 2 ? 2 : 0) + (idx > 5 ? 1 : 0);
    for (var mi = 0; mi < markN; mi++) {
      var mx = 1 + ((Math.random() * (COLS - 2)) | 0);
      var my = 1 + ((Math.random() * (ROWS - 2)) | 0);
      if (maze[my][mx] !== 0) continue;
      if (mx <= 2 && my <= 2) continue;
      marks.push({
        x: (mx + 0.5) * CELL, y: (my + 0.5) * CELL,
        text: markTexts[(Math.random() * markTexts.length) | 0],
        rot: (Math.random() - 0.5) * 0.8,
        seen: false
      });
    }
    G.markSeen = {};

    /* 出生点保底陈设：一睁眼就能看见东西 */
    if (maze[1] && maze[1][2] === 0) {
      props.push({ x: START.x + CELL * 1.1, y: START.y + 8, type: pick(['wheelchair', 'stand', 'bed']), rot: rnd(-0.6, 0.6), sc: 1.05 });
    }
    if (maze[2] && maze[2][1] === 0) {
      props.push({ x: START.x + 8, y: START.y + CELL * 1.1, type: pick(['crib', 'crawl', 'hang']), rot: rnd(-0.4, 0.4), sc: 1 });
    }
    marks.push({ x: START.x + 46, y: START.y + 74, text: idx === 0 ? '不要回头' : '还差一个', rot: -0.18 });
    marks.push({ x: START.x - 54, y: START.y - 40, text: idx === 0 ? '第七间' : '她在里面', rot: 0.22 });

    worldImg = buildWorld();
    var wctx = worldImg.getContext('2d');
    for (var pj = 0; pj < props.length; pj++) drawProp(wctx, props[pj]);
    for (var mk = 0; mk < marks.length; mk++) drawMark(wctx, marks[mk]);
    G.obj = LEVEL.obj || 'collect';
    G.padsDone = 0;
    G.scanOn = false;
    G.scanT = 0;
    G.scanN = 0;
    G.scanCD = 6;
    G.scanPunish = 0;
    G.pushT = 0;
    G.objProg = 0;
    G.lightMax = LEVEL.lightR || 680;

    /* 踏板关（第三层） */
    pads = [];
    if (LEVEL.pads) {
      var pguard = 0;
      while (pads.length < LEVEL.pads && pguard++ < 600) {
        var ax = 1 + ((Math.random() * (COLS - 2)) | 0);
        var ay = 1 + ((Math.random() * (ROWS - 2)) | 0);
        if (maze[ay][ax] !== 0) continue;
        if (Math.abs(ax - 1) + Math.abs(ay - 1) < 4) continue;
        var dupP = false;
        for (var pk = 0; pk < pads.length; pk++) {
          if (Math.abs(pads[pk].x - (ax + 0.5) * CELL) < 60 &&
              Math.abs(pads[pk].y - (ay + 0.5) * CELL) < 60) dupP = true;
        }
        if (dupP) continue;
        pads.push({ x: (ax + 0.5) * CELL, y: (ay + 0.5) * CELL, prog: 0, on: false });
      }
    }

    G.relics = 0;
    G.need = relics.length;
    G.gaze = 0;
    G.popN = 0;
    var mstack = $('metaStack');
    if (mstack) mstack.innerHTML = '';
    var cvEl = $('game');
    if (cvEl) cvEl.style.filter = LEVEL.filter || (window.FILTERS && window.FILTERS[idx]) || 'none';
    if (!LEVEL.voice && window.VOICES) LEVEL.voice = window.VOICES[idx];
    document.body.classList.toggle('gaze', !!LEVEL.gaze);
    document.body.classList.toggle('bloody', !!LEVEL.blood);
    G.exitOpen = (G.obj === 'escape' || G.obj === 'final');
    G.fakeDone = false;
    G.fear = 16;
    G.drips.length = 0;
    G.ghost = null;
    G.evTimer = 9;
    G.metaT = 12;
    G.bloodT = 0;
    G.chasing = 0;
    player.slow = 0;
    player.x = START.x; player.y = START.y; player.ang = -Math.PI / 2;
    bctx.clearRect(0, 0, VW, VH);

    for (var e = 0; e < enemies.length; e++) {
      enemies[e].alive = false;
      enemies[e].speed = LEVEL.speed;
      enemies[e].mode = 'patrol';
      enemies[e].path = [];
      enemies[e].target = null;
      enemies[e].blinkT = 6 + Math.random() * 3;
    }
  }

  function activateEnemies(n) {
    var c = (n === undefined) ? LEVEL.count : n;
    for (var i = 0; i < enemies.length; i++) {
      var E = enemies[i];
      E.alive = i < c;
      if (E.alive) {
        placeEnemy(E);
        E.speed = ((LEVEL.speed || 170) + i * 8) * (1 + G.penalty * 0.07);
      }
    }
  }

  function placeEnemy(E) {
    var px = Math.floor(player.x / CELL), py = Math.floor(player.y / CELL);
    if (!maze[py] || maze[py][px] !== 0) return;
    var dist = bfs(maze, px, py);
    var best = null, bestD = -1;
    for (var y = 1; y < ROWS - 1; y++) {
      for (var x = 1; x < COLS - 1; x++) {
        if (maze[y][x] !== 0) continue;
        var d = dist[y * COLS + x];
        if (d > bestD) { bestD = d; best = { x: x, y: y }; }
      }
    }
    if (!best) best = { x: 1, y: 1 };
    if (LEVEL.gaze) {
      /* 凝视关：把它放在 4~7 格内，保证你很快能看见它 */
      var near = null, nd = 999;
      for (var r = 0; r < 400; r++) {
        var qx = 1 + ((Math.random() * (COLS - 2)) | 0);
        var qy = 1 + ((Math.random() * (ROWS - 2)) | 0);
        if (maze[qy][qx] !== 0) continue;
        var dd = dist[qy * COLS + qx];
        if (dd < 4 || dd > 7) continue;
        if (Math.abs(dd - 5.5) < nd) { nd = Math.abs(dd - 5.5); near = { x: qx, y: qy }; }
      }
      if (near) best = near;
    }
    E.x = (best.x + 0.5) * CELL;
    E.y = (best.y + 0.5) * CELL;
    E.path = [];
    E.mode = 'patrol';
    E.target = null;
  }

  function farCell() {
    var best = null, bestD = -1;
    for (var i = 0; i < 60; i++) {
      var x = 1 + ((Math.random() * (COLS - 2)) | 0);
      var y = 1 + ((Math.random() * (ROWS - 2)) | 0);
      if (maze[y][x] !== 0) continue;
      var d = Math.hypot((x + 0.5) * CELL - player.x, (y + 0.5) * CELL - player.y);
      if (d > bestD) { bestD = d; best = { x: x, y: y }; }
    }
    return best || { x: 1, y: 1 };
  }

  function relicCellFor(E) {
    var best = null, bestD = 1e9;
    for (var i = 0; i < relics.length; i++) {
      if (relics[i].taken) continue;
      var d = Math.hypot(relics[i].x - E.x, relics[i].y - E.y);
      if (d < bestD) { bestD = d; best = relics[i]; }
    }
    return best ? { x: best.gx, y: best.gy } : null;
  }

  /* ============================================================
     AI
     ============================================================ */

  function stepEnemy(E, dt) {
    if (!E.alive) return;
    if (E.stun > 0) { E.stun -= dt; E.moving = false; return; }

    var dx = player.x - E.x, dy = player.y - E.y;
    var dist = Math.hypot(dx, dy);
    var toP = Math.atan2(dy, dx);
    var ad = Math.abs(((toP - player.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    var lit = dist < 620 && ad < 0.4 && hasLOS(E.x, E.y, player.x, player.y);
    var heard = (dist < 760 && (G.noise > 0.5 || hasLOS(E.x, E.y, player.x, player.y))) || dist < 250;
    if (G.chasing > 0) heard = true;

    var frozen = false;
    if (LEVEL.gaze) {
      frozen = lit;
      lit = false;
      if (!frozen) heard = true;
    }
    if (G.obj === 'push' && lit) {
      E.target = { x: EXIT.x, y: EXIT.y };
      E.mode = 'patrol';
      if (!E.path || !E.path.length) E.path = pathTo(E.x, E.y, EXIT.x, EXIT.y);
      heard = false;
    }
    if (LEVEL.blind) {
      lit = false;
      heard = (G.noise > 0.2) || dist < 120 || G.chasing > 0;
    }

    if (lit || heard) {
      if (E.mode !== 'hunt' && G.t - E.spotCool > 4) {
        E.spotCool = G.t;
        A.growl(clamp(dx / 500, -1, 1));
        flashSub(pick(['它看见你了。', '它转过身来了。', '它开始跑。']), 1400);
        if (Math.random() < 0.35) {
          setTimeout(function () { flashSub(pick(TALK), 1900); }, 1300);
        }
        G.fear = Math.min(100, G.fear + 11);
        G.shake = 9;
      }
      E.mode = 'hunt';
      E.lastSeen = G.t;
      E.target = { x: player.x, y: player.y };
    } else if (E.mode === 'hunt' && G.t - E.lastSeen > 3.4) {
      E.mode = 'patrol';
      E.target = null;
    }

    /* 闪移 */
    if (LEVEL.blink) {
      E.blinkT -= dt;
      if (E.blinkT <= 0) {
        E.blinkT = 6 + Math.random() * 4;
        if (dist > 380) blinkNear(E);
      }
    }

    E.think -= dt;
    if (E.think <= 0) {
      E.think = 0.3;
      if (E.mode === 'patrol' && !E.target) {
        var dest = null;
        var lure = relicCellFor(E);
        if (lure && Math.random() < 0.68) dest = lure;
        else dest = farCell();
        E.target = { x: (dest.x + 0.5) * CELL, y: (dest.y + 0.5) * CELL };
      }
      if (E.target) E.path = pathTo(E.x, E.y, E.target.x, E.target.y);
    }

    if (E.path && E.path.length) {
      var node = E.path[0];
      var tx = (node.x + 0.5) * CELL, ty = (node.y + 0.5) * CELL;
      var ang = Math.atan2(ty - E.y, tx - E.x);
      var sp = frozen ? 0 : E.speed * (E.mode === 'hunt' ? 1 : 0.55);
      var nx = E.x + Math.cos(ang) * sp * dt;
      var ny = E.y + Math.sin(ang) * sp * dt;
      if (!circleHits(nx, E.y, E.r * 0.55)) E.x = nx;
      if (!circleHits(E.x, ny, E.r * 0.55)) E.y = ny;
      E.moving = true;
      if (Math.hypot(tx - E.x, ty - E.y) < 14) E.path.shift();
    } else {
      E.moving = false;
    }
  }

  function blinkNear(E) {
    for (var i = 0; i < 24; i++) {
      var a = Math.random() * Math.PI * 2;
      var d = 260 + Math.random() * 160;
      var gx = Math.floor((player.x + Math.cos(a) * d) / CELL);
      var gy = Math.floor((player.y + Math.sin(a) * d) / CELL);
      if (gx < 1 || gy < 1 || gx >= COLS - 1 || gy >= ROWS - 1) continue;
      if (maze[gy][gx] !== 0) continue;
      E.x = (gx + 0.5) * CELL;
      E.y = (gy + 0.5) * CELL;
      E.path = [];
      A.growl(Math.random() * 1.4 - 0.7);
      A.sting();
      G.shake = 14;
      G.fear = Math.min(100, G.fear + 8);
      return;
    }
  }

  /* ============================================================
     更新
     ============================================================ */

  function updateWorld(dt) {
    if (G.phase === 'play') {
      updatePlayer(dt);
      for (var i = 0; i < enemies.length; i++) stepEnemy(enemies[i], dt);
      checkCatch();
      updateFear(dt);
      updateGhost(dt);
      checkPickups();
      checkExit();
      updateTraps(dt);
      updateValves(dt);
      updatePads(dt);
      updateScan(dt);
      updatePush(dt);
      updateGaze(dt);
      G.popN = $('metaStack').children.length;
      updateNotes();
      updatePA(dt);
      if (LEVEL.shrinking) G.lightR = Math.max(255, G.lightR - dt * 9);
      updateBlood(dt);
      updateAudio(dt);
      updateEvents(dt);
      updateMeta(dt);
      if (G.chasing > 0) G.chasing -= dt;
    } else if (G.phase === 'dying') {
      A.setTension(0.95);
    }
  }

  function updatePlayer(dt) {
    if (G.freeze > 0) { G.freeze -= dt; return; }
    var ax = 0, ay = 0;
    if (keys.KeyW || keys.ArrowUp) ay -= 1;
    if (keys.KeyS || keys.ArrowDown) ay += 1;
    if (keys.KeyA || keys.ArrowLeft) ax -= 1;
    if (keys.KeyD || keys.ArrowRight) ax += 1;
    if (touch.active) { ax += touch.dx; ay += touch.dy; }

    if (player.slow > 0) { player.slow -= dt; }

    var len = Math.hypot(ax, ay);
    var running = !!(keys.ShiftLeft || keys.ShiftRight);

    if (len > 0.05) {
      ax /= len; ay /= len;
      var sp = (running ? 300 : player.speed) * (player.slow > 0 ? 0.45 : 1);
      var nx = player.x + ax * sp * dt;
      var ny = player.y + ay * sp * dt;
      if (!circleHits(nx, player.y, player.r)) player.x = nx;
      if (!circleHits(player.x, ny, player.r)) player.y = ny;

      G.stepAcc += sp * dt;
      var stride = running ? 42 : 54;
      if (G.stepAcc > stride) {
        G.stepAcc = 0;
        A.step(running);
        if (LEVEL.echoSteps && !running) {
          setTimeout(function () { A.step(false); }, 300);
        }
      }
      G.moving = true;
      G.noise = running ? 1 : 0.3;
    } else {
      G.moving = false;
      G.noise = 0;
    }

    var target = player.ang;
    if (touch.active && (touch.dx || touch.dy)) {
      target = Math.atan2(touch.dy, touch.dx);
    } else if (mouse.active) {
      target = Math.atan2(mouse.y - (VH / 2 + G.shakeY), mouse.x - (VW / 2 + G.shakeX));
    } else if (len > 0.05) {
      target = Math.atan2(ay, ax);
    }
    player.ang = angLerp(player.ang, target, Math.min(1, dt * 18));

    var flickRate = LEVEL.dark ? 0.55 : 0.12;
    if (Math.random() < dt * flickRate) G.flick = Math.min(1, G.flick + Math.random() * 0.7);
  }

  function checkCatch() {
    if (G.phase !== 'play') return;
    for (var i = 0; i < enemies.length; i++) {
      var E = enemies[i];
      if (!E.alive) continue;
      if (Math.hypot(E.x - player.x, E.y - player.y) < 46) { die(); return; }
    }
  }

  function updateFear(dt) {
    var near = 0;
    for (var i = 0; i < enemies.length; i++) {
      var E = enemies[i];
      if (!E.alive) continue;
      var d = Math.hypot(E.x - player.x, E.y - player.y);
      near = Math.max(near, Math.max(0, 1 - d / 640));
    }
    if (near > 0.02) G.fear += near * 19 * dt;
    G.fear -= 5.2 * dt;
    G.fear = clamp(G.fear, 0, 100);
    if (G.fear >= 99.4) { G.fear = 44; hallucinate(true); }
  }

  function updateAudio(dt) {
    var dmin = 2400;
    for (var i = 0; i < enemies.length; i++) {
      if (!enemies[i].alive) continue;
      dmin = Math.min(dmin, Math.hypot(enemies[i].x - player.x, enemies[i].y - player.y));
    }
    var near = clamp(1 - dmin / 900, 0, 1);
    var tension = clamp(near * 0.85 + G.fear / 160 + (G.chasing > 0 ? 0.4 : 0), 0, 1);
    A.setTension(tension);
    var bpm = 44 + G.fear * 0.85 + near * 46;
    var interval = 60 / clamp(bpm, 32, 168);
    if (G.t - G.heartAt > interval) {
      G.heartAt = G.t;
      A.heart(0.35 + near * 0.85);
    }
  }

  function updateEvents(dt) {
    G.evTimer -= dt;
    if (G.evTimer <= 0) {
      G.evTimer = 8 + Math.random() * 12;
      randomEvent();
    }
  }

  function randomEvent() {
    var roll = Math.random();
    if (roll < 0.2) {
      A.whisper(Math.random() * 1.6 - 0.8);
      flashSub(pick(['别回头。', '有人在数你的步子。', '你的影子比你慢了一拍。', '有人在你耳边练习呼吸。']), 2400);
      G.fear = Math.min(100, G.fear + 7);
    } else if (roll < 0.34) {
      G.eyesFlash = 2.4;
      A.squelch();
      flashSub('墙缝里全是眼睛。它们都在等你眨眼。', 2400);
      G.fear = Math.min(100, G.fear + 10);
    } else if (roll < 0.5) {
      spawnGhost();
    } else if (roll < 0.62) {
      A.whisper(0);
      spawnDrips(3 + ((Math.random() * 4) | 0));
      G.fear = Math.min(100, G.fear + 5);
    } else if (roll < 0.72) {
      document.body.classList.add('tilt');
      setTimeout(function () { document.body.classList.remove('tilt'); }, 1600);
      A.growl(Math.random() * 1.2 - 0.6);
      G.shake = 6;
    } else if (roll < 0.88) {
      triggerScare(320);
      A.sting();
    } else {
      flashSub(pick(['你听见产房里有人在笑。', '有人在墙的另一边挠。',
        '有个孩子一直在数：一、二、三、四……', '你踩到的东西，刚才还在动。']), 2500);
      A.squelch();
    }
  }

  function updateMeta(dt) {
    if (!LEVEL.meta) return;
    G.metaT -= dt;
    if (G.metaT <= 0) {
      G.metaT = 15 + Math.random() * 10;
      showMeta();
    }
  }

  function showMeta() {
    var stack = $('metaStack');
    if (!stack) return;
    var line = META_LINES[(Math.random() * META_LINES.length) | 0].replace('__VISITS__', SAVE.visits);
    if (stack.children.length >= 4) {
      /* 堆满：直接把屏幕变成弹窗 */
      triggerScare(700, 'eye');
      A.scream();
      stack.innerHTML = '';
      flashSub('系统：你的视野已被占用。', 2200);
      return;
    }
    var el = document.createElement('div');
    el.className = 'metaItem';
    el.innerHTML = '<div class="mm-head">系 统 提 示</div><div class="mm-body">' + line +
      '</div><div class="mm-foot"><button class="mm-btn">知 道 了</button></div>';
    stack.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('on'); });
    A.click();
    el.querySelector('.mm-btn').onclick = function () {
      el.classList.remove('on');
      A.click();
      setTimeout(function () { el.remove(); }, 280);
    };
  }

  /* ---------- 幽灵 ---------- */
  function spawnGhost() {
    for (var tries = 0; tries < 40; tries++) {
      var a = Math.random() * Math.PI * 2;
      var d = 250 + Math.random() * 260;
      var gx = player.x + Math.cos(a) * d;
      var gy = player.y + Math.sin(a) * d;
      var cx = Math.floor(gx / CELL), cy = Math.floor(gy / CELL);
      if (cx < 1 || cy < 1 || cx >= COLS - 1 || cy >= ROWS - 1) continue;
      if (maze[cy][cx] !== 0) continue;
      if (!hasLOS(player.x, player.y, gx, gy)) continue;
      G.ghost = { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, until: 2.8 };
      A.whisper(clamp((gx - player.x) / 420, -1, 1));
      return;
    }
  }

  function updateGhost(dt) {
    if (!G.ghost) return;
    G.ghost.until -= dt;
    var ga = Math.atan2(G.ghost.y - player.y, G.ghost.x - player.x);
    var diff = Math.abs(((ga - player.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    var d = Math.hypot(G.ghost.x - player.x, G.ghost.y - player.y);
    if (G.ghost.until <= 0 || (diff < 0.3 && d < 660)) {
      G.ghost = null;
      G.fear = Math.min(100, G.fear + 9);
    }
  }

  function spawnDrips(n) {
    for (var i = 0; i < n; i++) {
      G.drips.push({
        x: Math.random() * VW,
        y: Math.random() * 120,
        vy: 20 + Math.random() * 40,
        w: 1.5 + Math.random() * 4
      });
    }
  }

  /* ---------- 血迹遮挡 ---------- */
  function addBlood() {
    var x = Math.random() * VW;
    var y = Math.random() * VH;
    var r = 40 + Math.random() * 130;
    var g = bctx.createRadialGradient(x, y, 0, x, y, r);
    var a = 0.18 + Math.random() * 0.3;
    g.addColorStop(0, 'rgba(104,4,6,' + a + ')');
    g.addColorStop(0.6, 'rgba(74,2,4,' + (a * 0.55) + ')');
    g.addColorStop(1, 'rgba(40,0,0,0)');
    bctx.fillStyle = g;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
    /* 下垂的痕迹 */
    if (Math.random() < 0.4) {
      bctx.strokeStyle = 'rgba(90,3,5,' + (a * 0.6) + ')';
      bctx.lineWidth = 2 + Math.random() * 5;
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.lineTo(x + (Math.random() - 0.5) * 20, y + 30 + Math.random() * 90);
      bctx.stroke();
    }
  }

  function updateBlood(dt) {
    if (!LEVEL.blood) return;
    G.bloodT += dt * (0.35 + G.fear / 90);
    if (G.bloodT > 1) {
      G.bloodT = 0;
      addBlood();
    }
    bctx.save();
    bctx.globalCompositeOperation = 'destination-out';
    bctx.fillStyle = 'rgba(0,0,0,0.012)';
    bctx.fillRect(0, 0, VW, VH);
    bctx.restore();
  }

  function wipeBlood(x, y) {
    if (!LEVEL.blood) return;
    var r = 92;
    var g = bctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.9)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    bctx.save();
    bctx.globalCompositeOperation = 'destination-out';
    bctx.fillStyle = g;
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
    bctx.restore();
  }

  function updateGaze(dt) {
    if (!LEVEL.gaze) return;
    var seen = false;
    for (var i = 0; i < enemies.length; i++) {
      var E = enemies[i];
      if (!E.alive) continue;
      var d = Math.hypot(E.x - player.x, E.y - player.y);
      var a = Math.atan2(E.y - player.y, E.x - player.x);
      var diff = Math.abs(((a - player.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (d < 620 && diff < 0.4 && hasLOS(E.x, E.y, player.x, player.y)) seen = true;
    }
    G.gaze = clamp(G.gaze + (seen ? dt * 0.4 : -dt * 0.5), 0, 1);
    if (seen && G.t - G.gazeMsg > 10) {
      G.gazeMsg = G.t;
      flashSub('别眨眼。', 1500);
    }
    if (G.gaze >= 1) { G.gaze = 0; blinkAttack(); }
  }

  function blinkAttack() {
    var el = $('blink');
    if (el) {
      el.classList.add('show');
      setTimeout(function () { el.classList.remove('show'); }, 520);
    }
    A.sting();
    A.scream();
    triggerScare(650, 'face');
    G.shake = 28;
    for (var i = 0; i < enemies.length; i++) {
      var E = enemies[i];
      if (!E.alive) continue;
      for (var t = 0; t < 12; t++) {
        var a = Math.random() * Math.PI * 2;
        var gx = Math.floor((player.x + Math.cos(a) * 170) / CELL);
        var gy = Math.floor((player.y + Math.sin(a) * 170) / CELL);
        if (!maze[gy] || maze[gy][gx] !== 0) continue;
        E.x = (gx + 0.5) * CELL;
        E.y = (gy + 0.5) * CELL;
        E.path = [];
        E.mode = 'hunt';
        E.lastSeen = G.t;
        break;
      }
    }
    flashSub('你眨了一下眼。<br>它就到面前了。', 2400);
  }

  /* ---------- 陷阱 ---------- */
  function trapDanger(tr) {
    return Math.sin(G.t * (tr.spd || 1) + tr.ph) > 0.35;
  }

  function updateTraps(dt) {
    if (!traps.length) return;
    for (var i = 0; i < traps.length; i++) {
      var tr = traps[i];
      var danger = trapDanger(tr);
      var d = Math.hypot(tr.x - player.x, tr.y - player.y);
      if (d < 250 && danger && Math.random() < dt * 0.9) A.squelch();
      if (tr.cool > 0) { tr.cool -= dt; continue; }
      if (danger && d < tr.r * 0.95 && G.moving) {
        tr.cool = 5 + Math.random() * 3;
        triggerScare(950, 'hands');
        A.scream();
        G.fear = Math.min(92, G.fear + 24);
        G.shake = 30;
        player.slow = 2.2;
        spawnDrips(6);
        flashSub(pick(['地板把你含住了。', '有人从下面抓住了你的脚踝。', '你踩进了它的嘴里。']), 2400);
      }
    }
  }

  /* ---------- 拾取 / 出口 ---------- */
  function checkPickups() {
    for (var i = 0; i < relics.length; i++) {
      var r = relics[i];
      if (r.taken) continue;
      if (Math.hypot(r.x - player.x, r.y - player.y) < 48) {
        r.taken = true;
        G.relics++;
        A.pickup();
        G.fear = Math.min(100, G.fear + 11);
        G.shake = 9;
        flashSub(RELIC_LINES[r.type] || '你把它收进袋子。', 3800);
        updateHud();
        if (G.need > 0 && G.relics >= G.need) onAllRelics();
        else if (LEVEL.spawnAfter && G.relics === LEVEL.spawnAfter) {
          activateEnemies(LEVEL.count);
          flashSub('有什么东西，把走廊的一盏灯关掉了。', 2800);
          A.growl(0.2);
          G.shake = 8;
        }
      }
    }
  }

  function onAllRelics() {
    if (LEVEL.final) return;
    if (LEVEL.doorTrap && !G.trapUsed) {
      G.exitOpen = true;
      G.doorArmed = true;
      A.door();
      flashSub('门开了。<br>走过去。', 3600);
      return;
    }
    G.exitOpen = true;
    A.door();
    flashSub('门开了。<br>它在门外等你。', 3800);
  }

  function doorTrap() {
    G.trapUsed = true;
    G.freeze = 1.2;
    G.doorAnim = 1.8;
    A.door();
    A.growl(0);
    showFakeWin();
    var ox = EXIT.x, oy = EXIT.y;
    setTimeout(function () {
      for (var i = 0; i < enemies.length; i++) {
        var E = enemies[i];
        if (!E.alive) continue;
        E.x = ox + (i === 0 ? -28 : 32);
        E.y = oy + 44;
        E.mode = 'hunt';
        E.lastSeen = G.t;
        E.speed *= 1.5;
        E.path = [];
      }
      var c = farCell();
      EXIT.gx = c.x; EXIT.gy = c.y;
      EXIT.x = (c.x + 0.5) * CELL;
      EXIT.y = (c.y + 0.5) * CELL;
      G.exitOpen = true;
      G.chasing = 30;
      flashSub('门去了别的地方。<br>它从门里出来了。', 4000);
    }, 3400);
  }

  function showFakeWin() {
    var el = $('fakeWin');
    if (!el) return;
    el.innerHTML =
      '<div class="fw-card">' +
      '<div class="fw-tag">第 ' + (G.level + 1) + ' 层 · 通关</div>' +
      '<div class="fw-name">产房出口</div>' +
      '<div class="fw-row"><span>祭品</span><b>' + G.relics + ' / ' + G.need + '</b></div>' +
      '<div class="fw-row"><span>用时</span><b>' + Math.floor(G.t / 60) + ' 分 ' + (Math.floor(G.t) % 60) + ' 秒</b></div>' +
      '<div class="fw-row"><span>死亡</span><b>' + SAVE.deaths + '</b></div>' +
      '<div class="fw-load">正在保存并返回走廊……</div>' +
      '</div>';
    el.classList.add('show');
    A.door();
    setTimeout(function () {
      el.classList.add('glitch');
      A.scream();
      A.sting();
      triggerScare(1200, 'mouth');
      var t1 = el.querySelector('.fw-tag');
      var t2 = el.querySelector('.fw-name');
      var t3 = el.querySelector('.fw-load');
      if (t1) t1.textContent = '通关失败';
      if (t2) t2.textContent = '它就在门后面';
      if (t3) t3.textContent = '门不是出口。门是它的嘴。';
    }, 1900);
    setTimeout(function () {
      el.classList.remove('show');
      el.classList.remove('glitch');
    }, 3900);
  }

  function fakeWin() {
    G.fakeDone = true;
    G.exitOpen = false;
    A.scream();
    A.sting();
    triggerScare(1300);
    G.shake = 46;
    flashScreen(0.75);
    flashSub('门开了。<br>你走过去。', 1800);

    setTimeout(function () {
      A.scream();
      triggerScare(900);
      flashSub('它说：<span class="red">你过关了。</span>', 2600);
      var c = farCell();
      EXIT.gx = c.x; EXIT.gy = c.y;
      EXIT.x = (c.x + 0.5) * CELL;
      EXIT.y = (c.y + 0.5) * CELL;
      G.chasing = 26;
      for (var i = 0; i < enemies.length; i++) {
        if (!enemies[i].alive) continue;
        enemies[i].mode = 'hunt';
        enemies[i].lastSeen = G.t;
        enemies[i].speed *= 1.5;
      }
      setTimeout(function () {
        G.exitOpen = true;
        flashSub('门去了别的地方。<br>它正在过来。', 3800);
        A.door();
      }, 2800);
    }, 1600);
  }

  function checkExit() {
    if (LEVEL.final) {
      if (Math.hypot(EXIT.x - player.x, EXIT.y - player.y) < 68) finalScene();
      return;
    }
    if (G.phase !== 'play') return;
    var dE = Math.hypot(EXIT.x - player.x, EXIT.y - player.y);
    if (G.doorArmed && dE < 200) { G.doorArmed = false; doorTrap(); return; }
    if (!G.exitOpen) {
      if (Math.hypot(EXIT.x - player.x, EXIT.y - player.y) < 70 && G.t - (G.hintAt || 0) > 8) {
        G.hintAt = G.t;
        flashSub(G.need > 0 ? '门还锁着。还差 ' + (G.need - G.relics) + ' 件。' : '门打不开。', 2200);
      }
      return;
    }
    if (dE < 62) clearLevel();
  }

  /* ---------- 死亡 ---------- */
  function die() {
    if (G.phase !== 'play') return;
    G.phase = 'dying';
    G.deaths++;
    SAVE.deaths++;
    saveNow();
    var pool = [];
    for (var pi = 0; pi < relics.length; pi++) { if (relics[pi].taken) pool.push(relics[pi]); }
    G.lostNote = '';
    if (pool.length) {
      var lost = pool[(Math.random() * pool.length) | 0];
      lost.taken = false;
      G.relics = Math.max(0, G.relics - 1);
      G.lostNote = '它从你袋子里拿走了一件。';
    }
    G.penalty += 1;
    A.scream();
    A.sting();
    triggerScare(1600);
    G.shake = 46;
    G.fear = 100;
    spawnDrips(9);
    hideSub();
    setTimeout(respawn, 2200);
  }

  function respawn() {
    if (G.phase === 'title' || G.phase === 'end') return;
    player.x = START.x;
    player.y = START.y;
    player.ang = -Math.PI / 2;
    player.slow = 0;
    G.fear = 42;
    G.phase = 'play';
    activateEnemies(LEVEL.count);
    var line = G.lostNote;
    if (G.deaths === 1) line = '你的名字被划掉了。' + (G.lostNote ? '<br>' + G.lostNote : '');
    else if (G.deaths === 2) line = '它把你的脸缝在了自己身上。它现在有两个。' + (G.lostNote ? '<br>' + G.lostNote : '');
    else if (G.deaths === 3) line = '它学会了你走路的样子。' + (G.lostNote ? '<br>' + G.lostNote : '');
    else line = '它已经记住你 ' + SAVE.deaths + ' 次了。' + (G.lostNote ? '<br>' + G.lostNote : '');
    flashSub(line, 3000);
    $('deathNote').textContent = '死亡 ' + SAVE.deaths + (G.penalty > 0 ? (' · 它快了 ' + (G.penalty * 7) + '%') : '');
    updateHud();
  }

  function triggerScare(ms, kind) {
    G.scarUntil = G.t * 1000 + ms;
    G.scarDur = ms;
    G.scarKind = kind || pick(['face', 'eye', 'mouth', 'neck', 'hands']);
    G.scarSeed = (Math.random() * 1e9) | 0;
    G.shake = Math.max(G.shake, ms > 600 ? 30 : 12);
    flashScreen(ms > 600 ? 0.5 : 0.22);
    document.body.classList.add('shake');
    setTimeout(function () { document.body.classList.remove('shake'); }, 470);
  }

  function hallucinate(big) {
    triggerScare(big ? 1000 : 420);
    A.sting();
    if (big) A.scream();
    G.shake = big ? 34 : 14;
    if (big) {
      for (var i = 0; i < enemies.length; i++) {
        if (!enemies[i].alive) continue;
        enemies[i].stun = 2.2;
        enemies[i].path = [];
        enemies[i].mode = 'patrol';
        enemies[i].target = null;
      }
    }
    flashSub(pick(['你的手不是你的手。', '它在你背后数数。', '有人在学你呼吸。',
      '它把你的名字缝进了嘴里。', '你刚才，是不是已经死过一次了？']), 2600);
  }

  /* ============================================================
     渲染
     ============================================================ */

  function drawEnemy(c, E) {
    var saved = enemy;
    enemy = E;
    drawEnemyImpl(c);
    enemy = saved;
  }

  function drawNotes(c) {
    for (var i = 0; i < notesList.length; i++) {
      var n = notesList[i];
      if (n.taken) continue;
      var pulse = 0.55 + 0.45 * Math.sin(G.t * 1.7 + i);
      c.save();
      c.translate(n.x, n.y);
      c.globalAlpha = 0.72 + pulse * 0.22;
      c.fillStyle = 'rgba(206,198,180,0.92)';
      c.fillRect(-11, -14, 22, 26);
      c.fillStyle = 'rgba(90,80,70,0.5)';
      for (var k = 0; k < 5; k++) c.fillRect(-7, -8 + k * 4.4, 14 - (k % 3) * 3, 1.4);
      c.restore();
    }
  }

  function updateNotes() {
    for (var i = 0; i < notesList.length; i++) {
      var n = notesList[i];
      if (n.taken) continue;
      if (Math.hypot(n.x - player.x, n.y - player.y) < 44) {
        n.taken = true;
        A.squelch();
        flashSub(n.text, 6200);
        G.fear = Math.min(100, G.fear + 4);
      }
    }
  }

  function updatePA(dt) {
    if (!LEVEL.pa || !LEVEL.pa.length) return;
    paT -= dt;
    if (paT > 0) return;
    paT = 24 + Math.random() * 18;
    var line = LEVEL.pa[paIdx++ % LEVEL.pa.length];
    A.pa();
    setTimeout(function () { flashSub('广播：' + line, 4200); }, 1000);
  }

  function drawValves(c) {
    for (var i = 0; i < valves.length; i++) {
      var v = valves[i];
      var pulse = 0.5 + 0.5 * Math.sin(G.t * 2 + i);
      c.save();
      c.translate(v.x, v.y);
      var g = c.createRadialGradient(0, 0, 2, 0, 0, 54);
      g.addColorStop(0, v.done ? 'rgba(40,18,18,0.3)' : 'rgba(126,8,10,' + (0.34 + pulse * 0.26) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 54, 0, Math.PI * 2); c.fill();
      c.beginPath();
      c.arc(0, 0, 17, 0, Math.PI * 2);
      c.fillStyle = v.done ? '#241a1a' : '#4a2a26';
      c.fill();
      c.strokeStyle = v.done ? 'rgba(110,110,110,0.5)' : 'rgba(214,84,62,0.95)';
      c.lineWidth = 3;
      c.stroke();
      c.save();
      c.rotate(v.done ? 0.4 : G.t * 0.7);
      c.strokeStyle = v.done ? 'rgba(90,90,90,0.6)' : 'rgba(236,126,96,0.95)';
      c.lineWidth = 4;
      c.beginPath(); c.moveTo(-14, 0); c.lineTo(14, 0); c.stroke();
      c.beginPath(); c.moveTo(0, -14); c.lineTo(0, 14); c.stroke();
      c.restore();
      if (v.prog > 0) {
        c.beginPath();
        c.arc(0, 0, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, v.prog / 1.6));
        c.strokeStyle = 'rgba(255,186,130,0.95)';
        c.lineWidth = 4;
        c.stroke();
      }
      c.restore();
    }
  }

  function floorSafe() {
    return Math.sin(G.t * 1.1) <= 0.3;
  }

  function drawPads(c) {
    var safe = floorSafe();
    for (var i = 0; i < pads.length; i++) {
      var pd = pads[i];
      c.save();
      c.translate(pd.x, pd.y);
      var g = c.createRadialGradient(0, 0, 2, 0, 0, 44);
      g.addColorStop(0, pd.on ? 'rgba(90,220,150,0.28)' : (safe ? 'rgba(90,200,150,0.16)' : 'rgba(220,40,30,0.28)'));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 44, 0, Math.PI * 2); c.fill();
      c.fillStyle = pd.on ? '#1d3a2c' : '#2c2422';
      c.beginPath(); c.arc(0, 0, 19, 0, Math.PI * 2); c.fill();
      c.strokeStyle = pd.on ? 'rgba(120,255,190,0.9)' : (safe ? 'rgba(120,220,170,0.55)' : 'rgba(240,70,50,0.9)');
      c.lineWidth = 3;
      c.stroke();
      c.fillStyle = 'rgba(0,0,0,0.4)';
      c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
      if (pd.prog > 0) {
        c.beginPath();
        c.arc(0, 0, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, pd.prog));
        c.strokeStyle = 'rgba(140,255,200,0.95)';
        c.lineWidth = 4;
        c.stroke();
      }
      c.restore();
    }
  }

  function updatePads(dt) {
    if (!pads.length) return;
    var safe = floorSafe();
    var any = false;
    for (var i = 0; i < pads.length; i++) {
      var pd = pads[i];
      if (pd.on) continue;
      var d = Math.hypot(pd.x - player.x, pd.y - player.y);
      if (d < 46) {
        any = true;
        if (safe) {
          pd.prog += dt;
          if (Math.random() < dt * 4) A.step(false);
          if (pd.prog >= 1.1) {
            pd.on = true;
            pd.prog = 0;
            G.padsDone++;
            A.door();
            flashSub('踏板亮了。<br>' + G.padsDone + ' / ' + pads.length, 2200);
            updateHud();
            if (G.padsDone >= pads.length) onObjectiveDone();
          }
        } else {
          pd.prog = 0;
        }
      } else {
        pd.prog = Math.max(0, pd.prog - dt * 0.7);
      }
    }
    if (any && !safe && G.t - (G.padMsg || -9) > 4) {
      G.padMsg = G.t;
      flashSub('地板正在呼气。等它安静下来。', 1800);
    }
  }

  function updateScan(dt) {
    if (G.obj !== 'stealth') return;
    if (!G.scanOn) {
      G.scanCD -= dt;
      if (G.scanCD <= 0) {
        G.scanOn = true;
        G.scanT = 4.5;
        A.pa();
        flashSub('扫描开始。<span class="red">站着别动。</span>', 2400);
      }
      return;
    }
    G.scanT -= dt;
    G.scanPunish -= dt;
    if (G.moving && G.scanPunish <= 0) {
      G.scanPunish = 1.6;
      G.scanT = 4.5;
      A.scream();
      triggerScare(520, 'eye');
      G.fear = Math.min(100, G.fear + 16);
      for (var i = 0; i < enemies.length; i++) {
        var E = enemies[i];
        if (!E.alive) continue;
        E.mode = 'hunt';
        E.lastSeen = G.t;
      }
      flashSub('它听见了。<br>扫描重新开始。', 2300);
    }
    if (G.scanT <= 0) {
      G.scanOn = false;
      G.scanCD = 6.5;
      G.scanN++;
      A.door();
      updateHud();
      if (G.scanN >= (LEVEL.scans || 3)) onObjectiveDone();
      else flashSub('第 ' + G.scanN + ' 次扫描结束。', 2000);
    }
  }

  function updatePush(dt) {
    if (G.obj !== 'push') return;
    var E = enemies[0];
    if (!E || !E.alive) return;
    var nearDoor = Math.hypot(E.x - EXIT.x, E.y - EXIT.y) < 90;
    var lit = isLitNow(E);
    if (nearDoor && lit) {
      G.pushT += dt;
      if (Math.random() < dt * 5) A.squelch();
      if (G.pushT >= (LEVEL.pushNeed || 2.6)) onObjectiveDone();
    } else {
      G.pushT = Math.max(0, G.pushT - dt * 0.8);
    }
  }

  function isLitNow(E) {
    var d = Math.hypot(E.x - player.x, E.y - player.y);
    var a = Math.atan2(E.y - player.y, E.x - player.x);
    var diff = Math.abs(((a - player.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return d < 620 && diff < 0.44 && hasLOS(E.x, E.y, player.x, player.y);
  }

  function updateValves(dt) {
    if (!valves.length) return;
    var near = null, nd = 1e9;
    for (var i = 0; i < valves.length; i++) {
      var v = valves[i];
      if (v.done) continue;
      var d = Math.hypot(v.x - player.x, v.y - player.y);
      if (d < 76 && d < nd) { nd = d; near = v; }
    }
    G.holdOn = !!near && !near.done;
    if (!near) {
      for (var k = 0; k < valves.length; k++) valves[k].prog = Math.max(0, valves[k].prog - dt * 0.8);
      return;
    }
    if (keys.KeyE || mouse.down) {
      G.noise = Math.max(G.noise, 0.65);
      near.prog += dt;
      if (Math.random() < dt * 6) A.squelch();
      if (near.prog >= 1.6) {
        near.prog = 0;
        near.done = true;
        G.valvesDone++;
        A.door();
        G.fear = Math.min(92, G.fear + 8);
        updateHud();
        flashSub('阀门关上了。<br>它听见你了。', 2600);
        if (G.valvesDone >= G.needValves) onObjectiveDone();
      }
    } else {
      near.prog = Math.max(0, near.prog - dt * 0.7);
    }
  }

  function onObjectiveDone() {
    G.exitOpen = true;
    A.door();
    if (G.obj === 'push') flashSub('它被推进了产房。<br>门在它身后合上。', 3800);
    else if (G.obj === 'stealth') flashSub('三次扫描都骗过去了。<br>门开了。', 3600);
    else flashSub('门开了。<br>它在门外等你。', 3800);
  }

  function drawMaw(c, x, y, k) {
    c.save();
    c.translate(x, y);
    var open = clamp(k, 0, 1);
    var w = 42 + open * 96;
    var h = 66 + open * 58;
    c.beginPath();
    c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(18,2,3,0.96)';
    c.fill();
    for (var i = 0; i < 18; i++) {
      var a = i / 18 * Math.PI * 2;
      var px = Math.cos(a) * w * 0.86, py = Math.sin(a) * h * 0.86;
      var len = (10 + open * 28) * (0.55 + ((i * 5) % 7) / 7);
      c.save();
      c.translate(px, py);
      c.rotate(a + Math.PI / 2);
      c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.lineTo(0, -len);
      c.closePath();
      c.fillStyle = 'rgba(216,200,172,0.95)';
      c.fill();
      c.restore();
    }
    c.strokeStyle = 'rgba(226,66,44,' + (0.35 + open * 0.55) + ')';
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawProp(g, p) {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rot);
    g.scale(p.sc, p.sc);
    g.globalAlpha = 0.92;
    if (p.type === 'wheelchair') {
      g.strokeStyle = '#6a5048'; g.lineWidth = 4;
      g.beginPath(); g.arc(-14, 6, 13, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(14, 6, 13, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(60,40,36,0.85)';
      g.fillRect(-12, -10, 24, 16);
      g.strokeStyle = '#4a3630'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-12, -10); g.lineTo(-12, -24); g.lineTo(12, -24); g.lineTo(12, -10); g.stroke();
      g.strokeStyle = 'rgba(120,20,16,0.5)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-8, -8); g.lineTo(6, 4); g.stroke();
    } else if (p.type === 'bed') {
      g.fillStyle = 'rgba(58,44,40,0.9)';
      g.fillRect(-30, -19, 60, 38);
      g.fillStyle = 'rgba(120,104,92,0.85)';
      g.fillRect(-30, -19, 60, 12);
      g.strokeStyle = '#3a2a26'; g.lineWidth = 3;
      g.strokeRect(-30, -19, 60, 38);
      g.fillStyle = 'rgba(90,8,10,0.55)';
      g.beginPath(); g.ellipse(6, 8, 16, 9, 0.3, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#2e211e'; g.lineWidth = 2;
      for (var b = 0; b < 5; b++) {
        g.beginPath(); g.moveTo(-30 + b * 15, -19); g.lineTo(-30 + b * 15, -27); g.stroke();
      }
    } else if (p.type === 'stand') {
      g.strokeStyle = '#7a665c'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 22); g.lineTo(0, -26); g.stroke();
      g.beginPath(); g.moveTo(-10, 22); g.lineTo(10, 22); g.stroke();
      g.beginPath(); g.moveTo(0, -26); g.lineTo(12, -26); g.stroke();
      g.fillStyle = 'rgba(150,30,26,0.55)';
      g.beginPath(); g.ellipse(12, -14, 5, 9, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(40,10,10,0.5)';
      g.beginPath(); g.ellipse(0, 24, 14, 5, 0, 0, Math.PI * 2); g.fill();
    } else if (p.type === 'hang') {
      g.strokeStyle = 'rgba(30,18,16,0.9)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -46); g.lineTo(-4, -18); g.stroke();
      g.fillStyle = 'rgba(44,26,22,0.95)';
      g.beginPath();
      g.ellipse(0, 0, 9, 20, 0.2, 0, Math.PI * 2);
      g.fill();
      g.beginPath(); g.ellipse(-5, 20, 4, 9, 0.3, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(5, 20, 4, 9, -0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(190,170,150,0.5)';
      g.beginPath(); g.ellipse(0, -14, 6, 7, 0, 0, Math.PI * 2); g.fill();
    } else if (p.type === 'hands') {
      for (var h = 0; h < 4; h++) {
        g.save();
        g.translate(-12 + h * 9, -8 + (h % 2) * 12);
        g.rotate(h * 0.7);
        g.fillStyle = 'rgba(130,16,14,0.42)';
        g.beginPath(); g.ellipse(0, 0, 4.6, 6, 0, 0, Math.PI * 2); g.fill();
        for (var f = 0; f < 4; f++) {
          g.beginPath();
          g.ellipse(-3 + f * 2, -7, 1.1, 3.4, 0.2, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
    } else if (p.type === 'crawl') {
      g.strokeStyle = 'rgba(84,4,6,0.5)';
      g.lineWidth = 13;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(-34, 10); g.quadraticCurveTo(0, -6, 34, 6); g.stroke();
      g.strokeStyle = 'rgba(120,8,10,0.35)';
      g.lineWidth = 3;
      for (var s2 = 0; s2 < 5; s2++) {
        g.beginPath();
        g.moveTo(-30 + s2 * 15, 12);
        g.lineTo(-26 + s2 * 15, 26);
        g.stroke();
      }
    } else if (p.type === 'crib') {
      g.fillStyle = 'rgba(70,56,50,0.9)';
      g.fillRect(-22, -15, 44, 30);
      g.strokeStyle = '#3a2a26'; g.lineWidth = 2.5;
      g.strokeRect(-22, -15, 44, 30);
      for (var c2 = 0; c2 < 6; c2++) {
        g.beginPath(); g.moveTo(-22 + c2 * 8.8, -15); g.lineTo(-22 + c2 * 8.8, 15); g.stroke();
      }
      g.fillStyle = 'rgba(150,140,120,0.5)';
      g.beginPath(); g.ellipse(0, 0, 14, 8, 0, 0, Math.PI * 2); g.fill();
    } else {
      for (var d = 0; d < 5; d++) {
        g.save();
        g.translate(-16 + d * 8, -10 + (d % 3) * 9);
        g.rotate(d * 0.9);
        g.fillStyle = 'rgba(150,130,110,0.55)';
        g.beginPath(); g.ellipse(0, 0, 3.4, 6.4, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      g.fillStyle = 'rgba(120,110,96,0.5)';
      g.beginPath(); g.arc(6, 10, 5.4, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  function drawMark(g, m) {
    g.save();
    g.translate(m.x, m.y);
    g.rotate(m.rot);
    g.font = '13px "Songti SC", serif';
    g.fillStyle = 'rgba(120,8,10,0.62)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(m.text, 0, 0);
    g.strokeStyle = 'rgba(90,4,6,0.4)';
    g.lineWidth = 1.2;
    for (var i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(-30 + i * 20, 9);
      g.lineTo(-26 + i * 20, 15);
      g.stroke();
    }
    g.restore();
  }

  function drawTraps(c) {
    for (var i = 0; i < traps.length; i++) {
      var tr = traps[i];
      var danger = trapDanger(tr);
      var pulse = 0.5 + 0.5 * Math.sin(G.t * 9);
      c.save();
      c.translate(tr.x, tr.y);
      c.beginPath();
      for (var k = 0; k < 14; k++) {
        var a = k / 14 * Math.PI * 2;
        var r = tr.r * (0.6 + 0.4 * Math.sin(G.t * 1.6 + k * 1.7 + tr.ph));
        var x = Math.cos(a) * r, y = Math.sin(a) * r * 0.78;
        if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.fillStyle = danger ? 'rgba(104,6,10,0.55)' : 'rgba(34,8,8,0.2)';
      c.fill();
      c.strokeStyle = danger
        ? 'rgba(240,64,44,' + (0.55 + pulse * 0.45) + ')'
        : 'rgba(80,30,24,0.22)';
      c.lineWidth = danger ? 3 : 1.2;
      c.stroke();
      if (danger) {
        var gg = c.createRadialGradient(0, 0, 2, 0, 0, tr.r);
        gg.addColorStop(0, 'rgba(255,90,60,' + (0.14 + pulse * 0.14) + ')');
        gg.addColorStop(1, 'rgba(120,0,0,0)');
        c.fillStyle = gg;
        c.beginPath();
        c.arc(0, 0, tr.r, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  }

  function render() {
    ct.setTransform(DPR, 0, 0, DPR, 0, 0);
    ct.fillStyle = '#050303';
    ct.fillRect(0, 0, VW, VH);

    if (G.phase === 'title') { renderTitleBg(); renderFx(); return; }
    if (G.phase === 'end' || G.phase === 'final') { renderFx(); return; }
    if (!worldImg) { renderFx(); return; }

    var px = VW / 2 + G.shakeX;
    var py = VH / 2 + G.shakeY;

    ct.save();
    ct.translate(px, py);
    ct.scale(ZOOM, ZOOM);
    ct.translate(-player.x, -player.y);
    ct.drawImage(worldImg, 0, 0);
    drawTraps(ct);
    drawValves(ct);
    drawPads(ct);
    if (G.doorAnim > 0) drawMaw(ct, EXIT.x, EXIT.y, 1 - G.doorAnim / 1.8);
    drawNotes(ct);
    drawRelics(ct);
    drawExit(ct);
    drawEyes(ct);
    for (var i = 0; i < enemies.length; i++) {
      if (enemies[i].alive) drawEnemy(ct, enemies[i]);
    }
    drawPlayer(ct);
    ct.restore();

    drawFog(px, py, player.ang);
    drawBeacons(px, py);

    if (G.ghost) {
      var sgx = px + (G.ghost.x - player.x) * ZOOM;
      var sgy = py + (G.ghost.y - player.y) * ZOOM;
      ct.save();
      ct.globalAlpha = 0.5 + Math.sin(G.t * 7.3) * 0.12;
      ct.translate(sgx, sgy);
      ct.scale(ZOOM, ZOOM);
      drawGhostFigure(ct, G.ghost);
      ct.restore();
    }

    renderFx();
    updateHudThrottled();
  }

  function renderTitleBg() {
    var t = G.t;
    ct.fillStyle = '#000';
    ct.fillRect(0, 0, VW, VH);
    var g = ct.createRadialGradient(VW / 2, VH * 0.42, 10, VW / 2, VH * 0.42, Math.max(VW, VH) * 0.75);
    g.addColorStop(0, 'rgba(58,6,6,' + (0.35 + Math.sin(t * 0.8) * 0.08) + ')');
    g.addColorStop(0.6, 'rgba(18,2,2,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ct.fillStyle = g;
    ct.fillRect(0, 0, VW, VH);
  }

  /* ============================================================
     主循环
     ============================================================ */

  var last = 0;

  function frame(now) {
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    G.t += dt;

    if (G.flick > 0) G.flick = Math.max(0, G.flick - dt * 1.6);
    if (G.eyesFlash > 0) G.eyesFlash = Math.max(0, G.eyesFlash - dt);
    if (G.doorAnim > 0) G.doorAnim = Math.max(0, G.doorAnim - dt);

    if (G.phase === 'play' || G.phase === 'dying') updateWorld(dt);

    G.shake *= Math.pow(0.0016, dt);
    if (G.shake < 0.05) G.shake = 0;
    G.shakeX = (Math.random() - 0.5) * G.shake * 2;
    G.shakeY = (Math.random() - 0.5) * G.shake * 2;

    for (var i = G.drips.length - 1; i >= 0; i--) {
      var d = G.drips[i];
      d.y += d.vy * dt;
      d.vy += 26 * dt;
      if (d.y > VH * 0.75) G.drips.splice(i, 1);
    }

    render();
    requestAnimationFrame(frame);
  }

  /* ============================================================
     UI
     ============================================================ */

  var subTimer = null;
  function flashSub(html, ms) {
    var el = $('subtitle');
    el.innerHTML = html;
    el.classList.add('show');
    el.classList.toggle('scare', /它|血|死|眼|过关/.test(html));
    if (subTimer) clearTimeout(subTimer);
    subTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2600);
  }
  function hideSub() { $('subtitle').classList.remove('show'); }

  var hudDirty = false, lastFear = -1, objLabel = null;
  function updateHud() { hudDirty = true; }
  function updateHudThrottled() {
    var lab = '祭 品', val = G.relics, need = G.need;
      if (G.obj === 'valves') { lab = '阀 门'; val = G.valvesDone; need = G.needValves; }
      else if (G.obj === 'pads') { lab = '踏 板'; val = G.padsDone; need = pads.length; }
      else if (G.obj === 'stealth') { lab = '扫 描'; val = G.scanN; need = LEVEL.scans || 3; }
      else if (G.obj === 'push') { lab = '驱 赶'; val = Math.round(Math.min(1, G.pushT / (LEVEL.pushNeed || 2.6)) * 100); need = '%'; }
      else if (G.obj === 'escape') { lab = '光 源'; val = Math.round(clamp((G.lightR - 255) / Math.max(1, G.lightMax - 255), 0, 1) * 100); need = '%'; }
    $('relicCount').textContent = String(val);
    $('relicNeed').textContent = (need === '%') ? ' %' : String(need);
    if (objLabel) objLabel.textContent = lab;
    if (hudDirty) {
      hudDirty = false;
      $('hudLevel').textContent = '第 ' + (G.level + 1) + ' 层 · ' + LEVEL.name;
      $('deathNote').textContent = SAVE.deaths > 0 ? ('死亡 ' + SAVE.deaths + (G.penalty > 0 ? (' · 它快了 ' + (G.penalty * 7) + '%') : '')) : '';
    }
    if (LEVEL.gaze) $('gazeBar').style.width = Math.round(G.gaze * 100) + '%';
    var f = Math.round(G.fear);
    if (f !== lastFear) {
      lastFear = f;
      $('fearBar').style.width = f + '%';
    }
  }

  function flashScreen(a) {
    var el = $('flash');
    el.style.opacity = String(a);
    setTimeout(function () { el.style.opacity = '0'; }, 90);
  }

  function showChapter(idx, done) {
    var el = $('chapter');
    el.innerHTML = '<div class="ch-num">第 ' + (idx + 1) + ' 层</div>' +
      '<div class="ch-name">' + LEVELS[idx].name + '</div>';
    el.classList.add('show');
    A.breath();
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(done, 700);
    }, 2400);
  }

  function typeLines(lines, done) {
    var el = $('intro');
    el.innerHTML = '<div class="intro-box" id="lineBox"></div><div class="skip-hint">点击跳过</div>';
    el.classList.add('show');
    el.classList.remove('fade');
    var box = $('lineBox');
    var idx = 0, finished = false, timers = [];

    function step() {
      if (finished) return;
      if (idx >= lines.length) { finish(); return; }
      var t = lines[idx++];
      var p = document.createElement('p');
      p.innerHTML = t;
      box.appendChild(p);
      requestAnimationFrame(function () { p.classList.add('on'); });
      if (idx === 2) A.breath();
      timers.push(setTimeout(step, 900 + Math.min(800, String(t).length * 26)));
    }
    function onClick(e) { e.preventDefault(); finish(); }
    function finish() {
      if (finished) return;
      finished = true;
      for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      el.removeEventListener('pointerdown', onClick);
      el.classList.add('fade');
      setTimeout(function () { el.classList.remove('show'); el.classList.remove('fade'); }, 900);
      done();
    }
    el.addEventListener('pointerdown', onClick);
    step();
  }

  /* ---------- 流程 ---------- */
  function enterLevel(idx) {
    G.phase = 'chapter';
    generateLevel(idx);
    updateHud();
    showChapter(idx, function () {
      typeLines(LEVEL.open, function () {
        G.phase = 'play';
        if (LEVEL.count > 0 && !LEVEL.spawnAfter) activateEnemies(LEVEL.count);
        if (LEVEL.final) flashSub('走到产房中央去。', 3000);
        else if (LEVEL.valves) flashSub('靠近阀门，<span class="red">按住 E</span> 关掉它', 4000);
        else flashSub('WASD 移动 · 鼠标转灯 · Shift 奔跑', 3400);
      });
    });
  }

  function clearLevel() {
    if (G.phase !== 'play') return;
    G.phase = 'clear';
    A.door();
    hideSub();
    var lines = LEVEL.close && LEVEL.close.length ? LEVEL.close.slice() : ['门在你身后合上了。'];
    if (LEVEL.voice) lines.push('<span class="voice">「' + LEVEL.voice + '」</span>');
    typeLines(lines, function () {
      if (G.level + 1 >= LEVELS.length) finalScene();
      else enterLevel(G.level + 1);
    });
  }

  function finalScene() {
    if (G.phase === 'final') return;
    G.phase = 'final';
    document.body.classList.remove('playing');
    A.door();
    A.sting();

    var el = $('endScreen');
    el.innerHTML = '<div class="wrap" id="endWrap"></div>';
    el.classList.add('show');
    var wrap = $('endWrap');
    var items = ENDING.last.slice(0);
    var i = 0;

    function next() {
      if (i >= items.length) {
        var box = document.createElement('div');
        box.className = 'choice';
        box.innerHTML =
          '<p class="choice-q">你要把她带回去，还是让她留在这里？</p>' +
          '<button id="choiceStay" type="button">把第七样放回床上</button>' +
          '<button id="choiceLeave" type="button">走出这扇门</button>';
        wrap.appendChild(box);
        wrap.scrollTop = wrap.scrollHeight;
        $('choiceStay').onclick = function () { runEnding(ENDING.stay, true); };
        $('choiceLeave').onclick = function () { runEnding(ENDING.leave, false); };
        return;
      }
      var t = items[i++];
      var p = document.createElement('p');
      if (t.indexOf('<span') === 0) p.innerHTML = t;
      else p.textContent = t;
      wrap.appendChild(p);
      requestAnimationFrame(function () { p.classList.add('on'); });
      el.scrollTop = el.scrollHeight;
      setTimeout(next, t.length > 12 ? 2000 : 1500);
    }
    setTimeout(next, 800);
  }

  function runEnding(lines, stay) {
    var wrap = $('endWrap');
    wrap.innerHTML = '';
    var i = 0;

    function next() {
      if (i >= lines.length) {
        if (stay) {
          SAVE.runs++;
          saveNow();
          var b = document.createElement('button');
          b.id = 'againBtn';
          b.textContent = '再 来 一 次';
          b.onclick = function () {
            $('endScreen').classList.remove('show');
            $('endScreen').innerHTML = '';
            document.body.classList.add('playing');
            G.deaths = 0;
            enterLevel(0);
          };
          wrap.appendChild(b);
        } else {
          SAVE.cleared++;
          saveNow();
          var b2 = document.createElement('button');
          b2.id = 'againBtn';
          b2.textContent = '回 到 最 开 始';
          b2.onclick = function () { window.location.reload(); };
          wrap.appendChild(b2);
        }
        return;
      }
      var t = lines[i++];
      var p = document.createElement('p');
      if (t.indexOf('<span') === 0) p.innerHTML = t;
      else p.textContent = t;
      if (t === '') p.style.height = '18px';
      wrap.appendChild(p);
      requestAnimationFrame(function () { p.classList.add('on'); });
      $('endScreen').scrollTop = $('endScreen').scrollHeight;
      setTimeout(next, 1700);
    }
    next();
  }

  /* ---------- 输入 ---------- */
  document.addEventListener('keydown', function (e) {
    keys[e.code] = true;
    if (e.code === 'KeyM') {
      var m = A.setMuted(!A.isMuted());
      flashSub(m ? '（已静音）' : '（声音回来了）', 1200);
    }
    if (e.code === 'Space' || e.code === 'Escape' || e.code.indexOf('Arrow') === 0) e.preventDefault();
  });
  document.addEventListener('keyup', function (e) { keys[e.code] = false; });

  window.addEventListener('mousedown', function (e) { if (e.button === 0) mouse.down = true; });
  window.addEventListener('mouseup', function () { mouse.down = false; });
  window.addEventListener('blur', function () { mouse.down = false; });

  window.addEventListener('mousemove', function (e) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
    wipeBlood(e.clientX, e.clientY);
  });

  window.addEventListener('touchstart', function (e) {
    if (G.phase !== 'play' || !e.touches.length) return;
    var t = e.touches[0];
    touch.active = true;
    touch.id = t.identifier;
    touch.ox = t.clientX;
    touch.oy = t.clientY;
    touch.dx = 0; touch.dy = 0;
  }, { passive: true });

  window.addEventListener('touchmove', function (e) {
    if (G.phase !== 'play' || !touch.active) return;
    var t = null;
    for (var i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === touch.id) { t = e.touches[i]; break; }
    }
    if (!t) return;
    var dx = t.clientX - touch.ox;
    var dy = t.clientY - touch.oy;
    var len = Math.hypot(dx, dy);
    if (len > 12) {
      touch.dx = dx / Math.max(len, 1);
      touch.dy = dy / Math.max(len, 1);
      wipeBlood(t.clientX, t.clientY);
    } else { touch.dx = 0; touch.dy = 0; }
  }, { passive: true });

  window.addEventListener('touchend', function () {
    touch.active = false;
    touch.dx = 0; touch.dy = 0;
  }, { passive: true });

  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('visibilitychange', function () {
    document.title = document.hidden ? '别走' : '第七产房 · THE SEVENTH WARD';
  });

  /* ---------- 清档 ---------- */
  function clearSave() {
    SAVE = { visits: 0, deaths: 0, cleared: 0, runs: 0 };
    try { window.localStorage.removeItem(SAVE_KEY); } catch (e) {}
    saveNow();
    $('visitLine').textContent = '记忆已清除。它会重新认识你。';
    A.squelch();
    updateHud();
  }

  /* ---------- 启动 ---------- */
  function startGame() {
    A.start();
    A.breath();
    document.body.classList.add('playing');
    $('titleScreen').classList.add('hide');
    enterLevel(0);
  }

  function boot() {
    resizeAll();
    window.addEventListener('resize', resizeAll);

    var vLine = $('visitLine');
    if (SAVE.cleared > 0) vLine.textContent = '你已经出去过一次了。为什么又回来？';
    else if (SAVE.visits > 1) vLine.textContent = '这是你第 ' + SAVE.visits + ' 次进来。';
    else vLine.textContent = '第一次。';

    objLabel = $('relicCount').parentNode.querySelector('.hud-label');
    $('startBtn').addEventListener('click', startGame);
    $('clearSave').addEventListener('click', function (e) {
      e.stopPropagation();
      clearSave();
    });

    renderTitleBg();
    requestAnimationFrame(frame);
  }

  boot();
})();
