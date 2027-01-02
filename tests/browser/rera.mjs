// 2 Jan 2027: the project page's "K-RERA registration" and "Last checked by Brickloop" columns at 320 to 1920px.
// A long K-RERA number (with a phase note) must stay inside its own column: it never runs under the date, both columns
// start at the same top when they share a line, and below 560px the two stack. A short number sits beside the date.
// Runs against a local copy of the site with the database stood in by test fixtures; nothing reaches Supabase.
// Usage: serve the repo (python3 -m http.server 8765), then
//   node tests/browser/rera.mjs http://localhost:8765/index.html /tmp/shots [label]
// Needs puppeteer (PUPPETEER: path to puppeteer's index, or tests/browser/cdp.mjs, if puppeteer is not installed here).
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';

const [site, out, label = 'after'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const WIDTHS = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8vn/5fwAH+AMfXtw1SQAAAABJRU5ErkJggg==', 'base64');
const photo = n => [{ kind: 'photo', path: `p/${n}.png`, thumb_path: `p/${n}-t.png`, caption: '', position: 0, width: 1600, height: 1371, bytes: 1, file_name: null, review_state: 'approved' }];
const home = (id, name, rera) => ({ id, name, developer: 'Test Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  property_subtype: 'apartment', homepage_collection: 'room_to_grow', launch_classification: null, collection_order: null,
  configuration: '2 and 3 BHK', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction', sales_stage: 'under_construction',
  possession: 'Possession Dec 2028', possession_status: 'expected', possession_date: '2028-12-31', possession_precision: 'month', possession_registered: false, possession_phases: [],
  display_location: null, rera_verified_on: '2026-12-31', developer_eoi_status: 'not_open', eoi_opens_on: null, eoi_closes_on: null,
  brochure_availability: null, layout_availability: null, research: {},
  is_sample: false, eoi_open: false, eoi_route: null, accepts_enquiries: true, rera_number: rera, checked_on: '2026-12-31',
  created_at: '2026-12-31T00:00:00Z', listing_media: photo(id), featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [],
  map_lat: null, map_lng: null, selection_reason: null, selection_compromise: null, development: {}, strengths: [], suits: null, sources: ['s'] });
// Test fixtures shaped like the number in the reported screenshot, never published
const projects = [home('longrera', 'Test Long Registration', 'PRM/KA/RERA/1250/304/PR/310526/008634 (Phase 1)'),
  home('shortrera', 'Test Short Registration', 'PRM/KA/RERA/TEST')];
const errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra && !cond ? ' ' + extra : '')]);

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function pageAt(width) {
  const p = await browser.newPage();
  await p.setViewport({ width, height: width < 760 ? 844 : 900, deviceScaleFactor: 1, isMobile: width < 760, hasTouch: width < 760 });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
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
const measure = p => p.evaluate(() => {
  const dl = document.querySelector('#p-docs .xdev');
  if (!dl) return null;
  const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const [a, b] = [...dl.children];
  // The text itself: a range over each value, so a value that spills past its column is caught even if the box is not
  const text = e => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const ddA = a.querySelector('dd'), ddB = b.querySelector('dd');
  return { A: box(a), B: box(b), tA: text(ddA), tB: text(ddB), dtA: box(a.querySelector('dt')), dtB: box(b.querySelector('dt')),
    spillA: ddA.scrollWidth - ddA.clientWidth, spillB: ddB.scrollWidth - ddB.clientWidth,
    rera: ddA.textContent, W: document.documentElement.clientWidth, sw: document.scrollingElement.scrollWidth };
});

for (const width of WIDTHS) {
  for (const id of ['longrera', 'shortrera']) {
    const tag = `${width} ${id === 'longrera' ? 'long' : 'short'} K-RERA number`;
    let p;
    try {
      p = await pageAt(width);
      await p.goto(site + '#home/' + id);
      await p.waitForSelector('#p-docs .xdev', { timeout: 15000 });
      await wait(300);
      const m = await measure(p);
      const sameLine = Math.abs(m.A.t - m.B.t) < 2;
      check(`${tag}: the number reads in full`, m.rera === projects.find(x => x.id === id).rera_number, m.rera);
      check(`${tag}: no page overflow`, m.sw <= m.W, `${m.sw} > ${m.W}`);
      check(`${tag}: the number stays inside its column`, m.spillA <= 1 && m.tA.r <= m.A.r + 1, `spill ${m.spillA}, text right ${Math.round(m.tA.r)} > column ${Math.round(m.A.r)}`);
      check(`${tag}: the date stays inside its column`, m.spillB <= 1 && m.tB.r <= m.B.r + 1, `spill ${m.spillB}`);
      check(`${tag}: the two values never overlap`, m.tA.r <= m.tB.l + 1 || m.tA.b <= m.tB.t + 1, JSON.stringify([m.tA, m.tB]));
      if (sameLine) check(`${tag}: side by side, the labels and values start at the same top`, Math.abs(m.dtA.t - m.dtB.t) < 1 && Math.abs(m.tA.t - m.tB.t) < 2, JSON.stringify([m.dtA.t, m.dtB.t, m.tA.t, m.tB.t]));
      else check(`${tag}: stacked, the date sits below the number`, m.B.t >= m.A.b - 1, JSON.stringify([m.A, m.B]));
      if (width < 560) check(`${tag}: below 560px the two facts stack`, !sameLine);
      if (width >= 768 && id === 'shortrera') check(`${tag}: at 768px and up a short number sits beside the date`, sameLine);
      if (width >= 1024 && id === 'longrera') check(`${tag}: at 1024px and up the long number sits beside the date`, sameLine);
      if ([320, 390, 768, 1440, 1920].includes(width)) {
        await p.evaluate(() => document.querySelector('#p-docs').scrollIntoView());
        await wait(150);
        await p.screenshot({ path: `${out}/${label}-rera-${id}-${width}.png` });
      }
    } catch (e) { results.push(['FAIL', `${tag}: ${String(e.message).split('\n')[0]}`]); } finally { if (p) await p.close(); }
  }
}

await browser.close();
for (const e of errors) results.push(['FAIL', 'page error ' + e]);
const fails = results.filter(r => r[0] === 'FAIL');
for (const r of results) console.log(r[0] + '  ' + r[1]);
console.log(`${results.length - fails.length} passed, ${fails.length} failed`);
fs.writeFileSync(`${out}/${label}-rera-results.txt`, results.map(r => r.join('  ')).join('\n') + `\n${results.length - fails.length} passed, ${fails.length} failed\n`);
process.exitCode = fails.length ? 1 : 0;
