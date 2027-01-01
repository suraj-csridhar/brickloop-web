// Replaced on 1 Jan 2027: the homepage Selection and the Life Profile are gone; tests/browser/collections.mjs checks the new homepage.
// Homepage edits of 23 Dec 2026: the shorter hero, The Brickloop Selection (0 to 3 homes) and one story inside the
// Life Profile. Runs against a local copy of the site with the database stood in by fixtures; nothing reaches Supabase.
// Usage: serve the repo (python3 -m http.server 8765), then
// node tests/browser/homepage-selection.mjs http://localhost:8765/index.html . /tmp/sel-shots
// Needs puppeteer (PUPPETEER: path to puppeteer's index if it is not installed here). Fixture text is test text, not listings.
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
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
  map_lat: null, map_lng: null, selection_reason: null, selection_compromise: null, ...extra });
const notes = n => ({ selection_reason: `Test reason ${n}.`, selection_compromise: `Test compromise ${n}.` });
// In the order the database returns them: featured first, by position, then the rest.
const SETS = {
  0: [home('n1', 'Test Not Featured')],
  1: [home('f1', 'Test First', { featured: true, featured_order: 1, ...notes(1), listing_media: photo('a') }), home('n1', 'Test Not Featured')],
  2: [home('f1', 'Test First', { featured: true, featured_order: 1, ...notes(1) }),
      home('fx', 'Test Featured No Compromise', { featured: true, featured_order: 2, selection_reason: 'Only a reason.' }),
      home('f2', 'Test Second', { featured: true, featured_order: 3, ...notes(2), price_label: null, home_type: 'villa', configuration: '4 BHK villas' })],
  3: [home('f1', 'Test First', { featured: true, featured_order: 1, ...notes(1), listing_media: photo('a') }),
      home('f2', 'Test Second', { featured: true, featured_order: 2, ...notes(2), home_type: 'villa', configuration: '4 BHK villas', locality: 'Whitefield', micro_market: 'East Bengaluru' }),
      home('f3', 'Test Third', { featured: true, featured_order: 3, ...notes(3), home_type: 'plot', configuration: '1,200 sq ft plots', possession: null }),
      home('f4', 'Test Fourth', { featured: true, featured_order: 4, ...notes(4) }),
      home('n1', 'Test Not Featured', { sales_stage: 'ready_to_move', construction_status: 'Ready to move' })],
  // Only samples published: samples never fill the Selection outside the bundled preview
  samples: [home('s1', 'Test Sample', { is_sample: true, featured: true, featured_order: 1, ...notes(9) })],
};
let projects = SETS[3];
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
const ready = p => p.waitForSelector('#lpStage [data-pri]', { timeout: 15000 });
const sel = p => p.evaluate(() => {
  const vis = s => { const e = document.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; };
  const cards = [...document.querySelectorAll('#selHomes .sel-card')];
  return {
    sw: document.scrollingElement.scrollWidth, iw: innerWidth,
    n: cards.length, names: cards.map(c => c.querySelector('h3').textContent),
    tops: cards.map(c => Math.round(c.getBoundingClientRect().top)), lefts: cards.map(c => Math.round(c.getBoundingClientRect().left)),
    text: cards.map(c => c.innerText), links: cards.map(c => c.querySelector('a.cover').getAttribute('href')),
    labels: cards.map(c => (c.querySelector('.label') || {}).textContent || ''),
    radius: cards.length ? getComputedStyle(cards[0]).borderRadius : '0px',
    all: vis('#selAll'), allHref: (document.querySelector('#selAll a') || {}).getAttribute?.('href'),
    status: vis('#catalog-status') ? document.querySelector('#catalog-status').innerText : '',
    ask: !!document.querySelector('#catalog-status button.sel-ec[data-lead="shortlist"]'), // 30 Dec: opens the shortlist enquiry; the homepage has no form
    rail: !!document.querySelector('#rail, .tile, [data-rail]'), stories: !!document.querySelector('#life-stories, #lsBook'),
    head: document.querySelector('#sel-h').textContent, line: !!document.querySelector('#discover .sel-copy'),
  };
});

