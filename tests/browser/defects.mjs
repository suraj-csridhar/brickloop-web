// 1 Jan 2027: Post-Revamp Defect Resolution at real widths (BL-01, BL-05, BL-06, BL-07, BL-10), in headless Chrome.
// Runs against a local copy of the site with the database stood in by fixtures; nothing reaches Supabase, no lead is sent.
// Fixture homes are test data shaped like real listings (one has SOBHA OneWorld's long location wording), never published.
// Usage: serve the repo (python3 -m http.server 8765), then
//   node tests/browser/defects.mjs http://localhost:8765/index.html /tmp/shots [label]
// Needs puppeteer (PUPPETEER: path to puppeteer's index if it is not installed here). The label prefixes screenshot names,
// so the same script can photograph the code before and after the change (the workflow runs it on both).
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';

const [site, out, label = 'after'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const WIDTHS = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8vn/5fwAH+AMfXtw1SQAAAABJRU5ErkJggg==', 'base64');
const photo = n => [{ kind: 'photo', path: `p/${n}.png`, thumb_path: `p/${n}-t.png`, caption: '', position: 0, width: 1600, height: 1371, bytes: 1, file_name: null, review_state: 'approved' },
  { kind: 'brickloop_render', path: `p/${n}b.png`, thumb_path: `p/${n}b-t.png`, caption: '', position: 1, width: 1600, height: 1371, bytes: 1, file_name: null, review_state: 'approved' }];
const home = (id, name, coll, extra = {}) => ({ id, name, developer: 'Test Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  property_subtype: 'apartment', homepage_collection: coll, launch_classification: null, collection_order: null,
  configuration: '2, 3 and 4 BHK', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction', sales_stage: 'under_construction',
  possession: 'Possession Dec 2028', possession_status: 'expected', possession_date: '2028-12-31', possession_precision: 'month', possession_registered: false, possession_phases: [],
  display_location: null, rera_verified_on: '2026-12-31', developer_eoi_status: 'not_open', eoi_opens_on: null, eoi_closes_on: null,
  brochure_availability: null, layout_availability: null, research: {},
  is_sample: false, eoi_open: false, eoi_route: null, accepts_enquiries: true, rera_number: 'PRM/KA/RERA/TEST', checked_on: '2026-12-31',
  created_at: '2026-12-31T00:00:00Z', listing_media: photo(id), featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [],
  map_lat: null, map_lng: null, selection_reason: null, selection_compromise: null, development: {}, strengths: [], suits: null, sources: ['s'], ...extra });
// The long location and long name that widened the page to 558px at 390px (BL-01)
const longOne = home('sobha', 'SOBHA OneWorld (test fixture with a long project name)', 'room_to_grow', {
  locality: 'Old Madras Road near Hoskote, Marketed as "Greater Whitefield"', micro_market: 'East Bengaluru', configuration: '1, 2, 3 and 4 BHK', price_label: '₹1.65 Cr',
  possession: 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)', possession_date: '2032-07-31', possession_precision: 'day',
  possession_phases: [{ label: 'Phase 1 (Wings 1 & 2)', date: '2032-07-31', precision: 'day' }] });
