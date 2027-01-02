// Ink-on-paper hero: a couple in an unfinished apartment, looking out at Bengaluru.
// Writes couple.svg (2100 x 1000). The city outside reuses the site's skyline drawing.
import fs from 'node:fs';

const X0 = -500, W = 2100, H = 1000, VP = [1480, 440];
const INK = '#1f1b17', PAPER = '#f7f4ee', SUN = '#d2644a', OCHRE = '#e8b66f';
let seed = 7;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const j = (a = 1) => (rnd() - .5) * 2 * a;
const f = n => Math.round(n * 10) / 10;
// resvg cannot take a path whose box is zero wide or zero tall, so nudge perfectly level or plumb strokes
const nz = (x1, y1, x2, y2) => { x1 = f(x1); y1 = f(y1); x2 = f(x2); y2 = f(y2); if (x1 === x2) x2 += .2; if (y1 === y2) y2 += .2; return [f(x1), f(y1), f(x2), f(y2)]; };
const out = [], defs = [];
let cid = 0;

// A hand-drawn straight line: a slight bow, sometimes a second lighter pass
function ln(x1, y1, x2, y2, w = 1.3, op = 1, two = false) {
  if (Math.max(x1, x2) < X0 || Math.min(x1, x2) > W || Math.max(y1, y2) < 0 || Math.min(y1, y2) > H) return '';
  const mx = (x1 + x2) / 2 + j(1.2), my = (y1 + y2) / 2 + j(1.2);
  const [a1, b1, a2, b2] = nz(x1 + j(.6), y1 + j(.6), x2 + j(.6), y2 + j(.6));
  let s = `<path d="M${a1},${b1} Q${f(mx)},${f(my)} ${a2},${b2}" stroke-width="${w}" opacity="${op}"/>`;
  if (two) { const [c1, d1, c2, d2] = nz(x1 + j(1.5), y1 + j(1.5), x2 + j(1.5), y2 + j(1.5)); s += `<path d="M${c1},${d1} L${c2},${d2}" stroke-width="${w * .6}" opacity="${op * .5}"/>`; }
  return s;
}
const toVP = (x, y, k) => [x + (VP[0] - x) * k, y + (VP[1] - y) * k];
// Hatching inside a shape: parallel lines at an angle, broken and jittered like a pen
function hatch(d, box, ang, gap, w = .9, op = .85, opts = {}) {
  const id = 'c' + (cid++);
  defs.push(`<clipPath id="${id}"><path d="${d}"/></clipPath>`);
  const [x0, y0, x1, y1] = box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const R = Math.hypot(x1 - x0, y1 - y0) / 2 + 10;
  const a = ang * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
  let s = `<g clip-path="url(#${id})">`, n = 0;
  for (let t = -R; t <= R; t += gap * (1 + j(.18))) {
    const px = cx + nx * t, py = cy + ny * t;
    if (opts.fade) { const k = opts.fade(px, py); if (rnd() > k) continue; }
    // clip the infinite line to the box (Liang-Barsky), so no stroke lies wholly outside it
    let lo = -1e9, hi = 1e9, skip = false;
    for (const [p, q0, q1] of [[ux, px - x0, x1 - px], [uy, py - y0, y1 - py]]) {
      if (Math.abs(p) < 1e-9) { if (q0 < 0 || q1 < 0) skip = true; continue; }
      const ta = -q0 / p, tb = q1 / p; lo = Math.max(lo, Math.min(ta, tb)); hi = Math.min(hi, Math.max(ta, tb));
    }
    if (skip || hi - lo < 2) continue;
    let u = lo;
    while (u < hi - 1) {
      const len = opts.dash ? opts.dash * (0.6 + rnd()) : hi - lo;
      const u2 = Math.min(hi, u + len);
      const [a1, b1, a2, b2] = nz(px + ux * u + j(.5), py + uy * u + j(.5), px + ux * u2 + j(.5), py + uy * u2 + j(.5));
      s += `<path d="M${a1},${b1} L${a2},${b2}" stroke-width="${f(w * (0.8 + rnd() * .4))}" opacity="${op}"/>`;
      n++;
      u = u2 + (opts.dash ? opts.dash * .25 * rnd() : 0);
    }
  }
  return n ? s + '</g>' : '';
}
const shape = (d, w = 1.6, fill = 'none', op = 1) => `<path d="${d}" stroke-width="${w}" fill="${fill}" opacity="${op}"/>`;
const bbox = pts => { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const poly = pts => 'M' + pts.map(p => f(p[0]) + ',' + f(p[1])).join(' L') + ' Z';

// ---------- geometry ----------
const CEIL = 96, BEAM = 128, FLOOR = 800;
const WIN = { x0: 1120, x1: 1990, y0: 162, y1: FLOOR };
const COL = { x0: 1004, x1: 1078 };

// ---------- layers ----------
let arch = '', wash = '', city = '', figs = '', tex = '';

// paper + warm light
defs.push(`<radialGradient id="glow" cx="1300" cy="330" r="520" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${OCHRE}" stop-opacity=".55"/><stop offset=".45" stop-color="${OCHRE}" stop-opacity=".18"/><stop offset="1" stop-color="${OCHRE}" stop-opacity="0"/></radialGradient>`);
defs.push(`<linearGradient id="floorlight" x1="0" y1="800" x2="0" y2="1000" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${OCHRE}" stop-opacity=".30"/><stop offset="1" stop-color="${OCHRE}" stop-opacity=".10"/></linearGradient>`);
defs.push(`<linearGradient id="wallfade" x1="560" y1="0" x2="1010" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>`);
defs.push(`<mask id="wallmask" maskUnits="userSpaceOnUse" x="${X0}" y="0" width="${W - X0}" height="${H}"><rect x="${X0}" width="${W - X0}" height="${H}" fill="url(#wallfade)"/></mask>`);
defs.push(`<filter id="wob" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="2.6" xChannelSelector="R" yChannelSelector="G"/></filter>`);
defs.push(`<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 .12  0 0 0 0 .1  0 0 0 0 .08  0 0 0 -1.1 .62"/></filter>`);

// --- sky and the city through the window ---
const winD = poly([[WIN.x0, WIN.y0], [WIN.x1, WIN.y0], [WIN.x1, WIN.y1], [WIN.x0, WIN.y1]]);
defs.push(`<clipPath id="win"><path d="${winD}"/></clipPath>`);
city += `<g clip-path="url(#win)">`;
city += `<rect x="${WIN.x0}" y="${WIN.y0}" width="${WIN.x1 - WIN.x0}" height="${WIN.y1 - WIN.y0}" fill="url(#glow)"/>`;
// faint sky hatching, thinning near the sun
city += `<g filter="url(#wob)">` + hatch(winD, [WIN.x0, WIN.y0, WIN.x1, 520], 0, 7, .7, .32, { dash: 90, fade: (x, y) => Math.min(1, Math.hypot(x - 1300, y - 330) / 420) * (y < 470 ? 1 : 0) }) + '</g>';
// a few long clouds
for (const [cx, cy, l] of [[1560, 250, 260], [1800, 300, 190], [1230, 420, 150], [1700, 372, 120]]) {
  city += `<g filter="url(#wob)">` + ln(cx - l / 2, cy, cx + l / 2, cy - 4, 1, .55) + ln(cx - l / 3, cy + 7, cx + l / 2.4, cy + 6, .8, .4) + '</g>';
}
city += `<circle cx="1300" cy="330" r="27" fill="${SUN}"/>`;
// skyline: the site's drawing, smaller and further away
const sk = .78, skW = 2100 * sk, skH = 625 * sk, skX = 1845 - 1769 * sk, skY = 842 - skH;
// the skyline drawing carries its own red sun: hide it, this scene has one sun
defs.push(`<mask id="nosun" maskUnits="userSpaceOnUse" x="${X0}" y="0" width="${W - X0}" height="${H}"><rect x="${X0}" width="${W - X0}" height="${H}" fill="#fff"/><circle cx="${f(skX + 1567 * sk)}" cy="${f(skY + 101 * sk)}" r="${f(44 * sk)}" fill="#000"/></mask>`);
city += `<image href="skyline-2100.png" x="${f(skX)}" y="${f(skY)}" width="${f(skW)}" height="${f(skH)}" opacity=".92" mask="url(#nosun)"/>`;
city += `</g>`;

// --- ceiling and beam ---
arch += hatch(`M${X0},0 L${W},0 L${W},${CEIL} L${X0},${CEIL} Z`, [X0, 0, W, CEIL], 0, 9, .7, .35, { dash: 160, fade: x => .35 + (x - X0) / 3600 });
for (const xt of [-1400, -850, -300, 250, 800, 1350, 1900, 2450]) { const [x, y] = toVP(xt, 0, (CEIL) / VP[1]); arch += ln(xt, 0, x, CEIL, 1.1, .8); }
arch += ln(X0, CEIL, W, CEIL, 1.6, 1, true) + ln(X0, BEAM, WIN.x0, BEAM, 1.3, .9) + ln(WIN.x1, BEAM, W, BEAM, 1.3, .9);
arch += hatch(`M${X0},${CEIL} L${W},${CEIL} L${W},${BEAM} L${X0},${BEAM} Z`, [X0, CEIL, W, BEAM], -12, 5, .8, .5, { fade: x => Math.min(1, .25 + (x - X0) / 1900) });
// conduit along the ceiling and a bare bulb on its wire
arch += ln(X0, 45, W, 52, 1.2, .8) + ln(X0, 52, W, 59, .9, .6);
arch += ln(1092, 56, 1093, 246, 1, .9);
arch += shape(`M1086,246 L1100,246 L1099,262 L1087,262 Z`, 1.3) + shape(`M1093,262 C1080,266 1080,292 1093,296 C1106,292 1106,266 1093,262 Z`, 1.2);

// --- back wall: unfinished blockwork that fades out behind the words ---
let blocks = '';
for (let r = 0, y = BEAM + 6; y < FLOOR - 4; r++, y += 34) {
  blocks += ln(X0, y, COL.x0, y, .7, .55);
  for (let x = X0 + (r % 2) * 48; x < COL.x0; x += 96) blocks += ln(x, y, x, Math.min(FLOOR, y + 34), .7, .5);
}
tex += `<g mask="url(#wallmask)" filter="url(#wob)">${blocks}` +
  hatch(`M600,${BEAM} L${COL.x0},${BEAM} L${COL.x0},${FLOOR} L600,${FLOOR} Z`, [600, BEAM, COL.x0, FLOOR], 60, 9, .7, .35, { dash: 40, fade: (x, y) => .35 + .5 * Math.sin(y / 90) * Math.cos(x / 130) }) + '</g>';
// wall between column and window, and above the window
arch += hatch(poly([[COL.x1, BEAM], [WIN.x0, BEAM], [WIN.x0, FLOOR], [COL.x1, FLOOR]]), [COL.x1, BEAM, WIN.x0, FLOOR], 70, 5, .8, .6);
arch += hatch(poly([[WIN.x0, BEAM], [WIN.x1, BEAM], [WIN.x1, WIN.y0], [WIN.x0, WIN.y0]]), [WIN.x0, BEAM, WIN.x1, WIN.y0], 70, 6, .8, .55);
arch += hatch(poly([[WIN.x1, BEAM], [W, BEAM], [W, FLOOR], [WIN.x1, FLOOR]]), [WIN.x1, BEAM, W, FLOOR], 60, 4.5, .85, .7);
arch += hatch(poly([[WIN.x1, BEAM], [W, BEAM], [W, FLOOR], [WIN.x1, FLOOR]]), [WIN.x1, BEAM, W, FLOOR], -30, 7, .7, .45);

// --- window reveal (thick unfinished jambs, no glass yet) ---
const k = .06;
const L = [[WIN.x0, WIN.y0], toVP(WIN.x0, WIN.y0, k), toVP(WIN.x0, WIN.y1, k), [WIN.x0, WIN.y1]];
const R = [[WIN.x1, WIN.y0], toVP(WIN.x1, WIN.y0, k), toVP(WIN.x1, WIN.y1, k), [WIN.x1, WIN.y1]];
const T = [[WIN.x0, WIN.y0], [WIN.x1, WIN.y0], toVP(WIN.x1, WIN.y0, k), toVP(WIN.x0, WIN.y0, k)];
arch += `<path d="${poly(L)}" fill="${PAPER}"/><path d="${poly(R)}" fill="${PAPER}"/><path d="${poly(T)}" fill="${PAPER}"/>`;
arch += hatch(poly(L), bbox(L), 90, 3.2, .8, .8) + hatch(poly(R), bbox(R), 80, 4.5, .8, .6) + hatch(poly(T), bbox(T), 0, 3.5, .8, .75);
arch += shape(poly(L), 1.5) + shape(poly(R), 1.5) + shape(poly(T), 1.5);
// temporary safety rail across the opening: two steel pipes tied to the jambs
const rail = (y, w) => ln(L[1][0], y, R[1][0], y + 3, w, .85) + ln(L[1][0], y + 5, R[1][0], y + 8, w * .5, .5);
arch += rail(612, 1.7) + rail(706, 1.7);
for (const x of [1180, 1930]) arch += ln(x, 606, x, 800, 1.6) + ln(x + 7, 610, x + 7, 800, .8, .6);
for (const x of [L[1][0] + 4, R[1][0] - 8]) arch += shape(`M${x},604 l10,4 l-2,10 l-10,-4 Z M${x},698 l10,4 l-2,10 l-10,-4 Z`, 1.2);

// --- column ---
const cf = [[COL.x0, BEAM - 14], [COL.x1, BEAM - 14], [COL.x1, FLOOR + 14], [COL.x0, FLOOR + 14]];
const cs = [[COL.x1, BEAM - 14], [COL.x1 + 14, BEAM], [COL.x1 + 14, FLOOR], [COL.x1, FLOOR + 14]];
arch += `<path d="${poly(cf)}" fill="${PAPER}"/><path d="${poly(cs)}" fill="${PAPER}"/>`;
arch += hatch(poly(cf), bbox(cf), 90, 9, .7, .35, { dash: 70 });
for (let y = BEAM + 60; y < FLOOR; y += 118) arch += ln(COL.x0 + 2, y, COL.x1 - 2, y + 1, .8, .6);
arch += hatch(poly(cs), bbox(cs), 90, 2.6, .8, .9) + hatch(poly(cs), bbox(cs), 20, 4, .7, .6);
arch += shape(poly(cf), 1.7) + shape(poly(cs), 1.4);
// an open switch box on the column with wires
arch += shape(`M1026,470 L1056,470 L1056,512 L1026,512 Z`, 1.3) + shape(`M1031,476 L1051,476 L1051,506 L1031,506 Z`, .8);
arch += shape(`M1036,490 C1030,500 1040,512 1034,524 M1046,490 C1052,502 1042,514 1050,528`, 1);

// --- floor: bare concrete, joints to the vanishing point, the light that falls in ---
const floorD = `M${X0},${FLOOR} L${W},${FLOOR} L${W},${H} L${X0},${H} Z`;
const litPts = [[WIN.x0 + 20, FLOOR], [WIN.x1, FLOOR], [W + 120, H], [1330, H]];
wash += `<path d="${poly(litPts)}" fill="url(#floorlight)"/>`;
defs.push(`<clipPath id="unlit"><path d="${floorD} ${poly(litPts)}" clip-rule="evenodd"/></clipPath>`);
arch += `<g clip-path="url(#unlit)">` + hatch(floorD, [X0, FLOOR, W, H], 2, 8, .7, .4, { dash: 110, fade: x => .3 + .7 * Math.min(1, x / 1300) }) + hatch(floorD, [X0, FLOOR, W, H], -40, 14, .6, .25, { dash: 40, fade: x => Math.min(1, x / 1300) }) + '</g>';
arch += ln(X0, FLOOR, W, FLOOR, 1.8, 1, true);
for (let x = -1300; x <= 3400; x += 190) { const xb = VP[0] + (x - VP[0]) * (H - VP[1]) / (FLOOR - VP[1]); arch += ln(x, FLOOR, xb, H, .9, .55); }
for (const y of [846, 912]) arch += ln(X0, y, W, y, .8, .45);
// column shadow on the floor
const csh = [[COL.x0, FLOOR + 14], [COL.x1 + 14, FLOOR + 14], [COL.x1 - 40, H], [COL.x0 - 150, H]];

// --- props by the wall: stacked tile boxes, a paint bucket, a cement bag ---
const box = (x, y, w, h, d) => {
  const fr = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], top = [[x, y], [x + w, y], toVP(x + w, y, d), toVP(x, y, d)];
  const side = [[x + w, y], toVP(x + w, y, d), toVP(x + w, y + h, d), [x + w, y + h]];
  return `<path d="${poly(fr)}" fill="${PAPER}"/><path d="${poly(top)}" fill="${PAPER}"/><path d="${poly(side)}" fill="${PAPER}"/>` + hatch(poly(fr), bbox(fr), 90, 5, .7, .45) + hatch(poly(side), bbox(side), 80, 2.4, .7, .75)
    + shape(poly(fr), 1.3) + shape(poly(top), 1.1) + shape(poly(side), 1.1);
};
arch += box(300, 782, 170, 34, .05) + box(312, 748, 150, 34, .05) + box(326, 716, 124, 32, .05);
arch += '<g transform="translate(170 0)">';
arch += shape(`M430,770 L486,770 L480,826 L436,826 Z`, 1.4, PAPER) + shape(`M430,770 C436,760 480,760 486,770 C480,778 436,778 430,770 Z`, 1.2) + shape(`M428,774 C428,740 488,740 488,774`, 1);
arch += hatch(`M430,770 L486,770 L480,826 L436,826 Z`, [428, 770, 488, 826], 90, 3.5, .7, .5, { fade: x => (x - 428) / 60 });
arch += shape(`M560,822 C552,800 572,788 620,790 C660,790 676,800 672,822 C640,830 590,830 560,822 Z`, 1.4, PAPER);
arch += hatch(`M560,822 C552,800 572,788 620,790 C660,790 676,800 672,822 C640,830 590,830 560,822 Z`, [550, 786, 678, 830], 20, 4, .7, .45);
arch += '</g>';

