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
  const [lo, hi] = width < 744 ? [1.05, 1.25] : width < 1128 ? [2, 2.2] : [3.95, 4.05];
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
    check(`${k} homes at ${width}: image shape 1:1`, Math.abs(r.ratio - 1) < 0.03, String(r.ratio)); // 2 Jan 2027, Airbnb style guide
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

// 1 Jan 2027: the still ink hero (replaces the BL-05 scroll story, which is kept on archive/animated-hero-2027-01-01).
// At each width: nothing moves, the page does not scroll sideways, each headline line stays on one line, both actions are on
// the first screen, the words stay clear of the drawing's buildings, and the homes follow straight after the hero.
for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
  projects = SETS.real;
  await guard(`hero ${width}`, async keep => { const p = keep(await pageAt(width, height, 'no-preference')); await p.goto(site); await ready(p); await wait(600);
  const r = await p.evaluate(() => {
    const hero = document.getElementById('top'), d = document.getElementById('discover'), img = hero.querySelector('.city img');
    const go = document.querySelector('.hx-go'), alt = document.querySelector('.hx-alt a'), h1 = document.getElementById('vh-h'), acts = hero.querySelector('.actions');
    const fs = parseFloat(getComputedStyle(h1).fontSize);
    const lines = [...h1.querySelectorAll('.ln')].map(l => { const rg = document.createRange(); rg.selectNodeContents(l); return new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size; });
    const a = acts.getBoundingClientRect(), i = img.getBoundingClientRect(), hb = hero.getBoundingClientRect();
    const phone = innerWidth < 700;
    // On wider screens the drawing sits behind the words; its low buildings start about 65% of the way down it
    const clear = phone ? i.top >= a.bottom - 1 : a.bottom <= i.top + i.height * 0.62;
    return { overflow: document.documentElement.scrollWidth - innerWidth, lines, fs: Math.round(fs),
      go: go.getBoundingClientRect().bottom <= innerHeight, alt: alt.getBoundingClientRect().bottom <= innerHeight,
      still: !document.querySelector('#top canvas, .day-cap, script[src*="day.js"]') && !document.documentElement.classList.contains('day'),
      clear, gap: Math.round(d.getBoundingClientRect().top - hb.bottom), art: img.currentSrc.split('/').pop(), artW: Math.round(i.width), artH: Math.round(i.height),
      eyebrow: hero.querySelector('.kicker').textContent.replace(/\s+/g, ' ').trim() };
  });
  check(`${width} hero: still, with no scroll animation`, r.still, JSON.stringify(r));
  check(`${width} hero: no sideways scroll`, r.overflow <= 0, JSON.stringify(r));
  check(`${width} hero: "Homes." and "Considered differently." each on one line`, r.lines.length === 2 && r.lines.every(n => n === 1), JSON.stringify(r));
  check(`${width} hero: Explore our selection and Get a second opinion on the first screen`, r.go && r.alt, JSON.stringify(r));
  check(`${width} hero: the words stay clear of the drawing's buildings`, r.clear, JSON.stringify(r));
  check(`${width} hero: the drawing has loaded`, /skyline-\d+\.webp/.test(r.art), JSON.stringify(r));
  check(`${width} hero: the homes follow straight after the hero`, Math.abs(r.gap) <= 2, JSON.stringify(r));
  await p.screenshot({ path: `${out}/${label}-hero-${width}.png` });
  await p.click('.hx-go'); await wait(400);
  const t = await p.evaluate(() => Math.round(document.getElementById('discover').getBoundingClientRect().top));
  check(`${width} hero: Explore our selection jumps to the homes`, t < 120, String(t));
  });
}

// 1 Jan 2027: the main menu. Explore (Homes until 2 Jan) takes you to the homes from the homepage and from every other page (it did nothing
// away from the homepage); the other items open their pages; the hero's two actions work.
const homesAt = p => p.evaluate(() => ({ hash: location.hash, home: !document.getElementById('home-view').hidden,
  top: Math.round(document.getElementById('discover').getBoundingClientRect().top), focus: document.activeElement && document.activeElement.id }));
const openMenu = async (p, width) => { if (width < 901) { await p.click('.gnav .menu'); await wait(250); } };
for (const width of [390, 1440]) {
  projects = SETS.real;
  for (const from of ['', '#/yes-test', '#/true-cost', '#/retail-leasing', '#/about', '#/homes', '#home/b1', '#/about/credentials']) {
    await guard(`menu Explore ${width} from ${from || 'the homepage'}`, async keep => { const p = keep(await pageAt(width));
    await p.goto(site + from); await wait(1200);
    if (!from) { await ready(p); await p.evaluate(() => scrollTo(0, 0)); }
    await openMenu(p, width);
    await p.click('#mainnav a[data-to="discover"]'); await wait(1400);
    const r = await homesAt(p);
    check(`${width} menu Explore from ${from || 'the homepage'} lands on the homes`, r.home && r.top >= -4 && r.top < 160, JSON.stringify(r));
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
