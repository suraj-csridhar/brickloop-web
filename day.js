/* A day in Bengaluru: the homepage hero as a scroll story. The full stop after "address" becomes the sun and crosses
   the ink drawing: commute, mornings, evenings, then through a lit window to The Brickloop Selection.
   Works with day.css and the .day markup in index.html. html.day (set in the page head) turns the long layout on;
   without it, or if anything here fails, the still hero shows. */
(function () {
  'use strict';
  var root = document.documentElement;
  if (!root.classList.contains('day')) return;
  var PAPER = '#ffffff', INK = '#222222', SPOT = '#c6a15b';

  /* ================= SETTINGS: change the journey here =================
     Shots: x = point of the drawing (0-1300) at the centre of the screen, zoom = 1 fills the width,
     floor = point of the drawing (0-867) at the bottom of the screen, push = how far the paper layers part.
     sun = position on screen (0-1) and radius; cap = caption position on screen (0-1). */
  var SHOTS = {
    wide: {
      commute:  { x: 480,  zoom: 1.30, floor: 846, push: .6,  sun: [.405, .27, .058], cap: [.548, .15] },
      mornings: { x: 650,  zoom: 1.03, floor: 846, push: .8,  sun: [.545, .17, .050], cap: [.343, .30] },
      evenings: { x: 830,  zoom: 1.30, floor: 846, push: 1.1, sun: [.47, .47, .066],  cap: [.265, .10] }
    },
    short: {  /* wide laptop windows: sun and cap are points on the drawing, so words stay in the sky between dome and tower;
                 top = point of the drawing at the top of the screen */
      commute:  { x: 580, zoom: 1.12, top: 222, push: .6, sun: [452, 335, .050], cap: [594, 262] },
      mornings: { x: 650, zoom: 1.02, top: 165, push: .8, sun: [775, 246, .036], cap: [594, 318] },
      evenings: { x: 720, zoom: 1.12, top: 205, push: 1,  sun: [745, 432, .042], cap: [594, 236] }
    },
    tall: {  /* phones: zoom = drawing height as a share of the screen height */
      commute:  { x: 352, zoom: .90, floor: 850, push: .4, sun: [.80, .375, .125], cap: [.055, .10] },
      mornings: { x: 780, zoom: .86, floor: 850, push: .6, sun: [.52, .36, .13],   cap: [.055, .10] },
      evenings: { x: 930, zoom: .72, floor: 850, push: .7, sun: [.24, .60, .13],   cap: [.055, .10] }
    }
  };
  var TIME = {               /* when things happen, 0-1 through the scroll */
    dot: [.02, .27], leave: [.11, .225], open: [.13, .29],
    toMorning: [.385, .525], toEvening: [.57, .71], sunset: [.71, .80], windows: [.72, .80],
    enter: [.795, .93], end: [.92, .965],
    caps: [[.27, .31, .39, .42], [.48, .52, .575, .605], [.665, .705, .80, .825]]
  };
  /* ==================================================================== */

  var wrap = document.querySelector('.day-wrap');
  if (!wrap) { root.classList.remove('day'); return; }
  var stage = wrap.querySelector('.day-stage'), canvas = wrap.querySelector('canvas'), front = wrap.querySelector('.edition'),
      figure = wrap.querySelector('.city img'), dot = wrap.querySelector('.dot'), caps = [].slice.call(wrap.querySelectorAll('.day-cap')),
      end = wrap.querySelector('.day-end'), skip = wrap.querySelector('.day-skip'), nav = document.querySelector('.gnav');
  var ctx = null; try { ctx = canvas.getContext && canvas.getContext('2d'); } catch (e) { /* no canvas here */ }
  var still = matchMedia('(prefers-reduced-motion: reduce), (max-height: 480px) and (orientation: landscape)');
  if (!ctx || !window.IntersectionObserver || !document.fonts) { root.classList.remove('day'); return; }

  var IW = 1300, IH = 867, AX = 650, AY = 880;        // drawing size; the point the layers part from
  var WIN = { x0: 961, x1: 996, top: 643, sill: 688 }; // the High Court arch we go through
  var LIT = [[650.5, 671, 667, 702], [756, 781, 659, 697], [835, 861, 654, 694], [1156, 1190, 635, 681], [1210, 1246, 632, 680]];
  var CUT = {
    dome: [[0,530],[150,530],[150,470],[170,400],[205,385],[245,400],[262,340],[325,248],[375,248],[432,340],[455,430],[478,430],[500,396],[530,396],[562,470],[572,520],[572,543],[800,548],[800,867],[0,867]],
    court: [[603,640],[700,625],[846,607],[846,600],[975,537],[1106,581],[1106,590],[1300,574],[1300,867],[603,867]],
    garden: [[0,790],[60,795],[250,812],[360,812],[420,795],[510,800],[600,812],[1080,812],[1180,795],[1300,780],[1300,867],[0,867]],
    tree: [[0,215],[245,215],[245,374],[160,374],[155,468],[100,468],[90,456],[0,468]]
  };
  var img = null, loading = false, layers = [], W = 0, H = 0, dpr = 1, geo = null, shots = null, raf = 0, watcher = null, live = false;
  var progress = 0, lead = 0, last = 0, visible = false, running = false, fresh = true;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t * t * (3 - 2 * t); }
  function span(p, r) { return clamp((p - r[0]) / (r[1] - r[0]), 0, 1); }
  function path(c, pts) { c.beginPath(); pts.forEach(function (q, i) { c[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); c.closePath(); }

  /* ---- Cut the drawing into paper layers, each with a night print and two hatched shadows ---- */
  function sheet(k) { var c = document.createElement('canvas'); c.width = Math.round(IW * k); c.height = Math.round(IH * k); var g = c.getContext('2d'); g.scale(k, k); return { c: c, g: g }; }
  function bake() {
    var k = Math.min(innerWidth, innerHeight) < 600 ? .8 : 1;
    function make(cut, holes, depth, shade) {
      var day = sheet(k), g = day.g;
      if (cut) { g.save(); path(g, cut); g.clip(); }
      g.drawImage(img, 0, 0, IW, IH);
      if (cut) g.restore();
      holes.forEach(function (h) { g.globalCompositeOperation = 'destination-out'; path(g, h); g.fill(); });
      var shape = sheet(k); shape.g.drawImage(day.c, 0, 0, IW, IH);
      g.globalCompositeOperation = 'multiply'; g.fillStyle = PAPER; g.fillRect(0, 0, IW, IH);   // white becomes the page's paper
      g.globalCompositeOperation = 'destination-in'; g.drawImage(shape.c, 0, 0, IW, IH);
      var night = sheet(k); night.g.drawImage(day.c, 0, 0, IW, IH);
      night.g.globalCompositeOperation = 'source-atop'; night.g.fillStyle = 'rgba(20,20,19,.60)'; night.g.fillRect(0, 0, IW, IH);
      var hatch = [0, 1].map(function (side) {
        if (!shade) return null;
        var h = sheet(k), q = h.g; q.strokeStyle = INK; q.lineWidth = 1.25; q.beginPath();
        for (var x = -IH; x < IW; x += 5) { q.moveTo(side ? x : x + IH, 0); q.lineTo(side ? x + IH : x, IH); }
        q.stroke();
        var f = q.createLinearGradient(shade[0], 0, shade[1], 0);
        f.addColorStop(side ? 0 : 1, 'rgba(0,0,0,0)'); f.addColorStop(side ? .35 : .65, 'rgba(0,0,0,.05)'); f.addColorStop(side ? 1 : 0, 'rgba(0,0,0,.85)');
        q.globalCompositeOperation = 'destination-in'; q.fillStyle = f; q.fillRect(0, 0, IW, IH); q.drawImage(day.c, 0, 0, IW, IH);
        return h.c;
      });
      return { day: day.c, night: night.c, hatch: hatch, depth: depth, mid: shade ? (shade[0] + shade[1]) / 2 : 0 };
    }
    var skyOnly = CUT.dome.slice(0, 18).concat([[800, 560], [0, 560]]);
    layers = [
      make(null, [skyOnly, CUT.tree], 0, [965, 1250]),
      make(CUT.dome, [], .05, [150, 575]),
      make(CUT.court, [], .10, [600, 1300]),
      make(CUT.tree, [], .11, null),
      make(CUT.garden, [], .16, null)
    ];
  }

  function measure() {
    root.style.setProperty('--day-top', nav.offsetHeight + 'px');
    W = stage.clientWidth; H = stage.clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    front.style.transform = 'none';
    var s = stage.getBoundingClientRect(), f = figure.getBoundingClientRect(), d = dot.getBoundingClientRect();
    var size = parseFloat(getComputedStyle(dot).fontSize), probe = document.createElement('canvas').getContext('2d');
    probe.font = '400 ' + size + 'px Newsreader';
    var m = probe.measureText('.'), base = document.createElement('span');
    base.style.cssText = 'display:inline-block;width:0;height:0'; dot.appendChild(base);
    var y = base.getBoundingClientRect().bottom; dot.removeChild(base);
    geo = {
      cam: { s: f.width / IW, x: f.left - s.left, y: f.top - s.top },
      dot: { x: d.left - s.left + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2,
             y: y - s.top - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
             r: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 2 }
    };
    var tall = W / H < .8, short = W / H > 1.66, set = SHOTS[tall ? 'tall' : short ? 'short' : 'wide'];
    shots = {};
    Object.keys(set).forEach(function (n) {
      var q = set[n], s0 = tall ? q.zoom * H / IH : q.zoom * W / IW;
      if (!tall && !short) s0 = Math.max(W / IW * 1.01, Math.min(s0, H * q.zoom / 1.30 / 590));   // short, wide screens keep the domes in frame
      var half = W / 2 / s0, cx = clamp(q.x, half, IW - half), floor = short ? Math.min(846, q.top + H / s0) : q.floor;
      shots[n] = { s: s0, x: W / 2 - cx * s0, y: H - floor * s0, push: q.push, sun: { x: q.sun[0] * W, y: q.sun[1] * H, r: q.sun[2] * W } };
    });
    ['commute', 'mornings', 'evenings'].forEach(function (n, i) {
      var c = set[n].cap, q = shots[n], el = caps[i]; el.style.fontSize = '';
      if (!short) { el.style.left = c[0] * 100 + '%'; el.style.top = c[1] * 100 + '%'; return; }
      q.sun.x = q.x + set[n].sun[0] * q.s; q.sun.y = q.y + set[n].sun[1] * q.s;
      el.style.left = q.x + c[0] * q.s + 'px'; el.style.top = q.y + c[1] * q.s + 'px';
      var size = parseFloat(getComputedStyle(el).fontSize); el.style.fontSize = Math.min(size, size * 362 * q.s / el.offsetWidth) + 'px';
    });
    geo.text = caps[2].getBoundingClientRect(); geo.text = { x: geo.text.left - s.left, y: geo.text.top - s.top, w: geo.text.width, h: geo.text.height };
  }

  function mix(a, b, t) {
    var s = a.s * Math.pow(b.s / a.s, t), u = Math.abs(b.s - a.s) < 1e-4 ? t : (s - a.s) / (b.s - a.s);
    return { s: s, x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), push: lerp(a.push || 0, b.push || 0, t) };
  }
  function arch(c, x0, x1, top, bottom) {
    var r = (x1 - x0) / 2; c.beginPath(); c.moveTo(x0, bottom); c.lineTo(x0, top + r); c.arc(x0 + r, top + r, r, Math.PI, 0); c.lineTo(x1, bottom); c.closePath();
  }

  /* Engraver's sky: ruled lines that swell as the light goes and thin out around the sun and the words */
  function sky(night, sun, floor) {
    if (night <= .01) return;
    var gap = Math.max(6, H / 120), step = Math.max(9, W / 130), t = geo.text;
    ctx.fillStyle = INK; ctx.beginPath();
    for (var y = gap; y < floor; y += gap) {
      var up = [], down = [];
      for (var x = 0; x <= W + step; x += step) {
        var d = Math.hypot(x - sun.x, y - sun.y) / (sun.r * 4.2), glow = clamp(d - .3, 0, 1);
        var away = Math.hypot((x - t.x - t.w / 2) / (t.w * .62), (y - t.y - t.h / 2) / (t.h * .85));
        var words = ease(clamp((away - .8) / 1.5, 0, 1));
        var w = gap * .5 * night * glow * (.05 + .95 * words) * (1 - .45 * y / H);
        up.push([x, y - w / 2]); down.push([x, y + w / 2]);
      }
      up.concat(down.reverse()).forEach(function (q, i) { ctx[i ? 'lineTo' : 'moveTo'](q[0], q[1]); });
      ctx.closePath();
    }
    ctx.fill();
  }

  function draw(p) {
    var open = ease(span(p, TIME.open)), a = ease(span(p, TIME.toMorning)), b = ease(span(p, TIME.toEvening)),
        set = ease(span(p, TIME.sunset)), inT = span(p, TIME.enter), into = inT * inT * (2 - inT), night = Math.max(b * .55, 0) + set * .45;

    /* camera */
    var cam = mix(geo.cam, shots.commute, open);
    if (a > 0) cam = mix(shots.commute, shots.mornings, a);
    if (b > 0) cam = mix(shots.mornings, shots.evenings, b);
    var kc = 1 + layers[2].depth * cam.push, wx = AX + ((WIN.x0 + WIN.x1) / 2 - AX) * kc, wy = AY + (673 - AY) * kc;
    if (into > 0) {
      var s1 = Math.max(W / 21, H / 21), s = cam.s * Math.pow(s1 / cam.s, into), g = ease(clamp(into * 1.7, 0, 1));
      var px = lerp(cam.x + wx * cam.s, W / 2, g), py = lerp(cam.y + wy * cam.s, H / 2, g);
      cam = { s: s, x: px - wx * s, y: py - wy * s, push: cam.push };
    }

    /* sun: out of the full stop, along behind the city, then up */
    var tr = span(p, TIME.dot), e = ease(tr), sun = { x: 0, y: 0, r: 0 }, c = shots.commute.sun, d0 = geo.dot, tall = W / H < .8;
    /* first straight along the headline's baseline, clear of the words, then behind the city */
    var x1 = tall ? W * .95 : d0.x + W * .30, y1 = d0.y, x2 = tall ? W * .97 : W * .52, y2 = tall ? H * .30 : H * .72, n = 1 - e;
    sun.x = n * n * n * d0.x + 3 * n * n * e * x1 + 3 * n * e * e * x2 + e * e * e * c.x;
    sun.y = n * n * n * d0.y + 3 * n * n * e * y1 + 3 * n * e * e * y2 + e * e * e * c.y;
    sun.r = lerp(d0.r, c.r, Math.pow(e, 1.4));
    function go(q, t) { sun.x = lerp(sun.x, q.x, t); sun.y = lerp(sun.y, q.y, t); sun.r = lerp(sun.r, q.r, t); }
    go(shots.mornings.sun, a); go(shots.evenings.sun, b);
    sun.y += set * H * .34;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    var covered = into > 0 && (WIN.x1 - WIN.x0) * kc * cam.s > W * 1.55 && 26 * kc * cam.s > H * 1.15;
    if (covered) { ctx.fillStyle = SPOT; ctx.fillRect(0, 0, W, H); return; }
    sky(night, sun, Math.min(H, cam.y + 640 * cam.s));
    ctx.fillStyle = SPOT; ctx.beginPath(); ctx.arc(sun.x, sun.y, sun.r, 0, 7); ctx.fill();

    /* paper layers, back to front */
    var sunX = (sun.x - cam.x) / cam.s, low = clamp(1.1 - a * .55 + b * .5, 0, 1) * open;
    layers.forEach(function (L, i) {
      var k = 1 + L.depth * cam.push, s = cam.s * k, x = cam.x + AX * (1 - k) * cam.s, y = cam.y + AY * (1 - k) * cam.s;
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * x, dpr * y);
      ctx.drawImage(L.day, 0, 0, IW, IH);
      if (L.hatch[0]) {
        var side = clamp((sunX - L.mid) / 330, -1, 1);   // shadow falls on the side away from the sun
        if (side > .02) { ctx.globalAlpha = side * low; ctx.drawImage(L.hatch[0], 0, 0, IW, IH); }
        if (side < -.02) { ctx.globalAlpha = -side * low; ctx.drawImage(L.hatch[1], 0, 0, IW, IH); }
      }
      if (night > .01) { ctx.globalAlpha = night; ctx.drawImage(L.night, 0, 0, IW, IH); }
      ctx.globalAlpha = 1;
      if (i === 2) windows(span(p, TIME.windows), cam.s * k);
    });

    /* soft sides while the drawing still sits on the page */
    if (open < 1) {
      ctx.setTransform(dpr * cam.s, 0, 0, dpr * cam.s, dpr * cam.x, dpr * cam.y); ctx.globalAlpha = 1 - ease(clamp((open - .72) / .28, 0, 1));
      var soften = function (solid, clear) {
        [[-150, 130], [IW + 150, IW - 130]].forEach(function (q) {
          var f = ctx.createLinearGradient(q[0], 0, q[1], 0); f.addColorStop(0, solid); f.addColorStop(.56, solid); f.addColorStop(1, clear);
          ctx.fillStyle = f; ctx.fillRect(Math.min(q[0], q[1]), 60, 280, IH);
        });
      };
      soften(PAPER, 'rgba(255,255,255,0)');
      ctx.save(); ctx.beginPath(); ctx.arc((sun.x - cam.x) / cam.s, (sun.y - cam.y) / cam.s, sun.r / cam.s, 0, 7); ctx.clip();
      soften(SPOT, 'rgba(198,161,91,0)'); ctx.restore();     // the edge fades the drawing, never the sun
      ctx.globalAlpha = 1;
    }
  }

  function windows(t, s) {
    if (t <= 0) return;
    ctx.fillStyle = SPOT;
    LIT.forEach(function (w, i) { ctx.globalAlpha = clamp(t * 7 - i, 0, 1) * .94; arch(ctx, w[0], w[1], w[2], w[3]); ctx.fill(); });
    var on = clamp(t * 7 - 5.6, 0, 1);
    /* close up, redraw the stone arch as crisp line work so it never looks like an enlarged photo */
    var near = clamp((s - 3.2) / 3.5, 0, 1), cx = (WIN.x0 + WIN.x1) / 2, r = (WIN.x1 - WIN.x0) / 2, cy = WIN.top + r, o = r + 7;
    if (near > 0) {
      ctx.globalAlpha = near; ctx.fillStyle = '#1d1d1b'; ctx.fillRect(cx - 230, cy - 200, 460, 400);
      ctx.strokeStyle = 'rgba(255,255,255,.30)'; ctx.lineWidth = .16; ctx.beginPath();      // the brick wall, as line work
      for (var row = 0, by = cy - 60; by < cy + 90; by += 2.6, row++) {
        ctx.moveTo(cx - 170, by); ctx.lineTo(cx + 170, by);
        for (var bx = cx - 170 + (row % 2) * 3.6; bx < cx + 170; bx += 7.2) { ctx.moveTo(bx, by); ctx.lineTo(bx, by + 2.6); }
      }
      ctx.stroke();
      ctx.fillStyle = PAPER; ctx.strokeStyle = INK; ctx.lineWidth = .34;
      ctx.fillRect(cx - o - 2.5, WIN.sill, 2 * o + 5, 3.4); ctx.strokeRect(cx - o - 2.5, WIN.sill, 2 * o + 5, 3.4);
      ctx.beginPath(); ctx.moveTo(cx - o, WIN.sill); ctx.lineTo(cx - o, cy); ctx.arc(cx, cy, o, Math.PI, 0); ctx.lineTo(cx + o, WIN.sill); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      for (var i = 0; i <= 13; i++) { var a = Math.PI + Math.PI * i / 13; ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.lineTo(cx + Math.cos(a) * o, cy + Math.sin(a) * o); }
      for (var y = cy + 5.5; y < WIN.sill; y += 5.5) { ctx.moveTo(cx - o, y); ctx.lineTo(cx - r, y); ctx.moveTo(cx + r, y); ctx.lineTo(cx + o, y); }
      ctx.stroke();
      ctx.lineWidth = .12; ctx.beginPath();     // engraver's shading on the right-hand stones
      for (y = cy + .8; y < WIN.sill; y += .8) { ctx.moveTo(cx + r + 3, y); ctx.lineTo(cx + o, y - .5); ctx.moveTo(cx - r - 1.8, y); ctx.lineTo(cx - r, y - .3); }
      ctx.stroke(); ctx.fillStyle = SPOT;
    }
    ctx.globalAlpha = on; arch(ctx, WIN.x0, WIN.x1, WIN.top, WIN.sill); ctx.fill();
    if (near > 0) { ctx.globalAlpha = near; ctx.lineWidth = .34; ctx.stroke(); }
    ctx.globalAlpha = 1;
  }

  function show(el, on) { var v = on ? 'visible' : 'hidden'; if (el.style.visibility !== v) el.style.visibility = v; }
  function words(p) {
    front.style.transform = 'translate3d(0,' + (-ease(span(p, TIME.leave)) * H * 1.02).toFixed(1) + 'px,0)';
    caps.forEach(function (el, i) {
      var t = TIME.caps[i], on = p > t[0] && p < t[3]; show(el, on); if (!on) return;
      [].forEach.call(el.querySelectorAll('i'), function (n, j) {
        var y = (1 - ease(clamp(span(p, [t[0], t[1]]) * 1.3 - j * .3, 0, 1))) * 125 - ease(span(p, [t[2], t[3]])) * 125;
        n.style.transform = 'translate3d(0,' + y.toFixed(1) + '%,0)';
      });
    });
    var e = span(p, TIME.end); show(end, e > 0);
    [].forEach.call(end.querySelectorAll('i'), function (n, j) { n.style.transform = 'translate3d(0,' + ((1 - ease(clamp(e * 1.4 - j * .4, 0, 1))) * 120).toFixed(1) + '%,0)'; });
    [].forEach.call(end.querySelectorAll('p,a'), function (n) { n.style.clipPath = e >= 1 ? 'none' : 'inset(-6px ' + (100 - 100 * ease(clamp(e * 2 - 1, 0, 1))).toFixed(1) + '% -6px -6px)'; });
    show(skip, p < .86);   // 1 Jan 2027: the way to the homes shows from the start
  }

  function target() { var r = wrap.getBoundingClientRect(); return clamp((nav.offsetHeight - r.top) / Math.max(1, r.height - H), 0, 1); }
  function frame(now) {
    if (!visible || !live) { running = false; return; }     // off screen: stop completely
    var t = target(), dt = clamp((now - last) / 1000, 0, .05); last = now;
    var was = progress;
    /* Two easings in a row: the picture gathers speed and settles gently, even when a mouse wheel moves the page in jumps */
    var k = 1 - Math.exp(-8 * dt);
    lead = fresh ? t : lead + (t - lead) * k; progress = fresh ? t : progress + (lead - progress) * k;
    if (Math.abs(t - progress) < .00005 && Math.abs(t - lead) < .00005) progress = lead = t;
    if (fresh || progress !== was) { draw(progress); words(progress); }
    fresh = false; raf = requestAnimationFrame(frame);
  }
  function sized() { return stage.clientWidth === W && stage.clientHeight === H; }
  function wake() {
    if (!visible || !live || running || !stage.clientWidth) return;
    if (!sized()) measure();
    running = fresh = true; last = performance.now(); raf = requestAnimationFrame(frame);
  }
  function resize() { if (live && stage.clientWidth && !sized()) { measure(); fresh = true; } }
  /* Tabbing back to the hero's links brings the hero back into view */
  function focus(e) { if (live && progress > .05 && e.target.matches(':focus-visible')) scrollTo(0, wrap.getBoundingClientRect().top + scrollY - nav.offsetHeight); }
  /* Buyers who ask for the homes go straight there, not through the whole story at speed */
  function straight(e) {
    var a = e.target.closest('[data-to="discover"]'), to = document.getElementById('discover'), h = document.getElementById('sel-h');
    if (!a || !to || !live) return;
    e.preventDefault(); e.stopPropagation(); to.scrollIntoView({ behavior: 'auto' }); if (h) h.focus({ preventScroll: true });
  }

  /* The full drawing is only fetched once the homepage is on screen, so shared links to other pages do not pay for it */
  function load() {
    if (loading || live) return; loading = true;
    img = new Image(); img.src = 'bengaluru.webp?v=landmarks';
    Promise.all([img.decode(), document.fonts.load('400 80px Newsreader'), document.fonts.load('italic 400 80px Newsreader')])
      .then(function () { loading = false; if (!still.matches) start(); }).catch(function () { loading = false; stop(); });
  }
  function start() {
    if (live) return;
    root.classList.add('day'); if (!layers.length) bake();
    live = true;
    root.classList.add('day-live');     // before measuring: the captions need their real size
    if (stage.clientWidth) { measure(); draw(progress = target()); words(progress); }
    addEventListener('resize', resize); front.addEventListener('focusin', focus); wrap.addEventListener('click', straight);
    wake();
  }
  function stop() {   // back to the still hero
    live = running = false; cancelAnimationFrame(raf);
    removeEventListener('resize', resize); front.removeEventListener('focusin', focus); wrap.removeEventListener('click', straight);
    root.classList.remove('day', 'day-live'); front.style.transform = ''; layers = []; W = H = 0;
    caps.concat([end, skip]).forEach(function (n) { n.style.visibility = ''; });
  }
  watcher = new IntersectionObserver(function (es) {
    visible = es[es.length - 1].isIntersecting;
    if (visible && !live && !still.matches) load(); else wake();
  });
  watcher.observe(wrap);
  if (still.addEventListener) still.addEventListener('change', function () { if (still.matches) stop(); else if (img) start(); else { root.classList.add('day'); load(); } });
})();