// ---------- the couple, seen from behind ----------
const fill = d => `<path d="${d}" fill="${PAPER}"/>`;
// floor shadows, thrown towards us by the low sun
const shM = [[1524, 940], [1630, 940], [1790, H], [1610, H]], shW = [[1382, 944], [1448, 944], [1560, H], [1440, H]];
figs += hatch(poly(shM), bbox(shM), 60, 2.6, .9, .85) + hatch(poly(shW), bbox(shW), 60, 2.6, .9, .85);

// --- man ---
const mHead = `M1575,382 C1598,382 1606,402 1606,420 C1606,440 1596,456 1575,457 C1554,456 1544,440 1544,420 C1544,402 1552,382 1575,382 Z`;
const mHair = `M1575,382 C1598,382 1607,400 1606,422 C1604,434 1600,444 1594,448 C1586,444 1564,444 1556,448 C1550,444 1546,434 1544,422 C1543,400 1552,382 1575,382 Z`;
const mNeck = `M1562,448 L1588,448 L1590,472 L1560,472 Z`;
const mEarL = `M1545,414 C1538,412 1537,430 1546,432`, mEarR = `M1605,414 C1612,412 1613,430 1604,432`;
const mShirt = `M1556,466 C1530,470 1508,476 1502,490 L1512,556 C1514,600 1512,640 1515,692 C1550,699 1602,699 1637,692 C1640,640 1638,600 1640,556 L1650,490 C1644,476 1620,470 1594,466 C1588,472 1562,472 1556,466 Z`;
const mArmL1 = `M1504,488 C1494,500 1490,530 1488,568 L1517,570 C1516,542 1514,512 1512,494 Z`;
const mArmL2 = `M1490,567 C1487,600 1489,632 1493,668 L1513,668 C1515,632 1517,600 1516,569 Z`;
const mHandL = `M1493,666 C1490,680 1494,694 1503,695 C1512,694 1515,680 1513,666 Z`;
const mArmR1 = `M1648,488 C1660,500 1665,530 1665,568 L1637,570 C1637,542 1639,512 1642,494 Z`;
const mArmR2 = `M1665,566 C1665,610 1654,660 1641,706 L1621,700 C1631,660 1638,612 1638,569 Z`;
const mLegs = `M1518,686 C1515,760 1521,850 1525,926 L1569,926 C1569,850 1572,785 1575,738 C1578,785 1582,850 1583,926 L1627,926 C1631,850 1637,760 1634,686 Z`;
const mShoes = `M1522,922 L1571,922 C1573,932 1571,942 1561,944 L1527,944 C1520,940 1520,930 1522,922 Z M1581,922 L1630,922 C1632,932 1630,942 1620,944 L1587,944 C1581,940 1580,930 1581,922 Z`;
figs += [mLegs, mArmR1, mArmR2, mShirt, mArmL1, mArmL2, mHandL, mNeck, mHead].map(fill).join('');
figs += hatch(mLegs, [1510, 680, 1640, 930], 75, 1.7, .8, .95) + hatch(mLegs, [1510, 680, 1640, 930], 15, 2.6, .7, .8);
figs += hatch(mShoes, [1518, 920, 1634, 946], 30, 1.8, .8, 1);
figs += hatch(mShirt, [1500, 464, 1652, 700], 62, 2.6, .75, .8) + hatch(mShirt, [1500, 464, 1652, 700], 150, 3.6, .7, .55, { fade: x => .3 + (x - 1500) / 200 });
figs += hatch(mArmR1, [1636, 486, 1666, 572], 70, 2, .75, .9) + hatch(mArmR2, [1620, 564, 1666, 708], 60, 2, .75, .9) + hatch(mArmR2, [1620, 564, 1666, 708], 150, 3, .7, .6);
figs += hatch(mArmL1, [1486, 486, 1518, 572], 70, 2.6, .75, .8) + hatch(mArmL2, [1486, 564, 1518, 670], 80, 2.4, .75, .75) + hatch(mHandL, [1488, 664, 1516, 696], 80, 3, .7, .6);
figs += hatch(mNeck, [1558, 446, 1592, 474], 80, 2.6, .7, .7) + hatch(mHead, [1542, 440, 1608, 460], 80, 3.2, .7, .5) + hatch(mHair, [1542, 380, 1608, 450], 100, 1.3, .9, 1) + hatch(mHair, [1542, 380, 1608, 450], 35, 1.8, .8, .9);
figs += [mLegs, mShirt, mArmL1, mArmL2, mArmR1, mArmR2, mHead, mNeck].map(d => shape(d, 1.4)).join('') + shape(mHandL, 1.3) + shape(mShoes, 1.5) + shape(mEarL, 1.3) + shape(mEarR, 1.3);
// shirt yoke, centre pleat, a few creases; the pocket the right hand sits in
figs += shape(`M1508,504 C1550,512 1600,512 1646,504`, 1.1) + shape(`M1575,512 L1576,690`, .9, 'none', .7) + shape(`M1530,640 C1545,652 1560,650 1570,660 M1604,610 C1615,625 1628,628 1634,640 M1520,580 C1530,590 1540,592 1546,604`, .9, 'none', .7);
figs += shape(`M1556,466 C1562,476 1588,476 1594,466`, 1.4);