// ---------- Hero ----------
{
  projects = SETS[3];
  for (const width of [390, 1440]) {
    const p = await pageAt(width); await p.goto(site); await ready(p);
    const h = await p.evaluate(() => ({
      h1: document.querySelector('#vh-h').textContent.replace(/\s+/g, ' ').trim(),
      lines: [...document.querySelectorAll('.opening p')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
      kicker: !!document.querySelector('.opening .kicker'), img: !!document.querySelector('#top .city img'),
      go: document.querySelector('.hx-go').textContent.trim(), alt: document.querySelector('.hx-alt a').getAttribute('href'),
    }));
    check(`${width} hero headline kept`, h.h1 === 'A home changes more than your address.', h.h1);
    check(`${width} hero copy exactly as given, in order`, JSON.stringify(h.lines) === JSON.stringify(['Your commute. Your mornings. Your evenings together.', 'We help you choose a home around the life you want to live.', 'Already shortlisted a home? Get a second opinion ↗']), JSON.stringify(h.lines));
    check(`${width} primary action reads Explore our selection →`, h.go === 'Explore our selection →', h.go);
    check(`${width} illustration kept`, h.img);
    check(`${width} second opinion keeps its destination`, h.alt === '#/brief/second_opinion');
    await p.screenshot({ path: `${out}/hero-${width}.png` });
    await p.click('.hx-go'); await wait(400);
    const s = await p.evaluate(() => ({ top: Math.round(document.querySelector('#discover').getBoundingClientRect().top), focus: document.activeElement.id }));
    check(`${width} Explore our selection scrolls to The Brickloop Selection`, Math.abs(s.top) < 140 && s.focus === 'sel-h', JSON.stringify(s));
    await p.evaluate(() => scrollTo(0, 0)); await p.click('.hx-alt a'); await wait(600);
    // As before this change, the link opens the second-opinion form in place (its address is the fallback without scripts)
    const o = await p.evaluate(() => { const d = document.querySelector('dialog[open], .lsheet'); return { open: !!d, text: d ? d.innerText.slice(0, 160) : '' }; });
    check(`${width} Get a second opinion opens its form`, o.open && /second opinion/i.test(o.text), JSON.stringify(o));
    await p.close();
  }
}

// ---------- The Brickloop Selection ----------
for (const width of [360, 390, 430, 768, 1024, 1440]) {
  for (const k of ['0', '1', '2', '3', 'samples']) {
    projects = SETS[k];
    const p = await pageAt(width); await p.goto(site); await ready(p);
    if (width >= 768 || k === '3') await p.waitForFunction(() => [...document.querySelectorAll('#selHomes img')].every(i => i.complete), { timeout: 5000 }).catch(() => {});
    const s = await sel(p);
    const want = { 0: [], 1: ['Test First'], 2: ['Test First', 'Test Second'], 3: ['Test First', 'Test Second', 'Test Third'], samples: [] }[k];
    check(`${width} ${k}: heading, without repeating the line that ends the hero story (30 Dec)`, s.head === 'The Brickloop Selection' && !s.line);
    check(`${width} ${k}: no category carousel or story carousel`, !s.rail && !s.stories);
    check(`${width} ${k}: shows ${want.length} homes in curated order`, JSON.stringify(s.names) === JSON.stringify(want), JSON.stringify(s.names));
    check(`${width} ${k}: no sideways scroll`, s.sw <= s.iw, `${s.sw}/${s.iw}`);
    if (want.length) {
      check(`${width} ${k}: each card has name, place, configuration, price and both notes`, s.text.every((t, i) => /Hebbal|Whitefield/.test(t) && /BHK|plots/.test(t) && /Why we selected it/i.test(t) && /The compromise/i.test(t) && t.includes(`Test reason ${i + 1}.`) && t.includes(`Test compromise ${i + 1}.`)), JSON.stringify(s.text[0]));
      check(`${width} ${k}: price carries its qualifier`, /From\s+₹1\.6 Cr/.test(s.text[0]) && (k !== '2' || /Price on request/.test(s.text[1])), s.text.map(t => (t.match(/From.*|Price on request/) || [''])[0]).join(' | '));
      check(`${width} ${k}: cards link to their listings`, JSON.stringify(s.links) === JSON.stringify(want.map((_, i) => '#home/f' + (i + 1))), JSON.stringify(s.links));
      check(`${width} ${k}: no Sample or Featured label on real homes`, s.labels.every(l => !l), JSON.stringify(s.labels));
      check(`${width} ${k}: square corners`, s.radius === '0px');
      check(`${width} ${k}: ends with Explore all selected homes → to Homes`, s.all && s.allHref === '#/homes');
      check(`${width} ${k}: no Tell us what you need block`, !s.status);
      if (want.length > 1) {
        const row = s.tops.every(t => Math.abs(t - s.tops[0]) < 2), stacked = s.tops.every((t, i) => !i || t > s.tops[i - 1]);
        check(`${width} ${k}: ${width >= 900 ? 'three columns' : 'stacked'}`, width >= 900 ? row : stacked && s.lefts.every(l => l === s.lefts[0]), JSON.stringify(s.tops));
      }
    } else {
      check(`${width} ${k}: offers Tell us what you need, opening the shortlist enquiry`, s.ask && /Tell us what you need/.test(s.status), s.status);
      check(`${width} ${k}: no Explore all link without selected homes`, !s.all);
    }
    if (want.length) {
      for (const h of await p.$$('#selHomes .sel-card')) { await h.scrollIntoView(); await wait(150); }
      await p.waitForFunction(() => [...document.querySelectorAll('#selHomes img')].every(i => i.complete && i.naturalWidth > 0), { timeout: 5000 }).catch(() => {});
      const drawn = await p.evaluate(() => [...document.querySelectorAll('#selHomes .sel-card')].map(c => { const i = c.querySelector('.plate img'); return !!i && i.complete && i.naturalWidth > 0; }));
      check(`${width} ${k}: every card shows its photo or drawing once scrolled to`, drawn.every(Boolean), JSON.stringify(drawn));
    }
    if (k === '3' || k === '0') await p.screenshot({ path: `${out}/selection-${k}-${width}.png`, clip: await p.evaluate(() => { const r = document.querySelector('#discover').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: innerWidth, height: Math.min(r.height, 2400) }; }), captureBeyondViewport: true });
    if (k === '0' && width === 390) {
      await p.click('#catalog-status button.sel-ec'); await wait(700);
      const f = await p.evaluate(() => ({ open: !!document.querySelector('dialog.lsheet[open]'), intent: (document.querySelector('dialog.lsheet form.lead') || {}).dataset?.intent, focus: !!document.activeElement.closest('dialog.lsheet') }));
      check('390 0: Tell us what you need opens the shortlist enquiry (30 Dec)', f.open && f.intent === 'shortlist' && f.focus, JSON.stringify(f));
      await p.keyboard.press('Escape'); await wait(200);
    }
    if (k === '3' && width === 1440) {
      await p.click('#selHomes .sel-card:nth-child(2) a.cover'); await wait(500);
      const h = await p.evaluate(() => ({ hash: location.hash, prop: !document.querySelector('#prop-view').hidden, t: document.querySelector('#prop-view h1') && document.querySelector('#prop-view h1').textContent }));
      check('1440 3: a card opens its listing', h.hash === '#home/f2' && h.prop && /Test Second/.test(h.t || ''), JSON.stringify(h));
      await p.goto(site + '#/homes'); await wait(800);
      const f = await p.evaluate(() => ({ chips: document.querySelectorAll('#page-view [data-f], #page-view select, #page-view .hchip, #page-view button').length, txt: document.querySelector('#page-view').innerText.slice(0, 400) }));
      check('Homes still has its category filters', /Apartment|Villa|Kind|Type/i.test(f.txt) && f.chips > 3, f.txt.slice(0, 120));
    }
    await p.close();
  }
}