const row = k => [...Array(k)].map((_, i) => home('r' + i, 'Test Row Home ' + (i + 1), 'room_to_grow', { possession_date: `20${29 + (i % 4)}-06-30` }));
// The same long home alone in a collection: the single-home layout is where the page first overflowed
const longSingle = { ...longOne, id: 'sobha1', homepage_collection: 'first_address' };
const SETS = {
  real: [home('b1', 'Test New Launch', 'first_look', { launch_classification: 'newly_launched', sales_stage: 'new_launch', possession_date: '2032-06-30' }),
    longSingle, home('g1', 'Test Township', 'room_to_grow', { listing_media: [], possession_date: '2031-12-31' })],
  // k homes in The Room to Grow, the long one first, plus the single long home in The First Address
  ...Object.fromEntries([1, 2, 3, 6, 10, 15].map(k => [`n${k}`, [longSingle, longOne, ...row(k - 1)]])),
};
let projects = SETS.real;
const errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function pageAt(width, height = 844, motion = 'reduce') {
  const p = await browser.newPage();
  await p.setViewport({ width, height, deviceScaleFactor: 1, isMobile: width < 760, hasTouch: width < 760 });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`${width}: ${m.text()}`); });
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = new URL(r.url());
    if (u.origin === new URL(site).origin) return r.continue();
    if (u.hostname.endsWith('supabase.co')) {
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers });
      if (r.method() !== 'GET') return r.respond({ status: 403, headers, contentType: 'application/json', body: '{"message":"test: nothing is sent"}' });
      if (u.pathname === '/rest/v1/projects') return r.respond({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(projects) });
      if (u.pathname.startsWith('/storage/v1/object/public/')) return r.respond({ status: 200, headers, contentType: 'image/png', body: PNG });
      if (u.pathname.startsWith('/rest/v1/')) return r.respond({ status: 200, headers, contentType: 'application/json', body: '[]' });
      return r.respond({ status: 200, headers, contentType: 'application/json', body: '{}' });
    }
    return r.abort();
  });
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
// One block of checks: anything that throws (on the older code a selector may be missing) is a failure, and the rest still run
async function guard(name, fn) {
  let p;
  try { p = await fn(pg => (p = pg)); } catch (e) { results.push(['FAIL', `${name}: ${String(e.message).split('\n')[0]}`]); } finally { if (p) await p.close(); }
}
const ready = p => p.waitForSelector('#discover section.cl', { timeout: 15000 });
// What sticks out past the page's right edge, if anything (the first few offenders)
const overflow = p => p.evaluate(() => {
  const W = document.documentElement.clientWidth, out = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('.cl-row, [hidden], dialog:not([open])')) continue;
    const r = e.getBoundingClientRect();
    if (r.width && r.right > W + 1) out.push(`${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} ${Math.round(r.right)}`);
    if (out.length > 4) break;
  }
  return { sw: document.scrollingElement.scrollWidth, W, out };
});

// BL-01 and BL-07 at every width: no page overflow on the homepage, All homes and the project page
for (const width of WIDTHS) {
  projects = SETS.n15;
  await guard(`widths ${width}`, async keep => { const p = keep(await pageAt(width, width < 760 ? 844 : 900));
  await p.goto(site); await ready(p); await wait(300);
  let o = await overflow(p);
  check(`${width} homepage: no page overflow`, o.sw <= o.W, `${o.sw} > ${o.W} ${o.out.join(', ')}`);
  if ([320, 390, 768, 1440, 1920].includes(width)) {
    await p.evaluate(() => document.querySelector('#discover').scrollIntoView());
    await wait(200);
    await p.screenshot({ path: `${out}/${label}-home-${width}.png` });
  }
  const c = await p.evaluate(() => {
    const cards = [...document.querySelectorAll('#discover .cc')], long = document.querySelector('#discover a.cover[href="#home/sobha"]').closest('.cc');
    const rowCards = [...document.querySelectorAll('#c-room_to_grow .cc')], rowEl = document.querySelector('#c-room_to_grow .cl-row');
    const img = long.querySelector('.cc-img').getBoundingClientRect(), nx = long.querySelector('.cc-nx').getBoundingClientRect();
    const single = document.querySelector('#discover a.cover[href="#home/sobha1"]').closest('.cc').getBoundingClientRect();
    return { longW: Math.round(long.getBoundingClientRect().width), rowW: Math.round(rowCards[1].getBoundingClientRect().width),
      singleW: Math.round(single.width), singleRight: Math.round(single.right), W: document.documentElement.clientWidth,
      per: +(rowEl.clientWidth / (rowCards[0].getBoundingClientRect().width + parseFloat(getComputedStyle(rowEl).columnGap || 0))).toFixed(2),
      navInside: nx.left >= img.left - 1 && nx.right <= img.right + 1 && nx.top >= img.top - 1 && nx.bottom <= img.bottom + 1,
      loc: long.querySelector('.cc-l').textContent, line: long.querySelector('.cc-d').textContent, n: cards.length };
  });
  check(`${width} the long location does not widen its card`, Math.abs(c.longW - c.rowW) <= 1, `${c.longW} vs ${c.rowW}`);
  check(`${width} a single home with a long location stays inside the page and no wider than 400px`, c.singleRight <= c.W && c.singleW <= Math.max(400, c.rowW + 1), `${c.singleW}px, right edge ${c.singleRight} of ${c.W}`);
  check(`${width} image arrows sit inside the image`, c.navInside);
  const [lo, hi] = width < 700 ? [1.45, 2.05] : width < 1024 ? [2.9, 4.1] : width < 1600 ? [3.9, 5.1] : [4.9, 6.1];
  check(`${width} cards per row between ${lo} and ${hi}`, c.per >= lo && c.per <= hi, String(c.per));
  // Sideways swiping still works inside a row
  await p.evaluate(() => { const r = document.querySelector('#c-room_to_grow .cl-row'); r.scrollLeft = r.clientWidth; });
  await wait(150);
  const sl = await p.evaluate(() => document.querySelector('#c-room_to_grow .cl-row').scrollLeft);
  check(`${width} the collection row scrolls sideways`, sl > 0, String(sl));
  await p.goto(site + '#/homes?sort=poss'); await wait(700);
  o = await overflow(p);
  check(`${width} All homes: no page overflow`, o.sw <= o.W, `${o.sw} > ${o.W} ${o.out.join(', ')}`);
  await p.goto(site + '#home/sobha'); await wait(700);
  o = await overflow(p);
  check(`${width} project page: no page overflow`, o.sw <= o.W, `${o.sw} > ${o.W} ${o.out.join(', ')}`);
  if ([390, 1440].includes(width)) await p.screenshot({ path: `${out}/${label}-project-${width}.png`, fullPage: false });
  });
}

