// BL-029 browser checks: the homepage link to every testimonial, the #/experiences page (with and without photos,
// long names and words, none published, database down) and the property scope line, at phone, tablet and desktop widths.
// Local copy of the site with the database stood in by fixtures. Nothing reaches Supabase. Fixture text is test text.
// Usage: serve the repo (python3 -m http.server 8765), then
// CHROME=<path to a Chrome or chrome-headless-shell> node tests/browser/bl029.mjs http://localhost:8765/index.html . /tmp/bl029-shots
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
  T('d', { byline: 'Test Client Four', quote: 'Test words: short.', position: 4 }),
  T('e', { byline: 'T. F.', quote: 'Test words: initials only.', position: 5, given_on: '2026-09-01' }),
];
let empty = false, down = false;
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
        if (down) return route.fulfill({ status: 503, json: {} });
        const rows = (empty ? [] : stories.filter(s => !only || s.project_id === only)).sort((x, y) => (y.featured - x.featured) || (x.position - y.position));
        const limit = +(u.searchParams.get('limit') || 1000), shown = rows.slice(0, limit);
        return route.fulfill({ json: shown, headers: { 'content-range': `0-${Math.max(shown.length - 1, 0)}/${rows.length}`, 'access-control-expose-headers': 'Content-Range' } });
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
  empty = false; down = false;
  const p = await pageAt(width);
  await p.goto(site);
  await p.waitForSelector('#stories:not([hidden]) .bl-case', { timeout: 15000 });
  await p.locator('#stories').scrollIntoViewIfNeeded();
  const h = await measure(p, '#stories');
  const more = await p.evaluate(() => { const a = document.querySelector('#stories .bl-more a'); return a && { t: a.textContent, h: a.getAttribute('href') }; });
  check(`${width}px homepage: three shown and a link to all five`, h.cards === 3 && more && more.t === 'All client experiences (5)' && more.h === '#/experiences', JSON.stringify(more));
  check(`${width}px homepage: no sideways scroll`, h.sw <= h.iw, `(${h.sw} vs ${h.iw})`);

  await p.click('#stories .bl-more a');
  await p.waitForSelector('#xp-all .bl-case', { timeout: 15000 });
  await p.waitForTimeout(400);
  const a = await measure(p, '#xp-all');
  const order = await p.evaluate(() => [...document.querySelectorAll('#xp-all .bl-by')].map(b => b.childNodes[0].textContent.trim()));
  check(`${width}px all page: five in the chosen order`, a.cards === 5 && order[0] === 'Test Client One, Hebbal' && order[4] === 'T. F.', JSON.stringify(order));
  check(`${width}px all page: no sideways scroll with long names and words`, a.sw <= a.iw, `(${a.sw} vs ${a.iw}${a.wide.length ? ', wide: ' + a.wide.join(' ') : ''})`);
  const pics = await p.evaluate(() => [...document.querySelectorAll('#xp-all .bl-case')].map(c => !!c.querySelector('img')));
  check(`${width}px all page: a portrait only where there is a photograph`, pics.filter(Boolean).length === 1 && pics[0], JSON.stringify(pics));
  check(`${width}px all page: square photo corners`, !!a.face && a.face.radius === '0px' && a.face.loaded, JSON.stringify(a.face));
  await p.screenshot({ path: `${out}/all-${width}.png`, fullPage: true });

  await p.goto(site + '#home/full');
  await p.waitForSelector('#p-said:not([hidden]) .bl-case', { timeout: 15000 });
  await p.locator('#p-said').scrollIntoViewIfNeeded();
  const pr = await measure(p, '#p-said');
  check(`${width}px property: scope line under the heading`, /did not develop or build this home and does not guarantee it/.test(pr.text));
  check(`${width}px property: only this home's testimonials`, pr.cards === 2 && !/Test Client Three/.test(pr.text));
  check(`${width}px property: no sideways scroll`, pr.sw <= pr.iw);
  await p.locator('#p-said').screenshot({ path: `${out}/property-${width}.png` });

  empty = true;
  await p.goto(site + '#/experiences');
  await p.waitForFunction(() => /No client experiences are published yet/.test(document.getElementById('xp-all')?.textContent || ''), null, { timeout: 15000 });
  await p.goto(site);
  await p.waitForTimeout(1500);
  check(`${width}px none published: homepage section hidden`, await p.evaluate(() => document.querySelector('#stories').hidden));
  empty = false; down = true;
  await p.goto(site + '#/experiences');
  await p.waitForFunction(() => /could not be loaded/.test(document.getElementById('xp-all')?.textContent || ''), null, { timeout: 15000 });
  check(`${width}px database down: plain message, no empty cards`, await p.evaluate(() => !document.querySelector('#xp-all .bl-case')));
  await p.context().close();
}
check('no request for consent or staff fields', asked.every(s => !/consent|permission|edited_by|approved_by|review_note/.test(decodeURIComponent(s))));
await browser.close();
for (const [s, n] of results) console.log(s, n);
console.log(errors.length ? 'Script errors:\n' + errors.join('\n') : 'No script errors');
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(`${results.length - failed} of ${results.length} checks passed`);
process.exit(failed || errors.length ? 1 : 0);