// ---------- Life Profile with one story ----------
for (const width of [390, 1440]) {
  projects = SETS[3];
  const p = await pageAt(width); await p.goto(site + '#life-profile'); await ready(p);
  const story = () => p.evaluate(() => { const s = document.querySelector('#lpStage .lp-story'); return s ? { id: s.dataset.story, h: s.querySelector('.lp-sh').textContent, tool: !!s.querySelector('[data-lp=tool]'), img: !!s.querySelector('img') } : null; });
  check(`${width} no story before a priority is chosen`, (await story()) === null);
  await p.click('[data-pri=time]'); await wait(50);
  let s = await story();
  check(`${width} More time shows Home before bedtime with the calculator`, s && s.h === 'Home before bedtime.' && s.tool && s.img, JSON.stringify(s));
  await p.click('[data-lp=tool]'); await wait(50);
  await p.evaluate(() => { const n = document.querySelector('#ls-current-n'); n.value = '150'; n.dispatchEvent(new Event('input', { bubbles: true })); });
  const big = await p.$eval('#ls-out .ls-bn', e => e.textContent);
  check(`${width} the calculator works inline`, big === '360 hours', big);
  await p.screenshot({ path: `${out}/profile-time-${width}.png`, clip: await p.evaluate(() => { const r = document.querySelector('#life-profile').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: innerWidth, height: Math.min(r.height, 3000) }; }), captureBeyondViewport: true });
  await p.click('[data-pri=space]'); await wait(50);
  s = await story(); check(`${width} adding a second priority keeps the first one's story`, s && s.id === 'time');
  await p.click('[data-lp=swap]'); await wait(50);
  s = await story(); check(`${width} when More space leads, the story changes to A room of her own (no tool exists)`, s && s.h === 'A room of her own.' && !s.tool, JSON.stringify(s));
  await p.click('[data-lp=swap]'); await wait(50);
  s = await story(); check(`${width} back to More time, the story and the calculator return with its numbers`, s && s.id === 'time' && (await p.$eval('#ls-current-n', e => e.value)) === '150');
  await p.click('[data-pri=time]'); await wait(50);
  s = await story(); check(`${width} removing More time moves the story to the new first pick`, s && s.id === 'space');
  await p.click('[data-pri=space]'); await wait(30); // none chosen
  s = await story(); check(`${width} with no priority chosen there is no story`, s === null);
  await p.click('[data-pri=time]'); await wait(30); await p.click('[data-pri=space]'); await wait(50); // time first, then space
  await p.click('[data-lp=next]'); await wait(300);
  check(`${width} step 2 asks about the first priority`, /Where does most of your time go/.test(await p.$eval('#lp-h', e => e.textContent)));
  await p.click('[data-ctx=commute]'); await wait(400);
  await p.click('[data-lp=back]'); await wait(300);
  const kept = await p.evaluate(() => document.querySelector('[data-ctx=commute]').getAttribute('aria-pressed'));
  check(`${width} answers are kept on Back`, kept === 'true');
  await p.click('[data-lp=back]'); await wait(300);
  const order = await p.evaluate(() => [...document.querySelectorAll('[data-pri][aria-pressed=true]')].map(b => b.dataset.pri));
  check(`${width} priority order is kept on Back`, JSON.stringify(order.sort()) === '["space","time"]' && /First: More time/.test(await p.$eval('#lp-order', e => e.textContent)));
  await p.click('[data-lp=next]'); await wait(300); await p.click('[data-ctx=commute]'); await wait(400);
  await p.click('[data-lp=skip3]'); await wait(400);
  const res = await p.evaluate(() => ({ head: document.querySelector('#lp-h').textContent, homes: document.querySelectorAll('#lpStage .lp-item').length, story: (document.querySelector('#lpStage .lp-story') || {}).dataset?.story, back: !!document.querySelector('.lp-backstory') }));
  check(`${width} completing shows results and the story for the first priority`, res.story === 'time' && !res.back && res.head.length > 0, JSON.stringify(res));
  await p.screenshot({ path: `${out}/profile-results-${width}.png`, fullPage: false });
  // Skip
  await p.click('[data-lp=edit]'); await wait(300);
  const skip = await p.$eval('[data-lp=skip]', e => e.getAttribute('href'));
  check(`${width} Skip still shows all homes`, skip === '#/homes');
  await p.click('[data-lp=skip]'); await wait(500);
  check(`${width} Skip folds the questions away on Homes and shows all homes`, (await p.evaluate(() => location.hash + (document.querySelector('#lpFold').open ? ' open' : '')) ) === '#/homes');
  // A story nothing fits: none, the profile carries on (all six priorities have one today)
  await p.close();
}

// ---------- Old story links ----------
for (const width of [390, 1440]) {
  const p = await pageAt(width); await p.goto(site + '#life-stories'); await ready(p); await wait(600);
  const r = await p.evaluate(() => ({ hash: location.hash, top: Math.round(document.querySelector('#life-profile').getBoundingClientRect().top) }));
  check(`${width} an old story link lands on the Life Profile, now on Homes (30 Dec)`, r.hash === '#/homes?profile=open' && Math.abs(r.top) < 220, JSON.stringify(r));
  await p.goto(site); await ready(p);
  await p.evaluate(() => { location.hash = '#life-stories'; }); await wait(600);
  const r2 = await p.evaluate(() => location.hash);
  check(`${width} following an old story link from the page redirects too`, r2 === '#/homes?profile=open', r2);
  await p.close();
}

await browser.close();
for (const e of errors) results.push(['FAIL', 'page error ' + e]);
const fails = results.filter(r => r[0] === 'FAIL');
for (const r of results) console.log(r[0] + '  ' + r[1]);
console.log(`${results.length - fails.length} passed, ${fails.length} failed`);
process.exitCode = fails.length ? 1 : 0;