// BL-06: 1, 2, 3, 6, 10 and 15 homes in one collection, at a phone, a tablet and a desktop
for (const k of [1, 2, 3, 6, 10, 15]) {
  for (const width of [390, 1024, 1440]) {
    projects = SETS['n' + k];
    await guard(`${k} homes at ${width}`, async keep => { const p = keep(await pageAt(width)); await p.goto(site); await ready(p); await wait(250);
    const r = await p.evaluate(() => {
      const sec = document.querySelector('#c-room_to_grow'), cards = [...sec.querySelectorAll('.cc')], row = sec.querySelector('.cl-row');
      const ctl = sec.querySelector('.cl-ctl'), arrowsShown = !!ctl && getComputedStyle(ctl).display !== 'none' && getComputedStyle(ctl.querySelector('.cl-arr')).display !== 'none';
      const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
      const h = sec.getBoundingClientRect().height, img = cards[0].querySelector('.cc-img').getBoundingClientRect();
      return { n: cards.length, w: Math.round(cards[0].getBoundingClientRect().width), ratio: +(img.width / img.height).toFixed(2),
        overflows: row.scrollWidth > row.clientWidth + 2, arrowsShown, touch, h: Math.round(h), vh: innerHeight, sw: document.scrollingElement.scrollWidth, W: document.documentElement.clientWidth };
    });
    check(`${k} homes at ${width}: arrows only when the row overflows (none on touch screens)`, r.arrowsShown === (r.overflows && !r.touch), JSON.stringify(r));
    check(`${k} homes at ${width}: image shape 1.1:1`, Math.abs(r.ratio - 1.1) < 0.03, String(r.ratio)); // 2 Jan 2027 redesign
    check(`${k} homes at ${width}: the collection is not taller than one screen`, r.h < r.vh, `${r.h} of ${r.vh}`);
    check(`${k} homes at ${width}: no page overflow`, r.sw <= r.W, `${r.sw} > ${r.W}`);
    if ((k === 1 || k === 2) && width !== 1024) {
      await p.evaluate(() => document.querySelector('#c-room_to_grow').scrollIntoView());
      await wait(150);
      await p.screenshot({ path: `${out}/${label}-sparse-${k}-${width}.png` });
    }
    });
  }
}

