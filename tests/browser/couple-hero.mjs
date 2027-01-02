// MOCKUP (2 Jan 2027): photographs the couple hero mockup at phone, tablet and desktop widths, with homes below it, in headless Chrome.
// Same stand-in database as defects.mjs (test fixtures, nothing reaches Supabase, no lead is sent).
// Usage: serve the repo (python3 -m http.server 8765), then node tests/browser/couple-hero.mjs http://localhost:8765/index.html /tmp/shots
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';

const [site, out] = process.argv.slice(2);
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
projects = SETS.n6;
// [width, height, name, query]
const SHOTS = [[1440, 900, 'desktop-1440', ''], [1440, 1040, 'desktop-1440-with-homes', ''], [1920, 1080, 'desktop-1920', ''], [1280, 800, 'desktop-1280', ''],
  [1180, 820, 'desktop-1180', ''], [1440, 900, 'desktop-1440-figtree', '?font=figtree'], [1024, 1366, 'tablet-1024', ''], [768, 1024, 'tablet-768', ''],
  [390, 844, 'phone-390', ''], [390, 1500, 'phone-390-tall', ''], [360, 780, 'phone-360', ''], [390, 844, 'phone-390-figtree', '?font=figtree']];
for (const [w, h, name, q] of SHOTS) {
  const p = await pageAt(w, h);
  try {
    await p.goto(site.replace('index.html', 'index.html' + q));
    await p.waitForSelector('#discover section.cl', { timeout: 15000 }).catch(() => {});
    await p.evaluate(() => document.fonts.ready);
    for (let t = 0; t < 60; t++) { if (await p.evaluate(() => { const i = document.querySelector('#top .scene img'); return !!(i && i.complete && i.naturalWidth > 0); })) break; await wait(250); }
    await wait(400);
    const m = await p.evaluate(() => {
      const q = s => document.querySelector(s), r = e => e.getBoundingClientRect();
      const h1 = q('#top h1'), lines = [...h1.querySelectorAll('.ln')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().right); });
      const font = getComputedStyle(q('#top .intro')).fontFamily.split(',')[0];
      return { W: document.documentElement.clientWidth, sw: document.scrollingElement.scrollWidth, hero: Math.round(r(q('#top')).height),
        h1px: getComputedStyle(h1).fontSize, lineRight: lines, opening: Math.round(r(q('#top .opening')).right), btns: [...document.querySelectorAll('#top .actions a')].map(a => Math.round(r(a).bottom)),
        discoverTop: Math.round(r(q('#discover')).top), font };
    });
    results.push([m.sw <= m.W ? 'ok' : 'FAIL', `${name}: ${JSON.stringify(m)}`]);
    await p.screenshot({ path: `${out}/${name}.png` });
  } catch (e) { results.push(['FAIL', `${name}: ${e.message.split('\n')[0]}`]); }
  await p.close();
}
await browser.close();
for (const [s, t] of results) console.log(s, t);
console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'no page errors');