figs += shape(`M1556,446 C1564,441 1586,441 1594,446`, 1.1);
for (const [a, b] of [[-22, 6], [-12, 3], [0, 0], [12, -3], [22, -6]]) figs += shape(`M${1575 + a},386 C${1575 + a * 1.2},410 ${1575 + a + b},430 ${1575 + a * .9},446`, .8, 'none', .8);
// --- woman ---
const wHead = `M1415,439 C1436,439 1443,456 1443,473 C1443,492 1434,506 1415,507 C1396,506 1387,492 1387,473 C1387,456 1394,439 1415,439 Z`;
const wBraid = `M1404,500 C1400,540 1408,580 1406,620 C1406,636 1412,648 1416,652 C1421,646 1426,634 1424,620 C1424,580 1432,540 1426,500 Z`;
const wKurta = `M1398,508 C1380,512 1364,517 1358,530 C1362,556 1368,590 1370,620 C1366,660 1358,720 1350,782 C1386,791 1446,791 1482,782 C1474,720 1466,660 1462,620 C1464,590 1468,556 1472,530 C1466,517 1450,512 1432,508 C1426,514 1404,514 1398,508 Z`;
const wArmR1 = `M1472,529 C1482,545 1488,570 1491,600 L1472,607 C1469,582 1465,558 1460,538 Z`;
const wArmR2 = `M1490,597 C1494,614 1497,630 1499,648 L1485,654 C1481,636 1476,621 1471,606 Z`;
const wHandR = `M1485,650 C1486,662 1494,668 1503,664 C1509,658 1506,648 1498,644 Z`;
const wArmL1 = `M1358,529 C1348,545 1344,575 1342,606 L1362,609 C1364,582 1366,557 1368,538 Z`;
const wArmL2 = `M1342,604 C1340,630 1342,656 1346,682 L1362,682 C1364,656 1364,630 1362,607 Z`;
const wRoll = `M1340,652 L1356,650 L1366,772 L1350,774 Z`;
const wHandL = `M1344,676 C1341,690 1346,702 1355,702 C1364,701 1366,688 1363,676 Z`;
const wLegs = `M1386,784 L1390,926 L1409,926 L1412,790 Z M1418,790 L1421,926 L1440,926 L1444,784 Z`;
const wFeet = `M1387,922 L1411,922 L1410,944 L1388,944 Z M1419,922 L1443,922 L1442,944 L1420,944 Z`;
const tilt = s => `<g transform="rotate(6 1415 506)">${s}</g>`;
figs += [wLegs, wArmL1, wArmL2, wKurta, wArmR1, wArmR2].map(fill).join('') + tilt(fill(wHead)) + [wBraid, wRoll, wHandL, wHandR].map(fill).join('');
figs += hatch(wLegs, [1378, 782, 1452, 928], 80, 2, .75, .85) + hatch(wLegs, [1378, 782, 1452, 928], 10, 3, .7, .6);
figs += hatch(wFeet, [1380, 920, 1450, 946], 20, 2, .8, .9);
figs += hatch(wKurta, [1346, 506, 1484, 792], 55, 2.4, .75, .8) + hatch(wKurta, [1346, 506, 1484, 792], -35, 3.4, .7, .6, { fade: x => .3 + (1484 - x) / 200 });
figs += hatch(wArmL1, [1340, 526, 1370, 612], 70, 2, .75, .9) + hatch(wArmL2, [1338, 600, 1366, 684], 80, 2.4, .75, .75) + hatch(wHandL, [1340, 674, 1366, 704], 80, 3, .7, .6);
figs += hatch(wArmR1, [1458, 526, 1492, 610], 70, 2.6, .75, .75) + hatch(wArmR2, [1468, 594, 1500, 656], 60, 2.8, .75, .65) + hatch(wHandR, [1484, 642, 1508, 668], 60, 3, .7, .6);
figs += tilt(hatch(wHead, [1385, 437, 1445, 509], 95, 1.3, .9, 1) + hatch(wHead, [1385, 437, 1445, 509], 30, 1.8, .8, .9) + shape(wHead, 1.4)
  + [-18, -9, 0, 9, 18].map(a => shape(`M${1415 + a},442 C${1415 + a * 1.3},470 ${1415 + a * .6},492 1415,504`, .9, 'none', .7)).join(''));