// 2 Jan 2027: the hero's six collection scenes (replace the still ink skyline of 1 Jan; slides.js, hero.css). The opening
// words stay fixed and unchanged (Suraj: "this text should be fixed"); each scene's own headline is written on the scene.
// At each width: the page does not scroll sideways, the fixed words are as before with each headline line on one line, both
// actions are on the first screen, the six scene headlines are Suraj's in the homepage order with one showing, the first
// scene has loaded, the scene's headline stays clear of the people (on wide screens it ends before the scene starts, 29%
// into each drawing; on phones and tablets it sits below it), the homes follow straight after the hero, and Explore our
// selection jumps to them.
const SLIDES = [['first_look', 'First Look', 'Before the skyline changes.'], ['first_address', 'The First Address', 'The first video call from a home you own.'],
  ['closer_to_life', 'Closer to Life', 'Less time in traffic. More time for firsts.'], ['room_to_grow', 'Room to Grow', 'She\u2019s already decided where her bed goes.'],
  ['world_of_your_own', 'A World of Your Own', 'Your own little corner of Bengaluru.'], ['long_view', 'The Long View', 'See where Bengaluru is going.']];
const FIXED = ['Residential Advisory / in Bengaluru', 'Homes. Considered differently.', 'We help you find, assess and choose the right home in Bengaluru.', 'Explore our selection \u2192', 'Get a second opinion \u2197'];
const heroState = p => p.evaluate(() => {
  const hero = document.getElementById('top'), d = document.getElementById('discover'), art = hero.querySelector('.cx-art');
  const on = [...hero.querySelectorAll('.cx-slide')].filter(s => s.classList.contains('is-on') && getComputedStyle(s).visibility === 'visible');
  const slide = on[0], words = hero.querySelector('.cx-words'), img = hero.querySelector('.cx-pic.is-on img');
  const a = art.getBoundingClientRect(), w = words.getBoundingClientRect(), hb = hero.getBoundingClientRect(), k = slide.getBoundingClientRect();
  const go = document.querySelector('.hx-go'), alt = document.querySelector('.hx-alt a');
  const wide = innerWidth >= 1000;
  // The words' right edge, measured on what is drawn (the longest line of any headline, the buttons, the controls)
  const right = Math.max(...[...hero.querySelectorAll('.cx-h, .cx-k a, .cx-ctl')].filter(e => e.offsetParent).map(e => {
    if (e.classList.contains('cx-ctl')) return e.getBoundingClientRect().right;
    const rg = document.createRange(); rg.selectNodeContents(e); return Math.max(0, ...[...rg.getClientRects()].map(x => x.right));
  }));
  const h1 = document.getElementById('vh-h'), acts = hero.querySelector('.cx-top .actions').getBoundingClientRect(), box = hero.querySelector('.cx-box').getBoundingClientRect();
  const lines = [...h1.querySelectorAll('.ln')].map(l => { const rg = document.createRange(); rg.selectNodeContents(l); return new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size; });
  const fixed = [hero.querySelector('.cx-top .kicker').textContent.replace(/\s+/g, ' ').trim(), h1.textContent.replace(/\s+/g, ' ').trim(), hero.querySelector('.cx-top .intro').textContent.trim(),
    go.textContent.replace(/\s+/g, ' ').trim(), alt.textContent.replace(/\s+/g, ' ').trim()];
  return { overflow: document.documentElement.scrollWidth - innerWidth, wide, fixed, lines, above: acts.bottom <= (wide ? box.top : a.top) + 1,
    go: go.getBoundingClientRect().bottom <= innerHeight, alt: alt.getBoundingClientRect().bottom <= innerHeight,
    shown: on.length, at: slide.dataset.key,
    heads: [...hero.querySelectorAll('.cx-slide')].map(s => [s.dataset.key, s.querySelector('.cx-k a').textContent.replace('\u2192', '').trim(), s.querySelector('.cx-h').textContent]),
    hiddenInert: [...hero.querySelectorAll('.cx-slide:not(.is-on)')].every(s => s.inert && s.getAttribute('aria-hidden') === 'true'),
    clear: wide ? right <= a.left + a.width * 0.285 : a.bottom <= k.top + 1,
    right: Math.round(right), sceneAt: Math.round(a.left + a.width * 0.285), artW: Math.round(a.width), artH: Math.round(a.height), heroH: Math.round(hb.height), vh: innerHeight,
    gap: Math.round(d.getBoundingClientRect().top - hb.bottom), pic: img.currentSrc.split('/').pop(), picOk: img.complete && img.naturalWidth > 0,
    links: Object.fromEntries([...hero.querySelectorAll('.cx-to')].map(x => [x.dataset.coll, x.getAttribute('href')])),
    current: [...hero.querySelectorAll('.cx-dot')].findIndex(b => b.getAttribute('aria-current') === 'true'),
    live: hero.querySelector('.cx-slides').getAttribute('aria-live'), blend: getComputedStyle(art).mixBlendMode, paused: hero.classList.contains('is-paused') };
});
for (const [width, height] of [[320, 640], [360, 740], [390, 844], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
  projects = SETS.real;
  await guard(`hero ${width}`, async keep => { const p = keep(await pageAt(width, height, 'reduce')); await p.goto(site); await ready(p); await wait(900);
  const r = await heroState(p);
  check(`${width} hero: no sideways scroll`, r.overflow <= 0, JSON.stringify(r));
  check(`${width} hero: the opening words are unchanged`, JSON.stringify(r.fixed) === JSON.stringify(FIXED), JSON.stringify(r.fixed));
  check(`${width} hero: "Homes." and "Considered differently." each on one line`, r.lines.length === 2 && r.lines.every(n => n === 1), JSON.stringify(r.lines));
  check(`${width} hero: the opening words sit above the scenes`, r.above, JSON.stringify(r));
  check(`${width} hero: Explore our selection and Get a second opinion on the first screen`, r.go && r.alt, JSON.stringify(r));
  check(`${width} hero: the six collections and their headlines, in the homepage order`, JSON.stringify(r.heads) === JSON.stringify(SLIDES), JSON.stringify(r.heads));
  check(`${width} hero: one scene showing, First Look first; the others hidden from screen readers and the keyboard`, r.shown === 1 && r.at === 'first_look' && r.current === 0 && r.hiddenInert, JSON.stringify(r));
  check(`${width} hero: the First Look scene has loaded, in the ${width < 1000 ? 'cropped' : 'wide'} version`, r.picOk && (width < 1000 ? /^first_look-m\d+\.webp/ : /^first_look-\d+\.webp/).test(r.pic), JSON.stringify(r));
  check(`${width} hero: the scene's headline stays clear of the people in it`, r.clear, JSON.stringify(r));
  check(`${width} hero: the homes follow straight after the hero`, Math.abs(r.gap) <= 2, JSON.stringify(r));
  check(`${width} hero: the drawing's white paper takes the page's paper colour (no white box)`, r.blend === 'multiply', r.blend);
  // The fixture has homes in First Look, The First Address and Room to Grow only: the other three names are not links
  check(`${width} hero: a collection's name links to its row only when the row has homes`, JSON.stringify(r.links) === JSON.stringify({ first_look: '#c-first_look', first_address: '#c-first_address', closer_to_life: null, room_to_grow: '#c-room_to_grow', world_of_your_own: null, long_view: null }), JSON.stringify(r.links));
  await p.screenshot({ path: `${out}/${label}-hero-${width}.png` });
  // Every scene at the widths Suraj reviews, by its control (instant here: reduce motion)
  if ([390, 1440].includes(width)) for (let i = 1; i < SLIDES.length; i++) {
    // On phones the controls sit under the scene, below the first screen and the call bar: scroll them to the middle first
    await p.evaluate(n => document.querySelector(`.cx-dot[data-i="${n}"]`).scrollIntoView({ block: 'center' }), i); await wait(150);
    await p.click(`.cx-dot[data-i="${i}"]`); await wait(700);
    const s = await heroState(p);
    check(`${width} hero: its control shows ${SLIDES[i][1]}, announced to screen readers`, s.at === SLIDES[i][0] && s.current === i && s.shown === 1 && s.live === 'polite' && s.picOk, JSON.stringify(s));
    check(`${width} hero: ${SLIDES[i][1]}: its headline clear of the people, no sideways scroll`, s.clear && s.overflow <= 0, JSON.stringify(s));
    check(`${width} hero: ${SLIDES[i][1]}: the opening words stay fixed`, JSON.stringify(s.fixed) === JSON.stringify(FIXED), JSON.stringify(s.fixed));
    await p.screenshot({ path: `${out}/${label}-hero-${width}-${i + 1}.png` });
  }
  await p.evaluate(() => scrollTo(0, 0));
  await p.click('.hx-go'); await wait(500);
  const t = await p.evaluate(() => Math.round(document.getElementById('discover').getBoundingClientRect().top));
  check(`${width} hero: Explore our selection jumps to the homes`, t < 120, String(t));
  });
}
// The slideshow's motion: it moves on by itself after about 7 seconds, stops under the mouse, on focus and with the pause
// button, and stays on one scene when the visitor asks for less motion. A collection's name scrolls to its row.
for (const width of [390, 1440]) {
  projects = SETS.real;
  await guard(`hero motion ${width}`, async keep => { const p = keep(await pageAt(width, 900, 'no-preference')); await p.goto(site); await ready(p);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  await wait(8200);
  const a = await heroState(p);
  check(`${width} hero motion: moves on to The First Address by itself, without announcing it`, a.at === 'first_address' && a.shown === 1 && a.live === 'off', JSON.stringify(a));
  if (width >= 1000) {
    const b = await p.evaluate(() => { const r = document.querySelector('#top .cx-words').getBoundingClientRect(); return [r.left + 10, r.top + 10]; });
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b[0], y: b[1] });
    await wait(8000);
    const h = await heroState(p);
    check(`${width} hero motion: stays put while the mouse is over the hero`, h.at === 'first_address', JSON.stringify(h));
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  }
  await p.click('.cx-play'); await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await p.evaluate(() => document.activeElement.blur());
  await wait(8000);
  const c = await heroState(p);
  check(`${width} hero motion: stays put once paused, and the button says Play`, c.paused && c.at === a.at && await p.evaluate(() => document.querySelector('.cx-play').getAttribute('aria-label')) === 'Play the slideshow', JSON.stringify(c));
  await p.evaluate(() => scrollTo(0, 0));
  await p.click('.cx-slide.is-on .cx-to'); await wait(1400);
  const g = await p.evaluate(() => ({ top: Math.round(document.getElementById('c-first_address').getBoundingClientRect().top), focus: document.activeElement && document.activeElement.id }));
  check(`${width} hero motion: The First Address's name scrolls to its row and moves focus to its title`, g.top >= 0 && g.top < 140 && g.focus === 'c-first_address-h', JSON.stringify(g));
  });
  await guard(`hero reduced motion ${width}`, async keep => { const p = keep(await pageAt(width, 900, 'reduce')); await p.goto(site); await ready(p);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
  await wait(8200);
  const r = await heroState(p);
  const other = await p.evaluate(() => [...document.querySelectorAll('#top .cx-pic:not(.is-on) img')].filter(i => i.currentSrc).length);
  check(`${width} hero reduced motion: one still scene, and the other five pictures are not fetched`, r.at === 'first_look' && other === 0, JSON.stringify({ at: r.at, other }));
  });
}

