/* About: How we advise homebuyers. The plan on the advisor's table lifts off the drawing, three plans are drawn on it, one is chosen,
   its walls rise, a magnifier checks it and the roof closes. Markup: about() in pages.js. Styles: advise.css.
   A small ink renderer on a 2D canvas: no library. If anything fails, the still page shows. */
(function () {
  'use strict';
  var SHEET = '#fffdf8', INK = '#141413', SPOT = '#d9381e', SHADE = '#dcd7cc', MID = '#ece8de';

  /* ================= SETTINGS =================
     Shots: at = point of the plan in the middle (metres), span = metres across the drawing area, pitch and turn in degrees,
     mid = where that point sits on screen (0-1), room = share of the screen width the drawing may use. */
  var SHOTS = {
    wide: {
      selection: { at: [6, 4.5, 0], span: 46, pitch: 78, turn: 0, mid: [.705, .50], room: .52 },
      advisor:   { at: [6, 4.4, .5], span: 17.4, pitch: 50, turn: -30, mid: [.69, .52], room: .58 },
      review:    { at: [6, 4.4, .5], span: 16.8, pitch: 60, turn: 12, mid: [.69, .51], room: .58 },
      close:     { at: [6, 4.5, 2], span: 20, pitch: 24, turn: 34, mid: [.69, .58], room: .58 }
    },
    tall: {
      selection: { at: [6, 4.5, 0], span: 44, pitch: 74, turn: 0, mid: [.488, .36], room: .96 },
      advisor:   { at: [6, 4.4, .5], span: 16.5, pitch: 50, turn: -30, mid: [.5, .36], room: .98 },
      review:    { at: [6, 4.4, .5], span: 16, pitch: 60, turn: 12, mid: [.5, .33], room: .98 },
      close:     { at: [6, 4.5, 2], span: 19, pitch: 24, turn: 34, mid: [.5, .38], room: .98 }
    }
  };
  var TIME = {                    /* when things happen, 0-1 through the scroll */
    dot: [.02, .13], leave: [.08, .175], lift: [.05, .20], plans: [.17, .29], ring: [.29, .35],
    toAdvisor: [.39, .49], walls: [.43, .54], route: [.52, .59],
    toReview: [.61, .68], lens: [.65, .79], toClose: [.80, .88], full: [.80, .86], roof: [.845, .92], light: [.92, .95],
    notes: [[.18, .22, .37, .40], [.445, .485, .595, .625], [.66, .70, .775, .805], [.84, .885, 2, 3]], head: [.175, .21, .81, .84]
  };
  /* The sheet of paper on the table, in the 512 x 512 drawing (drawings/advisors.webp) */
  var ON_TABLE = [[74, 409], [106, 394], [205, 401], [176, 420]];
  /* ============================================ */

  /* The home, in metres. Outer and inner walls: [x0, y0, x1, y1, kind], kind: 0 wall, 1 window, 2 front door */
  var W1 = .24, W2 = .15, CUT = 1.35, FULL = 2.8;
  var OUT = [[0,0,1.2,0,0],[1.2,0,3.8,0,1],[3.8,0,5,0,0],[5,0,6.2,0,2],[6.2,0,8.2,0,0],[8.2,0,10.8,0,1],[10.8,0,12,0,0],
             [12,0,12,1,0],[12,1,12,2.8,1],[12,2.8,12,5.2,0],[12,5.2,12,7.8,1],[12,7.8,12,9,0],
             [12,9,11,9,0],[11,9,8,9,1],[8,9,2.8,9,0],[2.8,9,1,9,1],[1,9,0,9,0],[0,9,0,8,0],[0,8,0,6,1],[0,6,0,3.8,0],[0,3.8,0,1.5,1],[0,1.5,0,0,0]];
  var IN = [[0,5,1.4,5,0],[2.4,5,4.6,5,0],[5.6,5,7,5,0],[7,0,7,.9,0],[7,2.9,7,5.6,0],[7,6.6,7,9,0],[7,3.8,12,3.8,0],[3.6,5,3.6,9,0]];
  var THINGS = [[9.2,5.9,2.4,2.2,.5],[9.2,8.0,2.4,.35,.95],[1,1.1,.9,2.5,.45],[.75,1.1,.28,2.5,.85],[3,1.6,1.3,1.3,.38],[.45,8,2.3,.75,.75],[1.2,7.1,.55,.55,.45],[4.3,7,2,1.7,.5],[7.5,.35,3.9,.65,.9],[10.3,1.75,1.1,1.1,.6]];
  var ROOMS = [['Living', 3.5, 3.3], ['Kitchen', 8.75, 2.3], ['Bedroom', 9.7, 5.15], ['Study', 1.75, 6.45]];
  var LEFTP = [[[0,0],[9,0],[9,9],[0,9],[0,0]],[[0,4],[5,4]],[[5,4],[5,9]],[[5,2],[5,4]],[[9,5.5],[6.2,5.5]]];
  var RIGHTP = [[[0,0],[11,0],[11,5],[7,5],[7,9],[0,9],[0,0]],[[4,0],[4,3]],[[0,5],[5.6,5]],[[7,5],[7,3.4]],[[3.4,5],[3.4,9]]];
  var ROUTE = [[5.6,-1.6],[5.6,1.1],[5.1,3.9],[5.1,4.35],[1.9,4.35],[1.9,5.8]];
  var TICKS = [[2.45, 2.3], [8.3, 3.3], [8.3, 7.2], [2.5, 7.5]];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t * t * (3 - 2 * t); }
  function part(p, r) { return clamp((p - r[0]) / (r[1] - r[0]), 0, 1); }

  /* Boxes for the painter: long walls are cut into short lengths so near ones always cover far ones */
  function lengths(list, w) {
    var out = [];
    list.forEach(function (s) {
      var dx = s[2] - s[0], dy = s[3] - s[1], len = Math.hypot(dx, dy), n = Math.max(1, Math.round(len / 1.1)), along = dx ? 0 : 1;
      var a0 = Math.min(s[along], s[along + 2]), k = s[along ? 0 : 1];
      for (var i = 0; i < n; i++) {
        var a = a0 + len * i / n, b = a0 + len * (i + 1) / n, first = !i, final = i === n - 1;
        if (!s[4]) { if (first) a -= w / 2; if (final) b += w / 2; }
        out.push({ x0: along ? k - w / 2 : a, x1: along ? k + w / 2 : b, y0: along ? a : k - w / 2, y1: along ? b : k + w / 2, along: along, first: first, final: final, win: s[4], wall: 1 });
      }
    });
    return out;
  }
  var WALLS = lengths(OUT, W1).concat(lengths(IN, W2));
  var BOXES = THINGS.map(function (t) { return { x0: t[0], y0: t[1], x1: t[0] + t[2], y1: t[1] + t[3], h: t[4], first: 1, final: 1, along: 0 }; });

  function mount(root) {
    if (!root || root.dataset.adv) return; root.dataset.adv = '1';
    var stage = root.querySelector('.adv-stage'), canvas = root.querySelector('canvas'), top = root.querySelector('.adv-top'),
        dot = root.querySelector('.adv-dot'), pic = root.querySelector('.adv-fig img'), head = root.querySelector('.adv-notes h2'),
        notes = [].slice.call(root.querySelectorAll('.adv-note')), nav = document.querySelector('.gnav');
    var ctx = null; try { ctx = canvas.getContext('2d'); } catch (e) { /* no canvas */ }
    var still = matchMedia('(prefers-reduced-motion: reduce), (max-height: 480px) and (orientation: landscape)');
    if (!ctx || !window.IntersectionObserver || !document.fonts) { root.classList.remove('adv-on'); return; }
    var W = 0, H = 0, dpr = 1, geo, shots, live = false, visible = false, running = false, fresh = true, last = 0, progress = 0, raf = 0, watcher, C, trees = new Image();
    trees.src = 'drawings/home-trees.webp?v=20261229adv'; trees.onload = function () { fresh = true; };

    function measure() {
      document.documentElement.style.setProperty('--day-top', nav.offsetHeight + 'px');
      W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 2);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      top.style.transform = 'none';
      var s = stage.getBoundingClientRect(), f = pic.getBoundingClientRect(), d = dot.getBoundingClientRect(), size = parseFloat(getComputedStyle(dot).fontSize);
      var base = document.createElement('span'); base.style.cssText = 'display:inline-block;width:0;height:0'; dot.appendChild(base);
      var y = base.getBoundingClientRect().bottom; dot.removeChild(base);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.font = '400 ' + size + 'px Newsreader'; var m = ctx.measureText('.');
      geo = {
        out: Math.max(H, f.bottom - s.top) + 24,
        dot: { x: d.left - s.left + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, y: y - s.top - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, r: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 2 },
        sheet: ON_TABLE.map(function (q) { return [f.left - s.left + q[0] * f.width / 512, f.top - s.top + q[1] * f.height / 512]; })
      };
      var tall = W <= 760 || W / H < .8, set = SHOTS[tall ? 'tall' : 'wide']; shots = {}; root.classList.toggle('adv-tall', tall);
      Object.keys(set).forEach(function (n) {
        var q = set[n], room = q.room * W, tallRoom = (tall ? .59 : 1.24) * H;
        shots[n] = { x: q.at[0], y: q.at[1], z: q.at[2], k: Math.min(room, n === 'selection' ? 1e9 : tallRoom) / q.span, pitch: q.pitch, turn: q.turn, mx: q.mid[0] * W, my: q.mid[1] * H };
      });
    }
    function mix(a, b, t) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = k === 'k' ? a.k * Math.pow(b.k / a.k, t) : lerp(a[k], b[k], t); }); return o; }

    /* ---- camera ---- */
    function aim(q) {
      var t = q.turn * Math.PI / 180, p = q.pitch * Math.PI / 180;
      C = { q: q, ct: Math.cos(t), st: Math.sin(t), cp: Math.cos(p), sp: Math.sin(p), far: 46 };
    }
    function P(x, y, z) {
      var q = C.q, dx = x - q.x, dy = y - q.y, dz = (z || 0) - q.z, a = dx * C.ct + dy * C.st, b = -dx * C.st + dy * C.ct;
      var up = b * C.sp + dz * C.cp, away = b * C.cp - dz * C.sp, s = q.k * C.far / (C.far + away);
      return [q.mx + a * s, q.my - up * s, away, s];
    }
    function poly(pts) { ctx.beginPath(); pts.forEach(function (q, i) { ctx[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); ctx.closePath(); }
    function seg(a, b) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
    function onto(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }

    /* One upright face, from a to b along the ground, z0 to z1. tone: 0 lit, 1 half, 2 shaded with hatching */
    function face(a, b, z0, z1, tone, ends, fill) {
      var A = P(a[0], a[1], z0), B = P(b[0], b[1], z0), D = P(b[0], b[1], z1), E = P(a[0], a[1], z1);
      poly([A, B, D, E]); ctx.fillStyle = fill || (tone === 2 ? SHADE : tone ? MID : SHEET); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = .7; ctx.stroke();     // closes hairline gaps between lengths
      ctx.strokeStyle = INK;
      var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!fill && tone && z1 - z0 > .05) {
        ctx.lineWidth = .55; ctx.globalAlpha = tone === 2 ? .8 : .38; ctx.beginPath();
        var n = Math.max(1, Math.round(len / (tone === 2 ? .15 : .24)));
        for (var i = 0; i < n; i++) seg(onto(A, B, (i + .5) / n), onto(E, D, (i + .5) / n));
        ctx.stroke(); ctx.globalAlpha = 1;
      }
      ctx.lineWidth = 1.1; ctx.beginPath(); seg(A, B); seg(E, D); if (ends[0]) seg(A, E); if (ends[1]) seg(B, D); ctx.stroke();
    }
    function box(b, z0, z1, fill) {
      if (z1 - z0 < .01) return;
      var ex = C.st, ey = C.ct, f = !!b.first, l = !!b.final, X = b.along === 0;   // which sides look at us
      if (ey > 0) face([b.x0, b.y0], [b.x1, b.y0], z0, z1, 1, X ? [f, l] : [1, 1], fill); else face([b.x0, b.y1], [b.x1, b.y1], z0, z1, 0, X ? [f, l] : [1, 1], fill);
      if (ex < 0) { if (!X || f) face([b.x0, b.y0], [b.x0, b.y1], z0, z1, 0, X ? [1, 1] : [f, l], fill); }
      if (ex > 0) { if (!X || l) face([b.x1, b.y0], [b.x1, b.y1], z0, z1, 2, X ? [1, 1] : [f, l], fill); }
      var T = [P(b.x0, b.y0, z1), P(b.x1, b.y0, z1), P(b.x1, b.y1, z1), P(b.x0, b.y1, z1)];
      poly(T); ctx.fillStyle = fill || SHEET; ctx.fill(); ctx.strokeStyle = fill || SHEET; ctx.lineWidth = .7; ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.beginPath();
      if (X) { seg(T[0], T[1]); seg(T[3], T[2]); if (f) seg(T[0], T[3]); if (l) seg(T[1], T[2]); } else { seg(T[0], T[3]); seg(T[1], T[2]); if (f) seg(T[0], T[1]); if (l) seg(T[3], T[2]); }
      ctx.stroke();
    }

    function strokeUpTo(lines, t, map) {   // draws a set of lines as a pen would; returns the pen's tip
      var total = 0, tip = null; lines.forEach(function (l) { for (var i = 1; i < l.length; i++) total += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); });
      var left = total * t; ctx.beginPath();
      lines.forEach(function (l) {
        for (var i = 1; i < l.length && left > 0; i++) {
          var d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]), u = Math.min(1, left / d); left -= d;
          var a = map(l[i - 1]), b = map([lerp(l[i - 1][0], l[i][0], u), lerp(l[i - 1][1], l[i][1], u)]); seg(a, b); tip = b;
        }
      });
      ctx.stroke(); return tip;
    }
    function floorText(s, x, y, alpha) {
      var o = P(x, y, 0), a = P(x + 1, y, 0), b = P(x, y - 1, 0);
      ctx.save(); ctx.globalAlpha = alpha; ctx.transform(a[0] - o[0], a[1] - o[1], b[0] - o[0], b[1] - o[1], o[0], o[1]);
      ctx.fillStyle = INK; ctx.scale(.01, .01); ctx.font = 'italic 400 66px Newsreader'; ctx.textAlign = 'center'; ctx.fillText(s, 0, 0); ctx.restore();
    }

    /* ---- the plan and the home standing on it ---- */
    function home(p) {
      var up = ease(part(p, TIME.walls)), full = ease(part(p, TIME.full)), h = lerp(CUT * up, FULL, full), things = up, light = part(p, TIME.light);
      var draw = part(p, TIME.plans), at = function (ox) { return function (q) { return P(q[0] + ox, q[1], 0); }; }, w = Math.max(1.2, C.q.k * .13), tip = null;
      ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (draw > 0) {
        var others = 1 - part(p, [TIME.toAdvisor[0] - .01, TIME.toAdvisor[0] + .05]);
        if (others > 0) { ctx.globalAlpha = others; ctx.lineWidth = w; strokeUpTo(LEFTP, draw, at(-12.5)); strokeUpTo(RIGHTP, draw, at(15.5)); ctx.globalAlpha = 1; }
        if (up < .02) { ctx.lineWidth = w; tip = strokeUpTo([OUT.concat(IN).filter(function (s) { return !s[4]; }).map(function (s) { return [[s[0], s[1]], [s[2], s[3]]]; })].reduce(function (a, b) { return a.concat(b); }, []), draw, at(0)); ctx.lineWidth = Math.max(.7, w * .3); strokeUpTo(OUT.filter(function (s) { return s[4] === 1; }).map(function (s) { return [[s[0], s[1]], [s[2], s[3]]]; }), draw, at(0)); }
        if (full < .5) ROOMS.forEach(function (r) { floorText(r[0], r[1], r[2], clamp(draw * 3 - 2, 0, 1)); });
      }
      if (h > .01) {
        /* cast shadow, one direction for everything */
        var sx = h * .55, sy = h * .38; ctx.fillStyle = 'rgba(20,20,19,.13)'; ctx.beginPath();
        WALLS.forEach(function (b) {
          if (b.win && h > 1 && full < .5) return;
          var q = [[b.x0, b.y0], [b.x1, b.y0], [b.x1 + sx, b.y0 + sy], [b.x1 + sx, b.y1 + sy], [b.x0 + sx, b.y1 + sy], [b.x0, b.y1]];
          q.forEach(function (c, i) { var s = P(c[0], c[1], 0); ctx[i ? 'lineTo' : 'moveTo'](s[0], s[1]); }); ctx.closePath();
        });
        ctx.fill('nonzero');
      }
      var rt = part(p, TIME.route) , gone = part(p, TIME.toReview);
      if (rt > 0 && gone < 1) { ctx.globalAlpha = 1 - gone; ctx.strokeStyle = SPOT; ctx.lineWidth = Math.max(2, C.q.k * .07); tip = strokeUpTo([ROUTE], rt, at(0)) || tip; ctx.globalAlpha = 1; }
      if (h > .01) {
        var all = WALLS.concat(BOXES).map(function (b) { return { b: b, d: P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0)[2] }; }).sort(function (a, b) { return b.d - a.d; });
        all.forEach(function (o) {
          var b = o.b; if (!b.wall) { if (full < .98) box(b, 0, b.h * things); return; }
          if (!b.win) { box(b, 0, h); return; }
          if (b.win === 2) {
            if (full > .3) { box({ x0: b.x0, x1: b.x1, y0: b.y0 + .08, y1: b.y1 - .05, along: 0, first: 1, final: 1 }, 0, Math.min(h, 2.15), '#2b2a28'); if (h > 2.15) box(b, 2.15, h); }
            return;
          }
          box(b, 0, Math.min(h, .85));
          if (h > .85) {
            var g = { x0: b.along ? b.x0 + .09 : b.x0, x1: b.along ? b.x1 - .09 : b.x1, y0: b.along ? b.y0 : b.y0 + .09, y1: b.along ? b.y1 : b.y1 - .09, along: b.along, first: 1, final: 1 };
            var lit = b.y0 < 1 && !b.along && b.x0 < 5 && light > 0;
            if (full > .3) box(g, .85, Math.min(h, 2.15), lit ? SPOT : '#2b2a28');
          }
          if (h > 2.15) box(b, 2.15, h);
        });
      }
      return tip;
    }

    function roof(p) {
      var t = part(p, TIME.roof); if (t <= 0) return;
      var drop = (1 - ease(t)) * 15, o = .75, z = FULL + drop, r = FULL + 2.3 + drop, a = [-o, -o], b = [12 + o, -o], c = [12 + o, 9 + o], d = [-o, 9 + o], e = [4.6, 4.5], f = [7.4, 4.5];
      var sides = [[a, b, f, e, 1], [b, c, f, f, 2], [c, d, e, f, 0], [d, a, e, e, 0]];
      sides.map(function (s) { return { s: s, d: (P(s[0][0], s[0][1], z)[2] + P(s[1][0], s[1][1], z)[2]) / 2 }; }).sort(function (x, y) { return y.d - x.d; }).forEach(function (q) {
        var s = q.s, A = P(s[0][0], s[0][1], z), B = P(s[1][0], s[1][1], z), D = P(s[2][0], s[2][1], r), E = P(s[3][0], s[3][1], r);
        poly([A, B, D, E]); ctx.fillStyle = s[4] === 2 ? SHADE : s[4] ? MID : SHEET; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.lineWidth = .6; ctx.globalAlpha = s[4] === 2 ? .85 : .5; ctx.beginPath();
        for (var i = 1; i < 15; i++) seg(onto(A, E, i / 15), onto(B, D, i / 15));           // tile courses
        if (s[4] === 2) for (i = 1; i < 34; i++) seg(onto(A, B, i / 34), onto(E, D, i / 34));
        ctx.stroke(); ctx.globalAlpha = 1;
      });
      /* eaves */
      [[a, b], [C.st > 0 ? b : d, C.st > 0 ? c : a]].forEach(function (s) { poly([P(s[0][0], s[0][1], z), P(s[1][0], s[1][1], z), P(s[1][0], s[1][1], z - .2), P(s[0][0], s[0][1], z - .2)]); ctx.fillStyle = SHEET; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke(); });
    }

    /* The rain tree from the homepage drawing (drawings/home-trees.webp) comes up behind the roof as it lands.
       [x, y in metres, width in metres, how far the foot sits above the ground, crop x, y, w, h] */
    var GREEN = [[7.7, 11.5, 7.6, .9, 0, 0, 272, 122], [1.9, 11.5, 10.6, .9, 0, 0, 272, 122]];
    function plants(p) {
      var g = ease(part(p, [TIME.roof[1] - .02, TIME.roof[1] + .035])); if (g <= 0 || !trees.naturalWidth) return;
      GREEN.forEach(function (q) {
        var o = P(q[0], q[1], q[3]), w = q[2] * o[3], h = w * q[7] / q[6];
        ctx.save(); ctx.beginPath(); ctx.rect(o[0] - w, o[1] - h * 1.1, w * 2, h * 1.1); ctx.clip();
        ctx.drawImage(trees, q[4], q[5], q[6], q[7], o[0] - w / 2, o[1] - h * g, w, h); ctx.restore();
      });
    }

    function ticks(p) {
      TICKS.forEach(function (q, i) {
        var t = clamp((part(p, TIME.lens) - (.16 + i * .2)) * 9, 0, 1) * (1 - part(p, [TIME.toClose[0], TIME.toClose[0] + .02])); if (t <= 0) return;
        var o = P(q[0], q[1], 0), s = C.q.k * .5; ctx.strokeStyle = SPOT; ctx.lineWidth = Math.max(2.5, s * .2); ctx.lineCap = 'round';
        strokeUpTo([[[-.6, -.05], [-.1, .5], [.9, -.8]]], t, function (c) { return [o[0] + c[0] * s, o[1] + c[1] * s]; });
      });
    }

    function sheet(p, lift) {
      var page = part(p, [TIME.toAdvisor[0], TIME.toAdvisor[0] + .05]); if (page >= 1) return;
      var X0 = -15, X1 = 29, Y0 = -5.5, Y1 = 14.5, flat = [P(X0, Y0, 0), P(X0, Y1, 0), P(X1, Y1, 0), P(X1, Y0, 0)], t = ease(lift), hop = Math.sin(Math.PI * t) * H * .10;
      var pts = flat.map(function (q, i) { var u = clamp(t * 1.25 - (i === 1 || i === 2 ? 0 : .25), 0, 1), g = geo.sheet[i]; return [lerp(g[0], q[0], u), lerp(g[1], q[1], u) - hop * (1 - Math.abs(2 * u - 1))]; });
      ctx.globalAlpha = 1 - page; ctx.save(); ctx.translate(0, 10 + 26 * Math.sin(Math.PI * t)); poly(pts); ctx.fillStyle = 'rgba(20,20,19,' + (.10 * t).toFixed(3) + ')'; ctx.fill(); ctx.restore();
      poly(pts); ctx.fillStyle = SHEET; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke(); ctx.globalAlpha = 1;
    }

    function scene(p) {
      plants(p); var tip = home(p); roof(p); ticks(p); return tip;
    }
    function draw(p) {
      var lift = part(p, TIME.lift), a = ease(part(p, TIME.toAdvisor)), b = ease(part(p, TIME.toReview)), c = ease(part(p, TIME.toClose)), q = shots.selection;
      if (a) q = mix(q, shots.advisor, a); if (b) q = mix(shots.advisor, shots.review, b); if (c) q = mix(shots.review, shots.close, c);
      aim(q);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);      // the page's own paper shows through
      if (lift > 0) sheet(p, lift);
      var tip = lift >= 1 ? scene(p) : null;

      /* the chosen plan is ringed by hand */
      var ring = ease(part(p, TIME.ring)), off = part(p, [TIME.toAdvisor[0], TIME.toAdvisor[0] + .05]);
      if (ring > 0 && off < 1) {
        var pts = []; for (var i = 0; i <= 60; i++) { var u = -2.2 + i / 60 * 6.75, g = 1 + i / 60 * .05; pts.push([6 + Math.cos(u) * 9 * g, 4.5 + Math.sin(u) * 7.3 * g]); }
        ctx.globalAlpha = 1 - off; ctx.strokeStyle = SPOT; ctx.lineWidth = Math.max(2.5, W * .0026); ctx.lineCap = 'round'; tip = strokeUpTo([pts], ring, function (m) { return P(m[0], m[1], 0); }); ctx.globalAlpha = 1;
      }

      /* the magnifier */
      var L = part(p, TIME.lens);
      if (L > 0 && L < 1) {
        var way = [[15.5, -4], [2.6, 2.2], [8.4, 1.9], [8.6, 7], [2.4, 6.6], [-6, 16]], n = L * 5, j = Math.min(4, Math.floor(n)), f = ease(n - j), m = P(lerp(way[j][0], way[j + 1][0], f), lerp(way[j][1], way[j + 1][1], f), .6);
        var enter = ease(clamp(L * 5, 0, 1)), leave = ease(clamp((L - .8) * 5, 0, 1)), R = Math.min(W * .115, H * .19); if (W <= 760) R = W * .19;
        var mx = m[0] + (1 - enter) * W * .35 - leave * 0, my = m[1] + (1 - enter) * H * .5 - leave * H * .45;
        ctx.save(); ctx.beginPath(); ctx.arc(mx, my, R, 0, 7); ctx.clip(); ctx.fillStyle = SHEET; ctx.fillRect(mx - R, my - R, 2 * R, 2 * R);
        ctx.translate(mx, my); ctx.scale(1.75, 1.75); ctx.translate(-mx, -my); scene(p); ctx.restore();
        ctx.strokeStyle = INK; ctx.lineWidth = R * .11; ctx.beginPath(); ctx.arc(mx, my, R * 1.03, 0, 7); ctx.stroke();
        ctx.strokeStyle = SHEET; ctx.lineWidth = R * .02; ctx.beginPath(); ctx.arc(mx, my, R * 1.045, 0, 7); ctx.stroke();
        ctx.save(); ctx.translate(mx, my); ctx.rotate(.86); ctx.fillStyle = INK; ctx.fillRect(R * 1.06, -R * .06, R * .22, R * .12); ctx.beginPath(); ctx.moveTo(R * 1.25, -R * .1); ctx.lineTo(R * 2.15, -R * .13); ctx.arc(R * 2.15, 0, R * .13, -Math.PI / 2, Math.PI / 2); ctx.lineTo(R * 1.25, R * .1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = SHEET; ctx.lineWidth = R * .014; ctx.beginPath(); ctx.moveTo(R * 1.34, -R * .045); ctx.lineTo(R * 2.1, -R * .06); ctx.stroke(); ctx.restore();
      }

      /* the red pen: the headline's full stop, then the tip that draws */
      var fly = ease(part(p, TIME.dot)), d0 = geo.dot, show = 1 - part(p, [TIME.toAdvisor[0], TIME.toAdvisor[0] + .03]) , r = lerp(d0.r, Math.max(5, W * .0052), fly), x = d0.x, y = d0.y;
      if (p >= TIME.route[0] && p < TIME.toReview[1]) show = 1 - part(p, TIME.toReview);
      if (fly > 0) { var s0 = P(OUT[0][0], OUT[0][1], 0), v = 1 - fly; x = v * v * d0.x + 2 * v * fly * lerp(d0.x, s0[0], .55) + fly * fly * s0[0]; y = v * v * d0.y + 2 * v * fly * (Math.min(d0.y, s0[1]) - H * .12) + fly * fly * s0[1]; }
      if (tip) { x = tip[0]; y = tip[1]; }
      if (show > 0 && (tip || p < TIME.toAdvisor[0])) { ctx.globalAlpha = show; ctx.fillStyle = SPOT; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    }

    function words(p) {
      var go = ease(part(p, TIME.leave)); top.style.transform = 'translate3d(0,' + (-go * geo.out).toFixed(1) + 'px,0)';
      top.style.pointerEvents = go > .9 ? 'none' : '';
      var hd = ease(part(p, TIME.head)); var ho = ease(part(p, [TIME.head[2], TIME.head[3]]));      // it clears before the roof comes down through it
      head.style.clipPath = 'inset(0 ' + (100 - hd * 100).toFixed(1) + '% 0 ' + (ho * 101).toFixed(1) + '%)';
      notes.forEach(function (n, i) {      // each note is uncovered from the top and covered again from the top
        var t = TIME.notes[i], a = ease(part(p, [t[0], t[1]])), b = ease(part(p, [t[2], t[3]]));
        n.style.clipPath = a >= 1 && b <= 0 ? 'none' : 'inset(' + (b * 101).toFixed(1) + '% -8px ' + (101 - a * 101).toFixed(1) + '% -8px)';
        n.style.pointerEvents = a > .5 && b < .5 ? 'auto' : 'none';
      });
    }

    function target() { var r = root.getBoundingClientRect(); return clamp((nav.offsetHeight - r.top) / Math.max(1, r.height - H), 0, 1); }
    function frame(now) {
      if (!root.isConnected) { stop(); return; }
      if (!visible || !live) { running = false; return; }
      var t = target(), dt = clamp((now - last) / 1000, 0, .05), was = progress; last = now;
      progress = fresh ? t : progress + (t - progress) * (1 - Math.exp(-7 * dt)); if (Math.abs(t - progress) < .00005) progress = t;
      if (fresh || progress !== was) { draw(progress); words(progress); }
      fresh = false; raf = requestAnimationFrame(frame);
    }
    function sized() { return stage.clientWidth === W && stage.clientHeight === H; }
    function wake() { if (!visible || !live || running || !stage.clientWidth) return; if (!sized()) measure(); running = fresh = true; last = performance.now(); raf = requestAnimationFrame(frame); }
    function resize() { if (!root.isConnected) stop(); else if (live && stage.clientWidth && !sized()) { measure(); fresh = true; } }
    /* Keyboard: tabbing to something in the story brings that moment into view */
    function focus(e) {
      if (!live || !e.target.matches(':focus-visible')) return;
      var y = root.getBoundingClientRect().top + scrollY - nav.offsetHeight;
      if (top.contains(e.target)) { if (progress > .05) scrollTo(0, y); } else if (progress < .9) scrollTo(0, y + (root.offsetHeight - H) * .97);
    }
    function start() {
      if (live || !root.isConnected) return; live = true; root.classList.add('adv-on', 'adv-live');
      measure(); progress = target(); draw(progress); words(progress);
      addEventListener('resize', resize); root.addEventListener('focusin', focus);
      watcher = new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; if (!root.isConnected) stop(); else wake(); }); watcher.observe(root);
    }
    function stop() {
      live = running = false; cancelAnimationFrame(raf); if (watcher) watcher.disconnect(); removeEventListener('resize', resize); root.removeEventListener('focusin', focus);
      root.classList.remove('adv-on', 'adv-live', 'adv-tall'); [top, head].concat(notes).forEach(function (n) { n.style.transform = n.style.clipPath = n.style.pointerEvents = ''; });
      if (!root.isConnected && still.removeEventListener) still.removeEventListener('change', change);
    }
    function change() { if (still.matches) stop(); else start(); }
    if (still.addEventListener) still.addEventListener('change', change);
    Promise.all([pic.decode(), document.fonts.load('400 80px Newsreader'), document.fonts.load('italic 400 20px Newsreader')])
      .then(function () { if (!still.matches) start(); }).catch(function () { stop(); });
  }

  window.BLAdvise = mount;
  mount(document.querySelector('.adv'));
})();
