// Superseded on 23 Dec 2026: the homepage no longer has the kinds-of-home rail or the Featured homes block. See tests/browser/homepage-selection.mjs.
// BL-023 browser checks: the homepage after the refinement, at phone, tablet and desktop widths, against a local copy
// of the site with the database stood in by fixtures. Nothing reaches Supabase.
// Usage: serve the repo (python3 -m http.server 8765), then
// CHROME=<path to a Chrome or chrome-headless-shell> node tests/browser/bl023.mjs http://localhost:8765/index.html . /tmp/bl023-shots
// Needs Playwright (PLAYWRIGHT: path to playwright/index.mjs if it is not installed here).
// The fixture homes and testimonial are test text, not real listings or client words; the stand-in photograph is the site's own city image.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
import fs from 'node:fs';
import path from 'node:path';

const [site, repo, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const img = fs.readFileSync(path.join(repo, 'bengaluru.webp'));
const photo = n => [{ kind: 'photo', path: `p/${n}.webp`, thumb_path: `p/${n}-t.webp`, caption: '', position: 1, width: 1600, height: 1067, bytes: 1, file_name: null }];
const home = (id, name, extra = {}) => ({ id, name, developer: 'Test Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  configuration: '3 BHK apartments', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction', sales_stage: 'under_construction',
  possession: 'Possession Dec 2028', is_sample: false, eoi_open: false, eoi_route: null, accepts_enquiries: true, rera_number: null, checked_on: '2026-12-18',
  created_at: '2026-12-18T00:00:00Z', listing_media: [], featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [],
  map_lat: null, map_lng: null, ...extra });
// In the order the database returns them: featured first, by position, then the rest.
const FEATURED = [
  home('f2', 'Test Featured First', { featured: true, featured_order: 1, listing_media: photo('a') }),
  home('f1', 'Test Featured Second', { featured: true, featured_order: 2, home_type: 'villa', configuration: '4 BHK villas', locality: 'Whitefield', micro_market: 'East Bengaluru', listing_media: photo('b') }),
  home('f3', 'Test Featured Third', { featured: true, featured_order: 3, home_type: 'plot', configuration: '1,200 sq ft plots', possession: null }),
  home('f4', 'Test Featured Fourth', { featured: true, featured_order: 4 }),
  home('n1', 'Test Not Featured', { sales_stage: 'ready_to_move', construction_status: 'Ready to move' }),
];
const STORY = { id: 's1', state: 'published', byline: 'Test Client One', quote: 'Test words, not a client.', dilemma: '', advice: '', outcome: '', featured: true, position: 1,
  photo_path: null, service: 'home_search', given_on: '2026-11-04', project: null, project_id: null };
let projects = FEATURED, stories = [], down = false;
const errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function pageAt(width, height = 900) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width < 760 ? 2 : 1, hasTouch: width < 760, isMobile: width < 760 });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`${width}: ${m.text()}`); });
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin === new URL(site).origin) return route.continue();
    if (u.hostname.endsWith('supabase.co')) {
      if (down && u.pathname.startsWith('/rest/')) return route.fulfill({ status: 503, body: '' });
      if (u.pathname === '/rest/v1/projects') return route.fulfill({ json: projects });
      if (u.pathname === '/rest/v1/client_stories') return route.fulfill({ json: stories });
      if (u.pathname.startsWith('/storage/v1/object/public/listing-images/')) return route.fulfill({ body: img, contentType: 'image/webp' });
      if (u.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    }
    return route.abort();
  });
  return p;
}
const state = p => p.evaluate(() => {
  const vis = s => { const e = document.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; };
  const cards = [...document.querySelectorAll('#featuredHomes .card')];
  const hero = document.querySelector('.city img');
  return {
    sw: document.scrollingElement.scrollWidth, iw: innerWidth,
    wide: [...document.querySelectorAll('#home-view *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && e.closest('#rail') === null).slice(0, 3).map(e => e.tagName + '.' + e.className),
    feat: vis('#selFeatured'), kindsLabel: vis('#kinds-h'), arrowsBelow: !!document.querySelector('#kinds-head .arrows'), tiles: document.querySelectorAll('#rail .tile').length, req: vis('.sel-req'),
    names: cards.map(c => c.querySelector('h3').textContent), labels: cards.map(c => (c.querySelector('.label') || {}).textContent || ''),
    photos: cards.map(c => { const i = c.querySelector('.plate.photo img'); return i ? i.complete && i.naturalWidth > 0 : false; }),
    links: cards.map(c => c.querySelector('a.cover').getAttribute('href')),
    radius: cards.length ? getComputedStyle(cards[0]).borderRadius : '0px',
    status: (document.querySelector('#catalog-status') || {}).innerText || '',
    second: document.querySelectorAll('#home-view [data-lead="second_opinion"]').length,
    paths: [...document.querySelectorAll('.bl-paths a')].map(a => a.getAttribute('href')),
    tools: ['#/how-we-assess', '#/yes-test', '#/decision-note', '#/true-cost', '#/compare', '#life-stories'].filter(h => document.querySelector(`#home-view a[href="${h}"]`)).length,
    lp: !!document.querySelector('#lpStage button, #lpStage [role=radio], #lpStage input'),
    stories: vis('#lsBook'), form: !!document.querySelector('#homeLead form'), testimonials: vis('#stories'),
    hero: hero ? hero.currentSrc.split('/').pop() : '', heroOk: !!hero && (/bengaluru-760/.test(hero.currentSrc) ? 760 : 1300) >= Math.min(1300, Math.round(hero.getBoundingClientRect().width * devicePixelRatio)),
  };
});

for (const width of [360, 390, 430, 768, 1024, 1440]) {
  projects = FEATURED; stories = [];
  const p = await pageAt(width);
  await p.goto(site);
  await p.waitForSelector('#rail .tile', { timeout: 15000 });
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); } scrollTo(0, 0); });
  await p.waitForTimeout(600);
  let s = await state(p);
  check(`${width}px: no sideways scroll`, s.sw <= s.iw, `(${s.sw} vs ${s.iw}${s.wide.length ? ', wide: ' + s.wide.join(' ') : ''})`);
  check(`${width}px featured: three, in the Super Admin's order, the fourth and the unfeatured home left out`,
    JSON.stringify(s.names) === JSON.stringify(['Test Featured First', 'Test Featured Second', 'Test Featured Third']), JSON.stringify(s.names));
  check(`${width}px featured: labelled Featured, square corners, links to each home`, s.labels.every(l => l === 'Featured') && s.radius === '0px' && s.links.join() === '#home/f2,#home/f1,#home/f3');
  check(`${width}px featured: listing photos load; the home with none shows no photo`, s.photos[0] && s.photos[1] && !s.photos[2], JSON.stringify(s.photos));
  check(`${width}px kinds of home stay below, with their label`, s.feat && s.kindsLabel && s.tiles >= 3, `(${s.tiles} tiles)`);
  if (width >= 768) {
    const before = await p.evaluate(() => document.querySelector('#rail').scrollLeft);
    await p.locator('#kinds-head [data-rail="1"]').click(); await p.waitForTimeout(700);
    check(`${width}px rail arrows sit beside the kinds label and still move the rail`, s.arrowsBelow && await p.evaluate(b => document.querySelector('#rail').scrollLeft > b, before));
    await p.evaluate(() => { document.querySelector('#rail').scrollLeft = 0; });
  }
  check(`${width}px "Tell us what you need" line shows`, s.req);
  check(`${width}px second opinion offered once`, s.second === 1, `(${s.second})`);
  check(`${width}px four advisory paths, Compare included`, s.paths.join() === '#/yes-test,#/decision-note,#/true-cost,#/compare', s.paths.join());
  check(`${width}px advisory tools all linked; Life Profile, stories and the form in place`, s.tools === 6 && s.lp && s.stories && s.form, JSON.stringify([s.tools, s.lp, s.stories, s.form]));
  check(`${width}px hero image: the file is wide enough for the screen, and phones get the smaller one`, s.heroOk && (width > 400 || /bengaluru-760/.test(s.hero)), `(${s.hero})`);
  check(`${width}px no testimonials published: section hidden`, !s.testimonials);
  await p.locator('#discover').screenshot({ path: `${out}/selection-${width}.png` });
  await p.locator('#intelligence').screenshot({ path: `${out}/method-${width}.png` });

  // The requirement line goes to the one homepage form and focuses its first field, without changing the address.
  await p.locator('.sel-req a').click();
  await p.waitForTimeout(900);
  const jump = await p.evaluate(() => ({ hash: location.hash, focus: !!document.activeElement.closest('#homeLead'), top: Math.round(document.querySelector('#advisor .xc-form').getBoundingClientRect().top) }));
  check(`${width}px requirement link: goes to the form and focuses it`, jump.hash === '' && jump.focus && jump.top < 400, JSON.stringify(jump));

  // A featured card opens its property page; Compare opens the compare page.
  await p.locator('#featuredHomes a.cover').first().click();
  await p.waitForSelector('#prop-view:not([hidden]) #p-h', { timeout: 10000 });
  check(`${width}px featured card opens its home`, (await p.locator('#p-h').innerText()).includes('Test Featured First'));
  await p.goto(site + '#/compare');
  await p.waitForTimeout(600);
  check(`${width}px Compare page opens`, await p.evaluate(() => !document.querySelector('#page-view').hidden && document.querySelector('#page-view').innerText.length > 50));

  // Every main navigation link still opens a page.
  if (width === 390 || width === 1440) {
    for (const h of ['#/homes', '#/how-we-assess', '#/yes-test', '#/decision-note', '#/true-cost', '#/about', '#/contact']) {
      await p.goto(site + h); await p.waitForTimeout(400);
      check(`${width}px ${h} opens`, await p.evaluate(() => !document.querySelector('#page-view').hidden && document.querySelector('#page-view').innerText.length > 50));
    }
    await p.goto(site + '#life-profile'); await p.waitForTimeout(500);
    check(`${width}px #life-profile returns to the homepage section`, await p.evaluate(() => !document.querySelector('#home-view').hidden && Math.abs(document.querySelector('#life-profile').getBoundingClientRect().top) < 120));
  }
  await p.context().close();
}