figs += hatch(wBraid, [1398, 498, 1434, 654], 90, 1.3, .85, 1) + hatch(wBraid, [1398, 498, 1434, 654], 20, 2, .7, .8);
figs += hatch(wRoll, [1338, 648, 1368, 776], 84, 6, .6, .5);
// kurta hem border and a fine print
figs += shape(`M1350,766 C1386,775 1444,775 1480,766`, 1) + shape(`M1349,776 C1386,785 1444,785 1481,776`, 1);
for (let x = 1356; x < 1478; x += 9) figs += `<circle cx="${f(x)}" cy="${f(771 + Math.abs(x - 1415) / 60 * 2 + 3)}" r="1.4" fill="${INK}"/>`;
figs += [wLegs, wKurta, wArmL1, wArmL2, wArmR1, wArmR2, wRoll].map(d => shape(d, 1.4)).join('') + shape(wBraid, 1.4) + shape(wHandL, 1.3) + shape(wHandR, 1.3) + shape(wFeet, 1.3);
for (let y = 512; y < 648; y += 12) figs += shape(`M${1404 + (y % 24 ? 0 : 2)},${y} C1410,${y + 8} 1420,${y + 8} ${1426 - (y - 500) / 40},${y}`, 1, 'none', .9);
figs += shape(`M1398,508 C1404,518 1426,518 1432,508`, 1.3);
figs += shape(`M1342,652 C1346,646 1354,646 1356,650`, 1.2) + shape(`M1346,690 L1366,688`, .8);

// ---------- assemble ----------
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W - X0}" height="${H}" viewBox="${X0} 0 ${W - X0} ${H}">
<defs>${defs.join('')}</defs>
<rect x="${X0}" width="${W - X0}" height="${H}" fill="${PAPER}"/>
${wash}
${city}
<g stroke="${INK}" fill="none" stroke-linecap="round" stroke-linejoin="round">
<g filter="url(#wob)">${tex}</g>
<g filter="url(#wob)">${arch}</g>
<g filter="url(#wob)">${figs}</g>
</g>
<rect x="${X0}" width="${W - X0}" height="${H}" filter="url(#grain)" opacity=".22"/>
</svg>`;
fs.writeFileSync(process.argv[2] || 'couple.svg', svg);
console.log('ok', svg.length);
