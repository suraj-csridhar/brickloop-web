// BL-020 browser checks against a local copy of the site, with the database stood in by fixtures.
// Usage: serve the repo (python3 -m http.server 8765), then
// CHROME=<path to a Chrome or chrome-headless-shell> node tests/browser/bl020.mjs http://localhost:8765/index.html . /tmp/bl020-shots
// Needs Playwright. Every database and outside request is answered by the fixtures below; nothing reaches Supabase.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright'); // PLAYWRIGHT: path to playwright/index.mjs if it is not installed here
import fs from 'node:fs';
import path from 'node:path';

const [site, repo, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const img = fs.readFileSync(path.join(repo, 'img/hero/golden-1600.webp'));
const media = [
  { kind: 'photo', path: 'full/a.webp', thumb_path: 'full/a-s.webp', caption: 'Tower from the park', position: 0, width: 1600, height: 1067 },
  { kind: 'render', path: 'full/b.webp', thumb_path: 'full/b-s.webp', caption: 'Clubhouse', position: 1 },
  { kind: 'floor_plan', path: 'full/p.webp', thumb_path: 'full/p-s.webp', caption: '3 BHK, 1,650 sq ft', position: 3 },
  { kind: 'brochure', path: 'full/b.pdf', file_name: 'Full Home brochure.pdf', bytes: 2400000, position: 0 },
];
const rows = [
  { id: 'full', name: 'Hebbal Lakeview Residences', developer: 'Test Developer Private Limited', locality: 'Hebbal', micro_market: 'North Bengaluru',
    home_type: 'apartment', configuration: '2, 3 and 4 BHK apartments', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction',
    sales_stage: 'under_construction', possession: 'Possession Dec 2028', is_sample: false, eoi_open: false, accepts_enquiries: true,
    rera_number: 'PRM/KA/RERA/1251/309/PR/000000/000000', checked_on: '2026-12-18', created_at: '2026-12-18T00:00:00Z', listing_media: media,
    featured: false, featured_order: null, life_profile: null,
    amenities: ['Clubhouse', 'Swimming pool', 'Gym', "Children's play area", 'Jogging track', 'Indoor games room', 'Power backup for common areas', 'EV charging points'],
    specifications: ['Structure: RCC framed, earthquake resistant', 'Flooring: Vitrified tiles in living and bedrooms', 'Kitchen: Granite counter with stainless steel sink', 'Doors: Teak frame main door', 'Electrical: Concealed copper wiring with modular switches', 'Rainwater harvesting and a sewage treatment plant'],
    map_lat: 13.035542, map_lng: 77.597022 },
  { id: 'bare', name: 'Whitefield Villa Project With A Long Name', developer: 'Test Developer', locality: 'Whitefield', micro_market: 'East Bengaluru',
    home_type: 'villa', configuration: null, price_label: null, construction_status: null, sales_stage: 'ready_to_move', possession: null,
    is_sample: false, accepts_enquiries: true, rera_number: null, checked_on: '2026-12-18', created_at: '2026-12-19T00:00:00Z', listing_media: [],
    amenities: [], specifications: [], map_lat: null, map_lng: null },
];
const leads = [], errors = [];
const results = [];
const check = (name, cond, extra = '') => { results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]); };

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
      if (u.pathname === '/rest/v1/projects') return route.fulfill({ json: rows });
      if (u.pathname === '/rest/v1/rpc/submit_lead') { leads.push(JSON.parse(route.request().postData())); return route.fulfill({ json: 'BL-TEST-0001' }); }
      if (u.pathname.startsWith('/storage/v1/object/public/listing-images/')) return route.fulfill({ body: img, contentType: 'image/webp' });
      if (u.pathname.startsWith('/storage/')) return route.fulfill({ body: '%PDF-1.4', contentType: 'application/pdf' });
      if (u.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    }
    if (u.hostname === 'www.openstreetmap.org') return route.fulfill({ body: '<html><body style="margin:0;background:#dde">map stand-in</body></html>', contentType: 'text/html' });
    return route.abort();
  });
  return p;
}