// Nothing featured: the Selection is as before (kinds only, no extra label).
projects = FEATURED.map(r => ({ ...r, featured: false, featured_order: null }));
let p = await pageAt(390);
await p.goto(site); await p.waitForSelector('#rail .tile', { timeout: 15000 }); await p.waitForTimeout(400);
let s = await state(p);
check('nothing featured: no featured block, no extra label, arrows stay in the heading, kinds and requirement line shown', !s.feat && !s.kindsLabel && !s.arrowsBelow && s.tiles >= 3 && s.req);
await p.context().close();

// No homes listed: the editorial empty state keeps its own advisor link; the requirement line steps aside.
projects = [];
p = await pageAt(390);
await p.goto(site); await p.waitForTimeout(2500);
s = await state(p);
check('no homes: empty state, no featured block, no requirement line', !s.feat && !s.req && /preparing our next selection/.test(s.status), JSON.stringify(s.status));
await p.context().close();

// Database unavailable: Retry stays, nothing else breaks.
down = true; projects = FEATURED;
p = await pageAt(1440);
await p.goto(site); await p.waitForTimeout(19000);
s = await state(p);
check('database down: Retry shown, no featured block, no requirement line', !s.feat && !s.req && /temporarily unavailable/.test(s.status), JSON.stringify(s.status));
await p.context().close();
down = false;

// A published testimonial still shows on the homepage (BL-021/022 unchanged).
stories = [STORY];
p = await pageAt(390);
await p.goto(site); await p.waitForSelector('#stories:not([hidden]) .bl-case', { timeout: 15000 }).catch(() => {});
s = await state(p);
check('published testimonial shows on the homepage', s.testimonials);
await p.context().close();
await browser.close();

for (const [r, t] of results) console.log(`${r} ${t}`);
console.log(errors.length ? 'Script errors:\n' + errors.join('\n') : 'No script errors');
console.log(`${results.filter(x => x[0] === 'ok').length} of ${results.length} checks passed`);
process.exitCode = results.some(x => x[0] === 'FAIL') || errors.length ? 1 : 0;
