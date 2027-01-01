// Residential discovery (1 Jan 2027) at phone, tablet and desktop widths: cards per row, sideways scroll and arrows, the
// single-home layout, First Look's empty state, no page overflow, and the property page's two actions.
// Runs against a local copy of the site with the database stood in by fixtures; nothing reaches Supabase.
// Usage: serve the repo (python3 -m http.server 8765), then
// node tests/browser/collections.mjs http://localhost:8765/index.html . /tmp/coll-shots
// Needs puppeteer (PUPPETEER: path to puppeteer's index if it is not installed here). Fixture text is test text, not listings.
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';
import path from 'node:path';

const [site, repo, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const img = fs.readFileSync(path.join(repo, 'bengaluru.webp'));
const photo = n => [{ kind: 'photo', path: `p/${n}.webp`, thumb_path: `p/${n}-t.webp`, caption: '', position: 1, width: 1600, height: 1067, bytes: 1, file_name: null }];
const home = (id, name, coll, extra = {}) => ({ id, name, developer: 'Test Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  property_subtype: 'apartment', homepage_collection: coll, launch_classification: null, collection_order: null,
  configuration: '3 BHK apartments', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction', sales_stage: 'under_construction',
  possession: 'Possession Dec 2028', is_sample: false, eoi_open: false, eoi_route: null, accepts_enquiries: true, rera_number: 'PRM/KA/RERA/TEST', checked_on: '2026-12-18',
  created_at: '2026-12-18T00:00:00Z', listing_media: photo(id), featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [],
  map_lat: null, map_lng: null, selection_reason: 'Test reason.', selection_compromise: 'Test compromise.', ...extra });
const many = [...Array(8)].map((_, i) => home('r' + i, 'Test Row Home ' + (i + 1), 'room_to_grow'));
const SETS = {
  full: [home('f1', 'Test Launch', 'first_look', { launch_classification: 'eoi', sales_stage: 'pre_launch', price_label: null, price_from_inr: null }),
    home('f2', 'Test New Launch', 'first_look', { launch_classification: 'newly_launched' }),
    home('s1', 'Test Single', 'first_address'), ...many, home('u1', 'Test Uncategorised', null)],
  noLaunch: [home('s1', 'Test Single', 'first_address')],
};
let projects = SETS.full;
const errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function pageAt(width, height = 900) {
  const p = await browser.newPage();
  await p.setViewport({ width, height, deviceScaleFactor: width < 760 ? 2 : 1, isMobile: width < 760, hasTouch: width < 760 });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`${width}: ${m.text()}`); });
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = new URL(r.url());
    if (u.origin === new URL(site).origin) return r.continue();
    if (u.hostname.endsWith('supabase.co')) {
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers });
      if (u.pathname === '/rest/v1/projects') return r.respond({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(projects) });
      if (u.pathname.startsWith('/storage/v1/object/public/listing-images/')) return r.respond({ status: 200, headers, contentType: 'image/webp', body: img });
      if (u.pathname.startsWith('/rest/v1/')) return r.respond({ status: 200, headers, contentType: 'application/json', body: '[]' });
      return r.respond({ status: 200, headers, contentType: 'application/json', body: '{}' });
    }
    return r.abort();
  });
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const ready = p => p.waitForSelector('#discover section.cl', { timeout: 15000 });
const look = p => p.evaluate(() => {
  const row = document.querySelector('#c-room_to_grow .cl-row'), cards = [...row.querySelectorAll('.cc')];
  const rw = row.getBoundingClientRect().width, cw = cards[0].getBoundingClientRect().width;
  const arr = [...document.querySelectorAll('#c-room_to_grow .cl-arr')];
  const vis = e => !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e.parentElement).display !== 'none' && e.getBoundingClientRect().width > 0;
  const one = document.querySelector('#c-first_address .cl-one .cc');
  return {
    sw: document.scrollingElement.scrollWidth, iw: innerWidth, perRow: +(rw / cw).toFixed(2),
    arrows: arr.map(vis), prevDisabled: arr[0] && arr[0].disabled,
    oneWide: one ? Math.round(one.getBoundingClientRect().width) : 0, rowWidth: Math.round(rw),
    radius: getComputedStyle(cards[0].querySelector('.cc-img')).borderTopLeftRadius,
    keys: [...document.querySelectorAll('#discover section.cl')].map(s => s.dataset.key),
    uncategorised: !!document.querySelector('#discover a.cover[href="#home/u1"]'),
  };
});

