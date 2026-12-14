/* Brickloop prototype: illustrated plates, poster style.
   Drawn shapes only. They are illustrations, not photographs, and depict no real or listed project.
   Colours come from a palette class on the container: .gold (golden hour), .dawn (morning), .dusk (evening). */
window.Plates = (() => {
  let uid = 0;
  const f = n => Math.round(n * 10) / 10;
  const r = (x, y, w, h, c, ex = '') => `<rect class="${c}" x="${f(x)}" y="${f(y)}" width="${f(Math.max(0, w))}" height="${f(Math.max(0, h))}"${ex}/>`;
  const p = (d, c) => `<path class="${c}" d="${d}"/>`;
  const e = (cx, cy, rx, ry, c) => `<ellipse class="${c}" cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}"/>`;
  const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* ---------- Atmosphere ---------- */
  const sky = (w, hz) => {
    const t = [0, 0.32, 0.52, 0.67, 0.79, 0.88, 0.95];
    return t.map((v, i) => r(0, hz * v, w, hz * (1 - v) + 4, 's' + i)).join('');
  };
  const sun = (cx, cy, rr) => `<g class="sunset">${e(cx, cy, rr * 2.6, rr * 2.6, 'halo h3')}${e(cx, cy, rr * 1.8, rr * 1.8, 'halo h2')}${e(cx, cy, rr * 1.3, rr * 1.3, 'halo h1')}${e(cx, cy, rr, rr, 'sun')}</g>`;
  const clouds = (w, y, seed = 3, n = 4) => {
    const R = rng(seed); let s = '';
    for (let i = 0; i < n; i++) {
      const cw = w * (0.12 + R() * 0.16), cx = R() * w, cy = y + R() * y * 0.9, ch = 6 + R() * 8;
      s += `<rect class="cloud" x="${f(cx)}" y="${f(cy)}" width="${f(cw)}" height="${f(ch)}" rx="${f(ch / 2)}"/>` + `<rect class="cloud" x="${f(cx + cw * 0.2)}" y="${f(cy - ch * 0.8)}" width="${f(cw * 0.45)}" height="${f(ch)}" rx="${f(ch / 2)}"/>`;
    }
    return `<g class="drift">${s}</g>`;
  };
  const birds = (x, y, s = 1) => [0, 1, 2].map(i => `<path class="bird" d="M${f(x + i * 18 * s)} ${f(y + (i % 2) * 8 * s)} q${f(5 * s)} ${f(-5 * s)} ${f(9 * s)} 0 q${f(4 * s)} ${f(-5 * s)} ${f(9 * s)} 0"/>`).join('');
  const hills = (w, hz, seed = 5) => {
    const R = rng(seed); let d = `M0 ${hz}`;
    for (let x = 0; x <= w; x += w / 8) d += ` Q${f(x + w / 16)} ${f(hz - 18 - R() * 46)} ${f(x + w / 8)} ${f(hz - R() * 10)}`;
    return p(d + ` L${w} ${hz + 4} L0 ${hz + 4}Z`, 'hill');
  };
  const farCity = (w, hz, seed = 9, scale = 1) => {
    const R = rng(seed); let s = '', x = -10;
    while (x < w) {
      const bw = (18 + R() * 34) * scale, bh = (30 + R() * 110) * scale;
      s += r(x, hz - bh, bw, bh + 4, 'far');
      for (let yy = hz - bh + 8 * scale; yy < hz - 6; yy += 9 * scale) for (let xx = x + 4 * scale; xx < x + bw - 6 * scale; xx += 8 * scale) if (R() < 0.12) s += r(xx, yy, 3 * scale, 3 * scale, 'farw');
      x += bw + (4 + R() * 16) * scale;
    }
    return s;
  };
  const treeLine = (w, y, seed = 4, s = 1) => {
    const R = rng(seed); let g = '';
    for (let x = -20; x < w + 20; x += (26 + R() * 30) * s) g += e(x, y - 6 * s, (22 + R() * 26) * s, (9 + R() * 9) * s, 'mid');
    return g + r(0, y - 4 * s, w, 8 * s, 'mid');
  };
  const ground = (w, h, gy) => r(0, gy, w, h - gy, 'grd') + r(0, gy, w, 3, 'path');
  const street = (w, y, s = 1) => {
    let g = r(0, y, w, 22 * s, 'road') + r(0, y - 6 * s, w, 6 * s, 'path');
    for (let x = 10; x < w; x += 46 * s) g += r(x, y + 10 * s, 22 * s, 2 * s, 'lane');
    return g;
  };
  const grain = (w, h) => {
    const id = 'gr' + (++uid);
    return `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" result="n"/><feColorMatrix in="n" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 -0.35"/></filter><rect class="grain" width="${w}" height="${h}" filter="url(#${id})"/>`;
  };

  /* ---------- Small life ---------- */
  const person = (x, y, s = 1, k = 0) => `<g class="ink">${e(x, y - 17 * s, 2.6 * s, 2.6 * s, 'ink')}${p(`M${f(x - 3 * s)} ${f(y - 14 * s)} L${f(x + 3 * s)} ${f(y - 14 * s)} L${f(x + 3.5 * s)} ${f(y - 6 * s)} L${f(x + (k ? 3 : 1.5) * s)} ${f(y)} L${f(x + 0.5 * s)} ${f(y)} L${f(x)} ${f(y - 5 * s)} L${f(x - 1 * s)} ${f(y)} L${f(x - 2.5 * s)} ${f(y)} L${f(x - 3.5 * s)} ${f(y - 6 * s)}Z`, 'ink')}</g>`;
  const car = (x, y, s = 1, c = 'ink') => p(`M${f(x)} ${f(y - 4 * s)} L${f(x + 6 * s)} ${f(y - 11 * s)} L${f(x + 26 * s)} ${f(y - 11 * s)} L${f(x + 33 * s)} ${f(y - 5 * s)} L${f(x + 40 * s)} ${f(y - 4 * s)} L${f(x + 40 * s)} ${f(y)} L${f(x)} ${f(y)}Z`, c) + r(x + 8 * s, y - 9.5 * s, 8 * s, 4.5 * s, 'carw') + r(x + 18 * s, y - 9.5 * s, 8 * s, 4.5 * s, 'carw') + e(x + 9 * s, y, 3.4 * s, 3.4 * s, 'ink') + e(x + 31 * s, y, 3.4 * s, 3.4 * s, 'ink') + r(x + 37 * s, y - 4 * s, 3 * s, 2 * s, 'tail');
  const lamp = (x, y, s = 1) => e(x + 7 * s, y - 52 * s, 16 * s, 16 * s, 'glow') + r(x, y - 54 * s, 1.6 * s, 54 * s, 'ink') + r(x, y - 54 * s, 10 * s, 1.6 * s, 'ink') + r(x + 6 * s, y - 53 * s, 4 * s, 3 * s, 'bulb');

  /* ---------- Trees ---------- */
  function raintree(x, y, s = 1, flip = 0) {
    const k = flip ? -1 : 1, X = dx => f(x + dx * s * k), Y = dy => f(y + dy * s);
    const t = `<path class="trunk" d="M${X(-6)} ${Y(0)} C${X(-4)} ${Y(-30)} ${X(-14)} ${Y(-50)} ${X(-30)} ${Y(-68)} L${X(-24)} ${Y(-70)} C${X(-8)} ${Y(-56)} ${X(0)} ${Y(-44)} ${X(4)} ${Y(-60)} C${X(10)} ${Y(-74)} ${X(24)} ${Y(-80)} ${X(40)} ${Y(-84)} L${X(42)} ${Y(-80)} C${X(22)} ${Y(-70)} ${X(12)} ${Y(-54)} ${X(8)} ${Y(-30)} C${X(6)} ${Y(-16)} ${X(7)} ${Y(-6)} ${X(9)} ${Y(0)}Z"/>`;
    const L = [[-70, -82, 46, 20], [-26, -98, 54, 26], [28, -96, 56, 24], [76, -82, 40, 18], [-42, -74, 44, 15], [30, -74, 50, 15], [0, -110, 36, 16]];
    const back = L.map(([dx, dy, a, b]) => e(x + dx * s * k, y + (dy - 5) * s, a * s, b * s, 'leaf2')).join('');
    const mid = L.map(([dx, dy, a, b]) => e(x + (dx + 4) * s * k, y + (dy + 2) * s, a * 0.86 * s, b * 0.7 * s, 'leaf')).join('');
    const hi = L.slice(0, 5).map(([dx, dy, a, b]) => e(x + (dx - 6) * s * k, y + (dy - 9) * s, a * 0.5 * s, b * 0.32 * s, 'leaf3')).join('');
    return `<g>${t}${back}${mid}${hi}</g>`;
  }
  function palm(x, y, s = 1) {
    let fr = '';
    for (let i = 0; i < 9; i++) {
      const a = (-170 + i * 20) * Math.PI / 180, L = 40 * s, tx = x, ty = y - 104 * s;
      const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.55 + 14 * s;
      fr += `<path class="leaf" d="M${f(tx)} ${f(ty)} Q${f((tx + ex) / 2)} ${f(ty - 14 * s)} ${f(ex)} ${f(ey)} Q${f((tx + ex) / 2)} ${f(ty - 4 * s)} ${f(tx)} ${f(ty + 3 * s)}Z"/>`;
    }
    return `<path class="trunk" d="M${f(x - 2.5 * s)} ${f(y)} Q${f(x + 6 * s)} ${f(y - 56 * s)} ${f(x - 1 * s)} ${f(y - 104 * s)} L${f(x + 2 * s)} ${f(y - 104 * s)} Q${f(x + 9 * s)} ${f(y - 56 * s)} ${f(x + 3 * s)} ${f(y)}Z"/>` + fr;
  }
  const hedge = (x, y, w, s = 1) => { let g = ''; for (let i = 0; i < w; i += 14 * s) g += e(x + i, y - 5 * s, 10 * s, 7 * s, i % 28 ? 'leaf' : 'leaf2'); return g; };

  /* ---------- Buildings ---------- */
  function tower(x, y, w, h, fl, o = {}) {
    const R = rng(o.seed || 7), d = w * 0.2, id = 'tc' + (++uid), lobby = Math.min(h * 0.07, 40), fh = (h - lobby) / fl;
    let s = `<clipPath id="${id}"><rect x="${f(x)}" y="${f(y - h)}" width="${f(w)}" height="${f(h)}"/></clipPath>`;
    s += p(`M${f(x + w)} ${f(y - h)} L${f(x + w + d)} ${f(y - h + d * 0.4)} L${f(x + w + d)} ${f(y)} L${f(x + w)} ${f(y)}Z`, 'shd');
    for (let i = 0; i < fl; i++) s += r(x + w, y - h + i * fh + fh * 0.82, d, fh * 0.1, 'sline');
    s += r(x, y - h, w, h, 'lit');
    const cols = Math.max(3, Math.round(w / 20)), cw = w / cols;
    let face = '';
    for (let i = 0; i < fl; i++) {
      const fy = y - h + i * fh;
      face += r(x, fy + fh * 0.16, w, fh * 0.66, 'glass');
      for (let c = 0; c < cols; c++) if (R() < (o.lit ?? 0.3)) face += r(x + c * cw + 1.2, fy + fh * 0.18, cw - 2.4, fh * 0.62, 'acc-win');
      for (let c = 1; c < cols; c++) face += r(x + c * cw - 0.6, fy + fh * 0.16, 1.2, fh * 0.66, 'mull');
      face += r(x - w * 0.03, fy + fh * 0.58, w * 1.06, fh * 0.24, 'grail');
      face += r(x - w * 0.04, fy + fh * 0.82, w * 1.08, Math.max(2, fh * 0.14), 'slab');
      if (o.garden && i % 3 === 1) face += e(x + w * (R() < 0.5 ? 0.12 : 0.88), fy + fh * 0.8, w * 0.08, fh * 0.22, 'leaf');
    }
    face += `<g clip-path="url(#${id})">${p(`M${f(x - w)} ${f(y - h * 0.15)} L${f(x + w * 0.35)} ${f(y - h)} L${f(x + w * 0.62)} ${f(y - h)} L${f(x - w * 0.6)} ${f(y - h * 0.05)}Z`, 'refl')}${p(`M${f(x + w * 0.2)} ${f(y)} L${f(x + w * 1.4)} ${f(y - h * 0.8)} L${f(x + w * 1.5)} ${f(y - h * 0.7)} L${f(x + w * 0.35)} ${f(y)}Z`, 'refl')}</g>`;
    s += face + r(x, y - lobby, w, lobby, 'lobby') + r(x + w * 0.38, y - lobby * 0.8, w * 0.24, lobby * 0.8, 'acc-win');
    if (o.crown) {
      s += r(x + w * 0.1, y - h - 14, w * 0.8, 14, 'shd') + r(x + w * 0.05, y - h - 18, w * 0.9, 4, 'slab');
      for (let i = 0; i < 6; i++) s += r(x + w * 0.12 + i * w * 0.15, y - h - 14, 2, 14, 'slab');
      s += e(x + w * 0.2, y - h - 4, w * 0.1, 7, 'leaf') + e(x + w * 0.78, y - h - 5, w * 0.12, 8, 'leaf2');
    }
    return `<g>${s}</g>`;
  }
  function villa(x, y, s = 1) {
    const S = v => v * s;
    let g = '';
    g += r(x - S(130), y - S(40), S(90), S(40), 'stone');
    for (let i = 1; i < 5; i++) g += r(x - S(130), y - S(40) + i * S(8), S(90), S(1.4), 'hatch');
    g += r(x, y - S(76), S(200), S(76), 'lit');
    g += r(x + S(10), y - S(66), S(120), S(62), 'glass') + r(x + S(14), y - S(62), S(50), S(58), 'acc-win') + r(x + S(70), y - S(62), S(56), S(58), 'acc-win');
    g += r(x + S(66), y - S(66), S(2), S(62), 'mull') + r(x + S(140), y - S(66), S(50), S(66), 'stone');
    for (let i = 1; i < 8; i++) g += r(x + S(140), y - S(66) + i * S(8), S(50), S(1.4), 'hatch');
    g += p(`M${f(x + S(200))} ${f(y - S(76))} L${f(x + S(226))} ${f(y - S(66))} L${f(x + S(226))} ${f(y)} L${f(x + S(200))} ${f(y)}Z`, 'shd');
    g += r(x + S(50), y - S(140), S(190), S(60), 'lit') + r(x + S(62), y - S(130), S(110), S(42), 'glass') + r(x + S(66), y - S(126), S(46), S(34), 'acc-win');
    g += r(x + S(112), y - S(130), S(1.6), S(42), 'mull') + r(x + S(62), y - S(104), S(110), S(14), 'grail');
    g += r(x + S(36), y - S(148), S(222), S(8), 'slab') + r(x - S(10), y - S(84), S(216), S(8), 'slab');
    for (let i = 0; i < 7; i++) g += r(x - S(118) + i * S(12), y - S(84), S(3), S(44), 'slab');
    g += r(x - S(122), y - S(86), S(84), S(4), 'slab');
    g += r(x - S(20), y + S(4), S(250), S(14), 'water');
    for (let i = 0; i < 4; i++) g += r(x + i * S(60), y + S(9) + (i % 2) * S(3), S(30), S(1.4), 'wline');
    g += e(x + S(196), y - S(150), S(26), S(9), 'leaf') + e(x + S(226), y - S(152), S(18), S(7), 'leaf2');
    g += person(x + S(30), y, s * 1.1) + person(x + S(42), y, s, 1);
    return g;
  }
  function rowvillas(x, y, n = 4, s = 1) {
    const S = v => v * s; let g = '';
    for (let i = 0; i < n; i++) {
      const ux = x + i * S(84);
      g += r(ux, y - S(112), S(80), S(112), 'lit');
      g += p(`M${f(ux - S(6))} ${f(y - S(112))} L${f(ux + S(40))} ${f(y - S(146))} L${f(ux + S(86))} ${f(y - S(112))}Z`, i % 2 ? 'shd' : 'slab');
      g += r(ux + S(10), y - S(98), S(26), S(34), 'glass') + r(ux + S(44), y - S(98), S(26), S(34), 'glass');
      if (i % 2 === 0) g += r(ux + S(12), y - S(96), S(22), S(30), 'acc-win');
      if (i === 1 || i === 3) g += r(ux + S(46), y - S(96), S(22), S(30), 'acc-win');
      g += r(ux, y - S(58), S(80), S(5), 'slab') + r(ux + S(8), y - S(52), S(64), S(10), 'grail');
      g += r(ux + S(28), y - S(44), S(24), S(44), 'glass') + r(ux + S(30), y - S(42), S(20), S(42), 'acc-win');
      g += hedge(ux + S(4), y, S(18), s * 0.8) + hedge(ux + S(60), y, S(18), s * 0.8);
    }
    g += p(`M${f(x + n * S(84) - S(4))} ${f(y - S(112))} L${f(x + n * S(84) + S(16))} ${f(y - S(104))} L${f(x + n * S(84) + S(16))} ${f(y)} L${f(x + n * S(84) - S(4))} ${f(y)}Z`, 'shd');
    return g + car(x + S(90), y + S(16), s * 1.1) + person(x + S(200), y + S(4), s);
  }
  function villament(x, y, s = 1) {
    const S = v => v * s; let g = '';
    [[0, 0, 260], [34, 72, 200], [70, 144, 130]].forEach(([dx, dy, w], i) => {
      g += r(x + S(dx), y - S(dy + 72), S(w), S(72), 'lit') + r(x + S(dx + 12), y - S(dy + 60), S(w - 70), S(48), 'glass');
      g += r(x + S(dx + 16), y - S(dy + 56), S((w - 78) * 0.45), S(40), 'acc-win');
      if (i !== 1) g += r(x + S(dx + 16 + (w - 78) * 0.5), y - S(dy + 56), S((w - 78) * 0.45), S(40), 'acc-win');
      g += r(x + S(dx + 12), y - S(dy + 26), S(w - 70), S(10), 'grail') + r(x + S(dx - 8), y - S(dy + 72), S(w + 16), S(6), 'slab');
      g += hedge(x + S(dx + w - 46), y - S(dy + 72), S(40), s * 0.8);
      g += r(x + S(dx + w - 50), y - S(dy + 66), S(40), S(66), 'stone');
    });
    g += p(`M${f(x + S(260))} ${f(y - S(72))} L${f(x + S(282))} ${f(y - S(64))} L${f(x + S(282))} ${f(y)} L${f(x + S(260))} ${f(y)}Z`, 'shd');
    return g + person(x + S(120), y, s) + person(x + S(134), y - S(144), s * 0.9, 1);
  }
  function plots(x, y, s = 1) {
    const S = v => v * s, sk = (px, py) => `${f(x + S(px + py * 0.62))},${f(y - S(py * 0.4))}`; let g = '';
    for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
      const px = i * 56 + (i > 3 ? 22 : 0), py = j * 50 + (j > 1 ? 22 : 0);
      g += `<polygon class="${(i * 3 + j) % 7 === 0 ? 'acc-fill' : (i + j) % 2 ? 'plot' : 'plot2'}" points="${sk(px, py)} ${sk(px + 50, py)} ${sk(px + 50, py + 44)} ${sk(px, py + 44)}"/>`;
      g += `<polygon class="peg" points="${sk(px, py)} ${sk(px + 3, py)} ${sk(px + 3, py + 3)} ${sk(px, py + 3)}"/>`;
    }
    g += `<polygon class="road" points="${sk(222, -20)} ${sk(244, -20)} ${sk(244, 300)} ${sk(222, 300)}"/><polygon class="road" points="${sk(-20, 100)} ${sk(430, 100)} ${sk(430, 122)} ${sk(-20, 122)}"/>`;
    for (let i = 0; i < 12; i++) g += `<polygon class="lane" points="${sk(i * 36, 110)} ${sk(i * 36 + 16, 110)} ${sk(i * 36 + 16, 112)} ${sk(i * 36, 112)}"/>`;
    for (let i = 0; i < 11; i++) { const [cx, cy] = sk(i * 40 + 6, 96).split(',').map(Number); g += e(cx, cy - S(8), S(8), S(8), 'leaf') + e(cx - S(2), cy - S(11), S(4), S(3), 'leaf3'); }
    for (let i = 0; i < 8; i++) { const [cx, cy] = sk(216, i * 36).split(',').map(Number); g += e(cx, cy - S(8), S(7), S(7), 'leaf2'); }
    const [gx, gy] = sk(222, -18).split(',').map(Number);
    g += r(gx - S(6), gy - S(46), S(5), S(46), 'slab') + r(gx + S(26), gy - S(46), S(5), S(46), 'slab') + r(gx - S(8), gy - S(50), S(42), S(6), 'slab');
    return g;
  }
  function metro(w, y, s = 1) {
    let g = r(0, y - 10 * s, w, 10 * s, 'slab2');
    for (let x = 30; x < w; x += 140 * s) g += r(x, y, 12 * s, 90 * s, 'pier') + p(`M${f(x - 16 * s)} ${f(y)} L${f(x + 28 * s)} ${f(y)} L${f(x + 16 * s)} ${f(y + 12 * s)} L${f(x - 4 * s)} ${f(y + 12 * s)}Z`, 'pier');
    const tx = w * 0.3; g += r(tx, y - 30 * s, 300 * s, 20 * s, 'train');
    for (let i = 0; i < 18; i++) g += r(tx + 8 * s + i * 16 * s, y - 26 * s, 9 * s, 7 * s, 'acc-win');
    return g + r(tx, y - 13 * s, 300 * s, 3 * s, 'lane');
  }
  function crane(x, y, h, s = 1) {
    let g = r(x, y - h, 8 * s, h, 'crane');
    for (let yy = y - h + 10; yy < y; yy += 16 * s) g += p(`M${f(x)} ${f(yy)} L${f(x + 8 * s)} ${f(yy + 12 * s)}`, 'craneL');
    return g + r(x - 90 * s, y - h, 230 * s, 6 * s, 'crane') + r(x - 86 * s, y - h + 6 * s, 20 * s, 14 * s, 'crane') + r(x + 110 * s, y - h + 6 * s, 1.5 * s, 80 * s, 'crane') + r(x + 104 * s, y - h + 86 * s, 14 * s, 8 * s, 'acc-fill') + r(x + 2 * s, y - h - 20 * s, 4 * s, 20 * s, 'crane');
  }

  const svg = (w, h, inner, label) => `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${label}"><title>${label}</title>${inner}${grain(w, h)}</svg>`;
  const backdrop = (w, h, hz, o = {}) => sky(w, hz) + clouds(w, hz * 0.14, o.seed || 3, o.clouds ?? 4) + (o.sun === false ? '' : sun(o.sx ?? w * 0.74, o.sy ?? hz * 0.42, o.sr ?? Math.min(w, h) * 0.06)) + birds(w * 0.22, hz * 0.3, Math.min(w, h) / 600) + hills(w, hz, o.seed || 5) + farCity(w, hz + 2, (o.seed || 9) + 2, o.fc || Math.min(w, h) / 520) + r(0, hz + 4, w, h - hz, 'lawn') + treeLine(w, hz + 6, o.seed || 4, Math.min(w, h) / 600);

  const T = (label) => `Illustration of ${label}. A drawing, not a photograph.`;
  const scenes = {
    apartment: (w = 800, h = 960) => { const g = h * 0.86; return svg(w, h, backdrop(w, h, h * 0.6, { sx: w * 0.78, sy: h * 0.2 }) + ground(w, h, g) + tower(w * 0.16, g, w * 0.3, h * 0.66, 18, { crown: 1, garden: 1, seed: 3 }) + tower(w * 0.56, g, w * 0.2, h * 0.44, 12, { seed: 11 }) + street(w, g + h * 0.04, h / 600) + lamp(w * 0.1, g + 2, h / 700) + lamp(w * 0.52, g + 2, h / 700) + car(w * 0.62, g + h * 0.07, h / 520) + person(w * 0.48, g, h / 620) + raintree(w * 0.92, g + 8, h / 420, 1), T('an apartment tower with balconies and a rain tree')); },
    villa: (w = 800, h = 600) => { const g = h * 0.8; return svg(w, h, backdrop(w, h, h * 0.62, { sx: w * 0.2, sy: h * 0.26, seed: 6 }) + ground(w, h, g) + villa(w * 0.34, g, h / 380) + raintree(w * 0.92, g + 6, h / 330, 1) + palm(w * 0.06, g + 4, h / 360), T('a contemporary villa with a pool and pergola')); },
    rowvilla: (w = 800, h = 620) => { const g = h * 0.78; return svg(w, h, backdrop(w, h, h * 0.6, { sx: w * 0.82, sy: h * 0.24, seed: 13 }) + ground(w, h, g) + rowvillas(w * 0.1, g, 4, h / 420) + street(w, g + h * 0.1, h / 500) + palm(w * 0.94, g + 4, h / 380), T('a terrace of row villas with gardens')); },
    villament: (w = 800, h = 660) => { const g = h * 0.82; return svg(w, h, backdrop(w, h, h * 0.58, { sx: w * 0.8, sy: h * 0.2, seed: 21 }) + ground(w, h, g) + villament(w * 0.18, g, h / 420) + raintree(w * 0.07, g + 6, h / 420), T('stepped villament homes with terrace gardens')); },
    plot: (w = 800, h = 600) => svg(w, h, backdrop(w, h, h * 0.4, { sx: w * 0.8, sy: h * 0.18, seed: 17, clouds: 3 }) + r(0, h * 0.4, w, h * 0.6, 'grd') + plots(w * 0.02, h * 0.98, h / 330) + raintree(w * 0.9, h * 0.44, h / 700) + raintree(w * 0.1, h * 0.43, h / 800, 1), T('a plotted layout with internal roads and young trees')),
    launch: (w = 800, h = 900) => { const g = h * 0.86; return svg(w, h, backdrop(w, h, h * 0.6, { sx: w * 0.2, sy: h * 0.22, seed: 27 }) + ground(w, h, g) + tower(w * 0.22, g, w * 0.32, h * 0.5, 13, { crown: 0, seed: 5, lit: 0.12 }) + r(w * 0.22, g - h * 0.62, w * 0.32, h * 0.12, 'net') + crane(w * 0.68, g, h * 0.72, h / 700) + street(w, g + h * 0.04, h / 600) + person(w * 0.6, g, h / 600), T('a new tower under construction with a crane')); },
    ready: (w = 800, h = 720) => { const g = h * 0.82; return svg(w, h, backdrop(w, h, h * 0.58, { sx: w * 0.86, sy: h * 0.24, seed: 31 }) + ground(w, h, g) + tower(w * 0.06, g, w * 0.2, h * 0.42, 11, { garden: 1, seed: 2 }) + tower(w * 0.36, g, w * 0.22, h * 0.52, 13, { crown: 1, seed: 8 }) + tower(w * 0.68, g, w * 0.18, h * 0.36, 9, { seed: 4 }) + raintree(w * 0.3, g + 6, h / 520) + raintree(w * 0.64, g + 8, h / 560, 1) + person(w * 0.5, g + 4, h / 560) + person(w * 0.53, g + 4, h / 600, 1), T('a finished community of mid-rise towers among trees')); },
    city: (w = 1600, h = 720) => { const g = h * 0.86, k = h / 720; return svg(w, h, backdrop(w, h, h * 0.62, { sx: w * 0.72, sy: h * 0.28, sr: h * 0.07 }) + metro(w, h * 0.66, k) + ground(w, h, g) + tower(w * 0.5, g, w * 0.08, h * 0.56, 18, { crown: 1, garden: 1, seed: 3 }) + tower(w * 0.6, g, w * 0.065, h * 0.42, 14, { seed: 9 }) + tower(w * 0.78, g, w * 0.055, h * 0.34, 11, { seed: 12 }) + villa(w * 0.24, g, k * 1.2) + street(w, g + 8 * k, k * 1.2) + car(w * 0.62, g + 30 * k, k * 1.3) + car(w * 0.36, g + 22 * k, k * 1.3) + lamp(w * 0.44, g, k * 1.3) + lamp(w * 0.7, g, k * 1.3) + raintree(w * 0.08, g + 14, h / 300) + raintree(w * 0.43, g + 10, h / 440, 1) + raintree(w * 0.95, g + 12, h / 380) + palm(w * 0.88, g + 4, h / 420), T('Bengaluru with rain trees, the metro, new towers and a villa')); },
    canopy: (w = 700, h = 760) => { const g = h * 0.9; let leaves = ''; const R = rng(41); for (let i = 0; i < 26; i++) leaves += e(R() * w, -h * 0.04 + R() * h * 0.12, 30 + R() * 70, 14 + R() * 22, i % 3 ? 'leaf' : 'leaf2'); return svg(w, h, backdrop(w, h, h * 0.68, { sx: w * 0.24, sy: h * 0.34, seed: 17 }) + ground(w, h, g) + tower(w * 0.46, g, w * 0.3, h * 0.62, 18, { crown: 1, garden: 1, seed: 6 }) + raintree(w * 0.22, g + 8, h / 280) + street(w, g + 10, h / 700) + person(w * 0.82, g + 4, h / 700) + leaves, T('a residential tower framed by a rain tree canopy')); },
    wide: (type = 'apartment', w = 1600, h = 760) => {
      const g = h * 0.84, k = h / 760; let subject = '';
      if (type === 'villa') subject = villa(w * 0.5 - 70 * h / 300, g, h / 300);
      else if (type === 'rowvilla') subject = rowvillas(w * 0.5 - 2 * 84 * h / 340, g, 4, h / 340);
      else if (type === 'villament') subject = villament(w * 0.5 - 140 * h / 340, g, h / 340);
      else if (type === 'plot') return svg(w, h, backdrop(w, h, h * 0.42, { sx: w * 0.76, sy: h * 0.2, seed: 17 }) + r(0, h * 0.42, w, h, 'grd') + plots(w * 0.5 - 330 * h / 300, h * 1.02, h / 300) + raintree(w * 0.1, h * 0.46, h / 620) + raintree(w * 0.92, h * 0.46, h / 680, 1), T('a sample plotted development'));
      else subject = tower(w * 0.4, g, w * 0.12, h * 0.64, 19, { crown: 1, garden: 1, seed: 3 }) + tower(w * 0.56, g, w * 0.085, h * 0.46, 13, { seed: 10 }) + (type === 'launch' ? crane(w * 0.72, g, h * 0.78, k) : '');
      return svg(w, h, backdrop(w, h, h * 0.6, { sx: w * 0.78, sy: h * 0.24, sr: h * 0.07 }) + ground(w, h, g) + subject + street(w, g + 10 * k, k * 1.2) + car(w * 0.66, g + 32 * k, k * 1.3) + lamp(w * 0.3, g, k * 0.9) + lamp(w * 0.68, g, k * 0.9) + person(w * 0.33, g, k * 1.4) + raintree(w * 0.13, g + 8, h / 300) + raintree(w * 0.9, g + 10, h / 360, 1) + palm(w * 0.25, g + 4, h / 400), T('a sample ' + type + ' home in its neighbourhood'));
    },
  };
  return { scenes };
})();