// 1 Jan 2027: the main menu. Homes takes you to the homes from the homepage and from every other page (it did nothing
// away from the homepage); the other items open their pages; the hero's two actions work.
const homesAt = p => p.evaluate(() => ({ hash: location.hash, home: !document.getElementById('home-view').hidden,
  top: Math.round(document.getElementById('discover').getBoundingClientRect().top), focus: document.activeElement && document.activeElement.id }));
const openMenu = async (p, width) => { if (width < 901) { await p.click('.gnav .menu'); await wait(250); } };
for (const width of [390, 1440]) {
  projects = SETS.real;
  for (const from of ['', '#/yes-test', '#/true-cost', '#/retail-leasing', '#/about', '#/homes', '#home/b1', '#/about/credentials']) {
    await guard(`menu Homes ${width} from ${from || 'the homepage'}`, async keep => { const p = keep(await pageAt(width));
    await p.goto(site + from); await wait(1200);
    if (!from) { await ready(p); await p.evaluate(() => scrollTo(0, 0)); }
    await openMenu(p, width);
    await p.click('#mainnav a[data-to="discover"]'); await wait(1400);
    const r = await homesAt(p);
    check(`${width} menu Homes from ${from || 'the homepage'} lands on the homes`, r.home && r.top >= -4 && r.top < 160, JSON.stringify(r));
    if (width === 390 && from === '#/yes-test') await p.screenshot({ path: `${out}/${label}-menu-homes-390.png` });
    });
  }
  // The other menu items open their pages
  const items = [['#/yes-test', null], ['#/true-cost', null], ['#/retail-leasing', null],
    ['#/about', 'about'], ['#/land-acquisition', 'about'], ['#/partners', 'about'], ['#/about/credentials', 'about']];
  for (const [href, group] of items) {
    await guard(`menu ${href} ${width}`, async keep => { const p = keep(await pageAt(width)); await p.goto(site); await ready(p);
    await openMenu(p, width);
    if (group) { await p.click(`#ngb-${group}`); await wait(200); }
    await p.click(`#mainnav a[href="${href}"]`); await wait(900);
    const r = await p.evaluate(() => ({ hash: location.hash, page: !document.getElementById('page-view').hidden,
      h1: (document.querySelector('#page-view h1') || {}).textContent || '' }));
    check(`${width} menu ${href} opens its page`, r.hash.startsWith(href) && r.page && r.h1.trim().length > 0, JSON.stringify(r));
    });
  }
  await guard(`menu Speak to us ${width}`, async keep => { const p = keep(await pageAt(width)); await p.goto(site); await ready(p);
  await openMenu(p, width);
  await p.click(width < 901 ? '#mainnav a.mcta' : '.gnav .cta[data-speak]'); await wait(700);
  const o = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return { open: !!d, text: d ? d.innerText.slice(0, 80) : '' }; });
  check(`${width} menu Speak to us opens the call-back form`, o.open, JSON.stringify(o));
  });
  await guard(`hero second opinion ${width}`, async keep => { const p = keep(await pageAt(width)); await p.goto(site); await ready(p);
  await p.click('.hx-alt a'); await wait(900);
  const o = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return { open: !!d, hash: location.hash, text: (d || document.getElementById('page-view')).innerText.slice(0, 120) }; });
  check(`${width} hero Get a second opinion opens its form`, (o.open || o.hash === '#/brief/second_opinion') && /What are you unsure about|second opinion/i.test(o.text), JSON.stringify(o));
  });
}