for (const [width, lo, hi] of [[390, 1.4, 2.1], [768, 2.9, 4.1], [1024, 2.9, 4.1], [1440, 4.9, 6.1]]) {
  projects = SETS.full;
  const p = await pageAt(width); await p.goto(site); await ready(p); await wait(300);
  const r = await look(p);
  check(`${width} no sideways overflow on the page`, r.sw <= r.iw, `${r.sw} > ${r.iw}`);
  check(`${width} cards per row between ${lo} and ${hi}`, r.perRow >= lo && r.perRow <= hi, String(r.perRow));
  check(`${width} First Look first, uncategorised home kept off the homepage`, r.keys[0] === 'first_look' && !r.uncategorised, JSON.stringify(r.keys));
  check(`${width} images have rounded corners`, parseFloat(r.radius) > 0, r.radius);
  check(`${width} a single home uses the wider layout`, r.oneWide > r.rowWidth / (width < 760 ? 1.9 : 3), `${r.oneWide} of ${r.rowWidth}`);
  if (width >= 760) {
    check(`${width} arrows shown, previous greyed at the start`, r.arrows.every(Boolean) && r.prevDisabled, JSON.stringify(r.arrows));
    await p.click('#c-room_to_grow .cl-arr[data-dir="1"]'); await wait(500);
    const s = await p.evaluate(() => document.querySelector('#c-room_to_grow .cl-row').scrollLeft);
    check(`${width} the next arrow moves the row`, s > 0, String(s));
  } else {
    await p.evaluate(() => { const row = document.querySelector('#c-room_to_grow .cl-row'); row.scrollLeft = row.clientWidth; });
    await wait(200);
    const s = await p.evaluate(() => document.querySelector('#c-room_to_grow .cl-row').scrollLeft);
    check(`${width} the row scrolls sideways`, s > 0, String(s));
  }
  await p.evaluate(() => document.querySelector('#discover').scrollIntoView());
  await p.screenshot({ path: `${out}/collections-${width}.png` });
  // The property page: brochure first, then an advisor; a pre-launch First Look home asks for interest instead
  await p.goto(site + '#home/s1'); await wait(800);
  const a = await p.evaluate(() => ({ sub: (document.querySelector('#prop-view form.lead') || {}).dataset?.intent, advisor: !!document.querySelector('#prop-view .xp-alt [data-lead="callback"]') }));
  check(`${width} project page leads with the brochure and offers an advisor`, a.sub === 'brochure' && a.advisor, JSON.stringify(a));
  await p.goto(site + '#home/f1'); await wait(800);
  const b = await p.evaluate(() => (document.querySelector('#prop-view form.lead') || {}).dataset?.intent);
  check(`${width} a pre-launch First Look home asks for interest`, b === 'interest', String(b));
  await p.close();
}

// First Look with no launch: stays on the page with its note and Notify me
{
  projects = SETS.noLaunch;
  const p = await pageAt(390); await p.goto(site); await ready(p);
  const r = await p.evaluate(() => ({ keys: [...document.querySelectorAll('#discover section.cl')].map(s => s.dataset.key), text: document.querySelector('#c-first_look').innerText }));
  check('First Look stays with Waiting for the next launch near you? and Notify me', r.keys[0] === 'first_look' && /Waiting for the next launch near you\?/.test(r.text) && /Notify me/.test(r.text), JSON.stringify(r));
  await p.close();
}

await browser.close();
for (const e of errors) results.push(['FAIL', 'page error ' + e]);
const fails = results.filter(r => r[0] === 'FAIL');
for (const r of results) console.log(r[0] + '  ' + r[1]);
console.log(`${results.length - fails.length} passed, ${fails.length} failed`);
process.exitCode = fails.length ? 1 : 0;
