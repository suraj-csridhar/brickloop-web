// BL-022 browser checks: testimonials on the homepage and on property pages, at phone, tablet and desktop widths,
// against a local copy of the site with the database stood in by fixtures. Nothing reaches Supabase.
// Usage: serve the repo (python3 -m http.server 8765), then
// CHROME=<path to a Chrome or chrome-headless-shell> node tests/browser/bl022.mjs http://localhost:8765/index.html . /tmp/bl022-shots
// Needs Playwright (PLAYWRIGHT: path to playwright/index.mjs if it is not installed here).
// The fixture testimonials are test text, not client words; the stand-in photograph is a crop of the site's own city image.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
import fs from 'node:fs';
import path from 'node:path';

const [site, repo, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const img = fs.readFileSync(path.join(repo, 'bengaluru.webp'));
const home = (id, name, extra = {}) => ({ id, name, developer: 'Test Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  configuration: '3 BHK apartments', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction', sales_stage: 'under_construction',
  possession: null, is_sample: false, eoi_open: false, accepts_enquiries: true, rera_number: null, checked_on: '2026-12-18', created_at: '2026-12-18T00:00:00Z',
  listing_media: [], featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [], map_lat: null, map_lng: null, ...extra });
const projects = [home('full', 'Hebbal Test Residences'), home('bare', 'Whitefield Test Villas', { locality: 'Whitefield', micro_market: 'East Bengaluru' })];
const PHOTO = 'testimonials/11111111-2222-4333-8444-555555555555.webp';
const T = (id, extra) => ({ id, state: 'published', dilemma: '', advice: '', outcome: '', featured: false, position: 1, photo_path: null, service: null, given_on: null, project: null, project_id: null, ...extra });
const stories = [
  T('a', { byline: 'Test Client One, Hebbal', quote: 'Test words: they read the sale agreement line by line before we paid anything, and told us which two clauses to ask the developer to change.', featured: true, photo_path: PHOTO, service: 'home_search', given_on: '2026-11-04', project: { name: 'Hebbal Test Residences' }, project_id: 'full',
    dilemma: 'Test text: two homes, one closer to work, one with a clearer title.', advice: 'Test text: take the clearer title and time the drive.', outcome: 'Test text: bought the second, drive is 35 minutes.' }),
  T('b', { byline: 'Test Client Two', quote: 'Test words: no pressure, just the facts.', position: 2, service: 'new_launch', given_on: '2026-10-12', project: { name: 'Hebbal Test Residences' }, project_id: 'full' }),
  T('c', { byline: 'Test Client Three, a name long enough to wrap on a small phone screen', quote: 'Test words: Supercalifragilisticexpialidociousandthensomemoretotestwrapping without breaking the layout.', position: 3 }),
];
let empty = false;
const asked = [], errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function pageAt(width, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 760, isMobile: width < 760 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`${width}: ${m.text()}`); });
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin === new URL(site).origin) return route.continue();
    if (u.hostname.endsWith('supabase.co')) {
      if (u.pathname === '/rest/v1/projects') return route.fulfill({ json: projects });
      if (u.pathname === '/rest/v1/client_stories') {
        asked.push(u.search);
        const only = (u.searchParams.get('project_id') || '').replace(/^eq\./, '');
        const rows = empty ? [] : stories.filter(s => !only || s.project_id === only);
        return route.fulfill({ json: rows.sort((x, y) => (y.featured - x.featured) || (x.position - y.position)).slice(0, 3) });
      }
      if (u.pathname.startsWith('/storage/v1/object/public/listing-images/')) return route.fulfill({ body: img, contentType: 'image/webp' });
      if (u.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    }
    return route.abort();
  });
  return p;
}
const measure = (p, sel) => p.evaluate(sel => {
  const s = document.querySelector(sel), face = s && s.querySelector('.bl-face');
  const wide = [...document.querySelectorAll(sel + ' *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => e.tagName + '.' + e.className);
  return { sw: document.scrollingElement.scrollWidth, iw: innerWidth, shown: !!s && !s.hidden && s.getBoundingClientRect().height > 0,
    cards: s ? s.querySelectorAll('.bl-case').length : 0, text: s ? s.innerText : '', wide,
    face: face ? { w: Math.round(face.getBoundingClientRect().width), loaded: face.complete && face.naturalWidth > 0, radius: getComputedStyle(face).borderRadius } : null,
    quoteFont: s && s.querySelector('blockquote') ? getComputedStyle(s.querySelector('blockquote')).fontFamily : '' };
}, sel);

for (const width of [360, 390, 430, 768, 1024, 1440]) {
  const p = await pageAt(width);
  await p.goto(site);
  await p.waitForSelector('#stories:not([hidden]) .bl-case', { timeout: 15000 });
  await p.locator('#stories').scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  const h = await measure(p, '#stories');
  check(`${width}px homepage: no sideways scroll`, h.sw <= h.iw, `(${h.sw} vs ${h.iw}${h.wide.length ? ', wide: ' + h.wide.join(' ') : ''})`);
  check(`${width}px homepage: three testimonials, featured first`, h.cards === 3 && h.text.indexOf('Test Client One') < h.text.indexOf('Test Client Two'));
  check(`${width}px homepage: photo loads, square corners, ${width <= 520 ? 64 : 96}px`, !!h.face && h.face.loaded && h.face.radius === '0px' && h.face.w === (width <= 520 ? 64 : 96), JSON.stringify(h.face));
  check(`${width}px homepage: words in Newsreader`, /Newsreader/.test(h.quoteFont), `(${h.quoteFont})`);
  await p.locator('#stories').screenshot({ path: `${out}/home-${width}.png` });

  await p.goto(site + '#home/full');
  await p.waitForSelector('#p-said:not([hidden]) .bl-case', { timeout: 15000 });
  await p.locator('#p-said').scrollIntoViewIfNeeded();
  await p.waitForTimeout(400);
  const f = await measure(p, '#p-said');
  check(`${width}px property page: no sideways scroll`, f.sw <= f.iw, `(${f.sw} vs ${f.iw}${f.wide.length ? ', wide: ' + f.wide.join(' ') : ''})`);
  check(`${width}px property page: its two testimonials, no unlinked one, no repeated home name`, f.cards === 2 && !/Test Client Three/.test(f.text) && !/Hebbal Test Residences/.test(f.text));
  check(`${width}px property page: photo loads at ${width <= 520 ? 64 : 96}px`, !!f.face && f.face.loaded && f.face.w === (width <= 520 ? 64 : 96), JSON.stringify(f.face));
  await p.locator('#p-said').screenshot({ path: `${out}/property-${width}.png` });

  await p.goto(site + '#home/bare');
  await p.waitForSelector('#prop-view:not([hidden]) #p-h', { timeout: 15000 });
  await p.waitForTimeout(500);
  const b = await measure(p, '#p-said');
  check(`${width}px property with none: no section`, !b.shown && b.cards === 0);
  await p.context().close();
}

// Nothing published anywhere: both sections stay out of sight.
empty = true;
const e = await pageAt(390);
await e.goto(site);
await e.waitForTimeout(2500);
const eh = await measure(e, '#stories');
check('nothing published: homepage section hidden', !eh.shown && eh.cards === 0);
await e.goto(site + '#home/full');
await e.waitForSelector('#prop-view:not([hidden]) #p-h', { timeout: 15000 });
await e.waitForTimeout(500);
check('nothing published: property section hidden', !(await measure(e, '#p-said')).shown);
await e.context().close();
await browser.close();

check('no request asks for consent or staff fields', asked.length > 0 && !asked.some(q => /consent|permission|edited_by|approved_by/.test(q)));
for (const [s, t] of results) console.log(`${s} ${t}`);
console.log(errors.length ? 'Script errors:\n' + errors.join('\n') : 'No script errors');
console.log(`${results.filter(x => x[0] === 'ok').length} of ${results.length} checks passed`);
process.exitCode = results.some(x => x[0] === 'FAIL') || errors.length ? 1 : 0;