// BL-10: no match, at a phone
{
  projects = SETS.real;
  await guard('no match', async keep => { const p = keep(await pageAt(390)); await p.goto(site); await ready(p);
  await p.select('#discover [data-df="type"]', 'farm'); await wait(200);
  const r = await p.evaluate(() => ({ btns: [...document.querySelectorAll('#discover .btn')].map(b => b.textContent.trim()),
    clears: [...document.querySelectorAll('#discover [data-dfclear]')].filter(b => !b.hidden && b.offsetParent).length, text: document.querySelector('.cl-none')?.innerText || '' }));
  check('no match: one primary action and one Clear filters', r.btns.length === 1 && r.clears === 1 && /We haven't found the right match yet/.test(r.text), JSON.stringify(r));
  await p.evaluate(() => document.querySelector('.cl-none').scrollIntoView({ block: 'center' })); await wait(150);
  await p.screenshot({ path: `${out}/${label}-nomatch-390.png` });
  });
}

await browser.close();
for (const e of errors) results.push(['FAIL', 'page error ' + e]);
const fails = results.filter(r => r[0] === 'FAIL');
for (const r of results) console.log(r[0] + '  ' + r[1]);
console.log(`${results.length - fails.length} passed, ${fails.length} failed`);
fs.writeFileSync(`${out}/${label}-results.txt`, results.map(r => r.join('  ')).join('\n') + `\n${results.length - fails.length} passed, ${fails.length} failed\n`);
process.exitCode = fails.length ? 1 : 0;