for (const width of [360, 390, 430, 768, 1024, 1440]) {
  const p = await pageAt(width);
  await p.goto(site + '#home/full');
  await p.waitForSelector('#prop-view:not([hidden]) #p-h', { timeout: 15000 });
  await p.waitForTimeout(600);
  const m = await p.evaluate(() => ({
    sw: document.scrollingElement.scrollWidth, iw: innerWidth,
    h1: document.querySelector('#p-h').textContent,
    galleryLoaded: [...document.querySelectorAll('#prop-view .xg img')].some(i => i.complete && i.naturalWidth > 0),
    facts: document.querySelectorAll('#prop-view .xp-facts div').length,
    factsOverflow: [...document.querySelectorAll('#prop-view .xp-facts dd')].some(d => d.scrollWidth > d.clientWidth + 1),
    amen: document.querySelectorAll('#p-feat .xam li').length,
    specLabel: (document.querySelector('#p-feat .xspec dt') || {}).textContent,
    mapH: (document.querySelector('.mapreal') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height,
    waBar: (() => { const a = document.querySelector('.lnav a.wa'); return !!a && getComputedStyle(a).display !== 'none'; })(),
    phoneBar: (() => { const b = document.querySelector('#abar'); return !!b && getComputedStyle(b).display !== 'none' && !b.hidden; })(),
    tools: [...document.querySelectorAll('.xtools a')].map(a => a.getAttribute('href')),
    wide: [...document.querySelectorAll('#prop-view *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 3).map(e => e.tagName + '.' + e.className),
  }));
  check(`${width}px full: no sideways scroll`, m.sw <= m.iw, `(${m.sw} vs ${m.iw}${m.wide.length ? ', wide: ' + m.wide.join(' ') : ''})`);
  check(`${width}px full: gallery photo loads`, m.galleryLoaded);
  check(`${width}px full: four facts, none cut off`, m.facts === 4 && !m.factsOverflow);
  check(`${width}px full: 8 amenities and labelled specifications`, m.amen === 8 && m.specLabel === 'Structure');
  check(`${width}px full: map shows`, m.mapH > 150, `(${Math.round(m.mapH)}px)`);
  check(`${width}px full: YES Test and True Cost links, no Compare (30 Dec)`, m.tools.length === 2 && !m.tools.some(h => /compare/.test(h)));
  check(`${width}px full: WhatsApp ${width < 760 ? 'in the phone bar' : 'in the page bar'}`, width < 760 ? m.phoneBar && !m.waBar : m.waBar);

  // Gallery viewer
  await p.click('#prop-view .xg-all');
  await p.waitForTimeout(200);
  const lb = await p.evaluate(() => ({ open: document.querySelector('.lbox').open, n: document.querySelector('.lbox .lbn').textContent }));
  check(`${width}px gallery opens full screen with 2 approved images`, lb.open && lb.n === '1 of 2');
  await p.keyboard.press('ArrowRight');
  const cap = await p.textContent('.lbox figcaption');
  check(`${width}px viewer: next image is the labelled render`, /^Developer render/.test(cap));
  await p.keyboard.press('Escape');

  // Site visit enquiry: the page bar on larger screens, the phone bar on phones
  const sel = width < 760 ? '#abar .go' : '.lnav [data-lead="site_visit"]';
  const onTop = await p.evaluate(s => { const b = document.querySelector(s), r = b.getBoundingClientRect(); return b.textContent + '|' + (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b); }, sel);
  check(`${width}px Book a visit is on top and reads "Book a visit"`, onTop === 'Book a visit|true', `(${onTop})`);
  await p.evaluate(s => document.querySelector(s).click(), sel);
  await p.waitForTimeout(300);
  const sheet = p.locator('form.lead:visible').last();
  await sheet.locator('input[name=name]').fill('Test Buyer');
  await sheet.locator('input[name=phone]').fill('9876543210');
  await sheet.locator('input[name=consent]').check();
  const before = leads.length;
  await sheet.locator('button[type=submit]').click();
  await p.waitForTimeout(600);
  const lead = leads[before];
  check(`${width}px Book a visit sends a site visit enquiry for this home`, !!lead && JSON.stringify(lead).includes('site_visit') && JSON.stringify(lead).includes('full'), lead ? '' : '(nothing sent)');
  check(`${width}px enquiry shows its reference`, /BL-TEST-0001/.test(await p.textContent('body')));
  await p.keyboard.press('Escape');
  await p.screenshot({ path: `${out}/full-${width}.png`, fullPage: true });
  await p.context().close();

  // A listing with almost nothing filled in
  const q = await pageAt(width);
  await q.goto(site + '#home/bare');
  await q.waitForSelector('#prop-view:not([hidden]) #p-h', { timeout: 15000 });
  await q.waitForTimeout(400);
  const b = await q.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, iw: innerWidth, text: document.querySelector('#prop-view').innerText,
    gallery: !!document.querySelector('#prop-view .xg'), feat: !!document.querySelector('#p-feat'), facts: !!document.querySelector('#prop-view .xp-facts') }));
  check(`${width}px bare: no sideways scroll`, b.sw <= b.iw, `(${b.sw} vs ${b.iw})`);
  check(`${width}px bare: no placeholders or empty sections`, !b.gallery && !b.feat && !b.facts && !/To be checked|Status to be confirmed|Not applicable|Bedroom 1/.test(b.text));
  await q.screenshot({ path: `${out}/bare-${width}.png`, fullPage: true });
  await q.context().close();
}

// Not published: an address that is not in the published list
const r = await pageAt(390);
await r.goto(site + '#home/a-draft-home');
await r.waitForTimeout(1500);
check('unpublished or delisted home shows "no longer listed"', /no longer listed/.test(await r.textContent('#page-view')));
await r.goto(site + '#/true-cost/full'); await r.waitForTimeout(500);
check('True Cost opens with the home\'s price', (await r.inputValue('#tc-base')) === '16000000');
await r.context().close();
await browser.close();

for (const [s, t] of results) console.log(`${s} ${t}`);
console.log(errors.length ? 'Script errors:\n' + errors.join('\n') : 'No script errors');
console.log(`${results.filter(x => x[0] === 'ok').length} of ${results.length} checks passed`);
process.exitCode = results.some(x => x[0] === 'FAIL') || errors.length ? 1 : 0;
