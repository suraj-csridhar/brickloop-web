// 2 Jan 2027: Suraj's "Airbnb-Inspired Property Discovery Redesign" at real widths (320 to 1920px), in headless Chrome.
// The homepage collections with 1, 3, 6 and 15 homes in all: title, short line, then one row of cards on one left edge;
// cards per row (6, 5, 4, 3, about 1.5); the same card width whatever the number of homes; image 1.1:1 with rounded
// corners; type sizes and spacing from the spec; arrows only when a row overflows; no page overflow; the heart and the
// launch label on the image; First Look's launch alert when it has no homes.
// Runs against a local copy of the site with the database stood in by fixtures; nothing reaches Supabase, no lead is sent.
// Fixture homes are test data, never published. The photos are pictures already in the repository, standing in for listings.
// Usage: serve the repo (python3 -m http.server 8765), then
//   node tests/browser/rows.mjs http://localhost:8765/index.html <repo folder> /tmp/shots
// Needs puppeteer, or PUPPETEER pointing at tests/browser/cdp.mjs (drives an installed Chrome, nothing to install).
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';
import path from 'node:path';

const [site, repo, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const PICS = ['bengaluru.webp', 'img/hero/morning-960.webp', 'img/hero/golden-960.webp', 'img/hero/night-960.webp']
  .map(f => fs.readFileSync(path.join(repo, f)));
const photo = n => [{ kind: 'photo', path: `p/${n}.webp`, thumb_path: `p/${n}-t.webp`, caption: '', position: 0, width: 1600, height: 1067, bytes: 1,
  file_name: null, review_state: 'approved' }];
const PLACES = [['Whitefield–Kadugodi Road', 'Whitefield', 'East Bengaluru'], ['Devanahalli', 'Devanahalli', 'North Bengaluru'], ['Sarjapur Road', 'Sarjapur', 'East Bengaluru'],
  ['Kanakapura Road', 'Kanakapura Road', 'South Bengaluru'], ['Hebbal', 'Hebbal', 'North Bengaluru'], ['Old Madras Road near Hoskote', null, 'East Bengaluru']];
let seq = 0;
const home = (coll, extra = {}) => {
  const i = seq++, [loc, short, mm] = PLACES[i % PLACES.length];
  return { id: 't' + i, name: `Test Home ${i + 1}`, developer: 'Test Developer', locality: loc, display_location: short, micro_market: mm, home_type: 'apartment',
    property_subtype: 'apartment', homepage_collection: coll, launch_classification: null, collection_order: null,
    configuration: ['2, 3 and 4 BHK', '3 BHK', '2 and 3 BHK', '3 and 4 BHK'][i % 4], price_label: ['₹1.79 Cr', '₹96 L', '₹2.4 Cr', '₹1.2 Cr'][i % 4],
    price_from_inr: [17900000, 9600000, 24000000, 12000000][i % 4], construction_status: 'Under construction', sales_stage: 'under_construction',
    possession: 'Possession Jun 2032', possession_status: 'expected', possession_date: `20${29 + (i % 4)}-06-30`, possession_precision: 'month', possession_registered: false,
    possession_phases: [], rera_verified_on: '2026-12-31', developer_eoi_status: 'not_open', eoi_opens_on: null, eoi_closes_on: null,
    brochure_availability: null, layout_availability: null, research: {}, is_sample: false, eoi_open: false, eoi_route: null, accepts_enquiries: true,
    rera_number: 'PRM/KA/RERA/TEST', checked_on: '2026-12-31', created_at: '2026-12-31T00:00:00Z', listing_media: photo('t' + i), featured: false, featured_order: null,
    life_profile: null, amenities: [], specifications: [], map_lat: null, map_lng: null, selection_reason: null, selection_compromise: null, development: {},
    strengths: [], suits: null, sources: ['s'], ...extra };
};
const launched = () => home('first_look', { launch_classification: 'newly_launched', sales_stage: 'new_launch' });
const awaiting = () => home('first_look', { launch_classification: 'eoi', sales_stage: 'pre_launch', price_label: '₹1.5 Cr' });
const many = (coll, k) => [...Array(k)].map(() => home(coll));
// 1, 3, 6 and 15 homes in all, spread over the collections as a curated catalogue would be
const SETS = {
  1: () => [launched()],
  3: () => [launched(), ...many('room_to_grow', 2)],
  6: () => [launched(), awaiting(), home('first_address'), ...many('room_to_grow', 3)],
  15: () => [launched(), awaiting(), launched(), ...many('first_address', 2), ...many('closer_to_life', 2), ...many('room_to_grow', 6), home('world_of_your_own'), home('long_view')],
  noLaunch: () => many('room_to_grow', 3),
};
let projects = [];
const errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function pageAt(width, height, { motion = false } = {}) {
  const p = await browser.newPage();
  const phone = width < 700;
  await p.setViewport({ width, height: height || (phone ? 844 : 900), deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion ? 'no-preference' : 'reduce' }]);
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
      if (u.pathname.startsWith('/storage/v1/object/public/')) {
        const m = /t(\d+)(?:-(\d+))?/.exec(u.pathname) || [0, 0, 0], n = +m[1] + +(m[2] || 0);
        return r.respond({ status: 200, headers, contentType: 'image/webp', body: PICS[n % PICS.length] });
      }
      if (u.pathname.startsWith('/rest/v1/')) return r.respond({ status: 200, headers, contentType: 'application/json', body: '[]' });
      return r.respond({ status: 200, headers, contentType: 'application/json', body: '{}' });
    }
    return r.abort();
  });
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function guard(name, fn) {
  let p;
  try { p = await fn(pg => (p = pg)); } catch (e) { results.push(['FAIL', `${name}: ${String(e.message).split('\n')[0]}`]); } finally { if (p) await p.close(); }
}
const ready = p => p.waitForSelector('#discover section.cl', { timeout: 15000 });
const per = w => w < 700 ? [1.4, 1.6] : w < 1024 ? [3, 3] : w < 1280 ? [4, 4] : w < 1600 ? [5, 5] : [6, 6];

// Everything measurable about the collections on the page
const measure = () => {
  const px = v => parseFloat(v), cs = e => getComputedStyle(e), r = e => e.getBoundingClientRect();
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const secs = [...document.querySelectorAll('#discover section.cl')].map(sec => {
    const h = sec.querySelector('.cl-h'), w = sec.querySelector('.cl-w'), row = sec.querySelector('.cl-row'), cards = row ? [...row.querySelectorAll('.cc')] : [];
    const c = cards[0], ctl = sec.querySelector('.cl-ctl'), img = c && c.querySelector('.cc-img');
    const gap = row ? px(cs(row).columnGap) : 0, cw = c ? r(c).width : 0;
    // How many cards fit between the row's left edge and the right edge of the screen (phones let the next card peek in)
    const seen = row ? Math.min(r(row).right, document.documentElement.clientWidth) - r(row).left : 0;
    const heart = c && c.querySelector('.cc-save'), lb = c && c.querySelector('.cc-lb');
    return {
      key: sec.dataset.key, n: cards.length, top: Math.round(r(sec).top), bottom: Math.round(r(sec).bottom),
      hLeft: Math.round(r(h).left), wLeft: w ? Math.round(r(w).left) : null, cLeft: c ? Math.round(r(c).left) : null,
      hSize: px(cs(h).fontSize), hWeight: +cs(h).fontWeight, wSize: w ? px(cs(w).fontSize) : null, wMuted: w ? cs(w).color !== cs(h).color : null,
      hToW: w ? Math.round(r(w).top - r(h).bottom) : null, wToCards: w && row ? Math.round(r(row).top - r(w).bottom) : null,
      cw: Math.round(cw * 10) / 10, gap, perRow: cw ? +((seen + gap) / (cw + gap)).toFixed(2) : 0,
      overflows: !!row && row.scrollWidth > row.clientWidth + 2,
      arrowsShown: !!ctl && cs(ctl).display !== 'none' && r(ctl.querySelector('.cl-arr')).width > 0,
      arrowsRound: !!ctl && px(cs(ctl.querySelector('.cl-arr')).borderTopLeftRadius) >= 17,
      arrowsRight: !!ctl && Math.abs(r(ctl).right - r(sec).right) <= 1 && r(ctl).top < r(h).bottom,
      arrowsAt: ctl ? [Math.round(r(ctl).right), Math.round(r(sec).right), Math.round(r(ctl).top), Math.round(r(h).bottom), cs(ctl.querySelector('.cl-arr')).borderTopLeftRadius] : null,
      ratio: img ? +(r(img).width / r(img).height).toFixed(3) : 0, radius: img ? px(cs(img).borderTopLeftRadius) : 0, fit: img && img.querySelector('img') ? cs(img.querySelector('img')).objectFit : '',
      border: c ? cs(c).borderTopWidth + ' ' + cs(c).boxShadow : '', bg: c ? cs(c).backgroundColor : '',
      textToNext: null,
      nameSize: c ? px(cs(c.querySelector('.cc-t')).fontSize) : 0, nameWeight: c ? +cs(c.querySelector('.cc-t')).fontWeight : 0, nameFont: c ? cs(c.querySelector('.cc-t')).fontFamily : '',
      locSize: c && c.querySelector('.cc-l') ? px(cs(c.querySelector('.cc-l')).fontSize) : 0, loc: c && c.querySelector('.cc-l') ? c.querySelector('.cc-l').textContent : '',
      priceSize: c ? px(cs(c.querySelector('.cc-p')).fontSize) : 0, priceWeight: c ? +cs(c.querySelector('.cc-p')).fontWeight : 0, price: c ? c.querySelector('.cc-p').textContent : '',
      dSize: c && c.querySelector('.cc-d') ? px(cs(c.querySelector('.cc-d')).fontSize) : 0, d: c && c.querySelector('.cc-d') ? c.querySelector('.cc-d').textContent : '',
      imgToName: c ? Math.round(r(c.querySelector('.cc-t')).top - r(img).bottom) : 0,
      heart: !!heart && r(heart).right <= r(img).right + 1 && r(heart).top >= r(img).top - 1 && r(heart).bottom < r(img).top + r(img).height / 2 && heart.getAttribute('aria-pressed') === 'false',
      label: lb ? lb.textContent : '',
      empty: sec.querySelector('.cl-empty') ? sec.querySelector('.cl-empty').innerText : '',
      dupes: new Set(cards.map(x => x.dataset.id)).size !== cards.length,
    };
  });
  return { secs, touch, sw: document.scrollingElement.scrollWidth, W: document.documentElement.clientWidth, vh: innerHeight };
};

const WIDTHS = [320, 360, 390, 430, 600, 768, 1024, 1280, 1440, 1600, 1920];
const SHOTS = { 1: [390, 1440], 3: [390, 1440], 6: [390, 1440], 15: [390, 768, 1024, 1440, 1920] };
const widthOf = {};
for (const k of [1, 3, 6, 15]) {
  for (const width of WIDTHS) {
    seq = 0; projects = SETS[k]();
    await guard(`${k} homes at ${width}`, async keep => {
      const p = keep(await pageAt(width)); await p.goto(site); await ready(p); await wait(350);
      await p.evaluate(() => document.querySelector('#discover').scrollIntoView());
      await wait(250);
      const m = await p.evaluate(measure), t = `${k} homes at ${width}:`;
      const S = m.secs, withCards = S.filter(s => s.n);
      check(`${t} no sideways page overflow`, m.sw <= m.W, `${m.sw} > ${m.W}`);
      check(`${t} every home shown once, no placeholder or repeated cards`, withCards.reduce((a, s) => a + s.n, 0) === k && !S.some(s => s.dupes), JSON.stringify(S.map(s => [s.key, s.n])));
      check(`${t} only collections with homes, First Look first`, S[0].key === 'first_look' && S.slice(1).every(s => s.n > 0), JSON.stringify(S.map(s => s.key)));
      const [lo, hi] = per(width);
      for (const s of withCards) {
        const u = `${t} ${s.key}:`;
        check(`${u} title, line and first card share one left edge`, Math.abs(s.hLeft - s.cLeft) <= 1 && (s.wLeft === null || Math.abs(s.wLeft - s.cLeft) <= 1), JSON.stringify([s.hLeft, s.wLeft, s.cLeft]));
        check(`${u} ${lo === hi ? lo : lo + ' to ' + hi} cards across`, s.perRow >= lo - 0.05 && s.perRow <= hi + 0.05, String(s.perRow));
        check(`${u} arrows only when the row overflows (hidden on touch)`, s.arrowsShown === (s.overflows && !m.touch), JSON.stringify({ o: s.overflows, a: s.arrowsShown, touch: m.touch }));
        if (s.arrowsShown) check(`${u} round arrows at the right of the title`, s.arrowsRound && s.arrowsRight, JSON.stringify(s.arrowsAt));
        check(`${u} image 1.1:1, 16 to 20px corners, cover`, Math.abs(s.ratio - 1.1) < 0.02 && s.radius >= 16 && s.radius <= 20 && s.fit === 'cover', JSON.stringify([s.ratio, s.radius, s.fit]));
        check(`${u} no card border, shadow or background`, /^0px none$/.test(s.border) && /rgba\(0, 0, 0, 0\)|transparent/.test(s.bg), JSON.stringify([s.border, s.bg]));
        check(`${u} heading 24-28px medium, line 14-16px muted`, s.hSize >= 24 && s.hSize <= 28 && s.hWeight >= 500 && s.hWeight < 600 && s.wSize >= 14 && s.wSize <= 16 && s.wMuted, JSON.stringify([s.hSize, s.hWeight, s.wSize]));
        check(`${u} card type: name 16-18 semibold sans, location 14, price 15-16 semibold, details 14`,
          s.nameSize >= 16 && s.nameSize <= 18 && s.nameWeight >= 600 && /Figtree/.test(s.nameFont) && s.locSize === 14 && s.priceSize >= 15 && s.priceSize <= 16 && s.priceWeight >= 600 && s.dSize === 14,
          JSON.stringify([s.nameSize, s.nameWeight, s.nameFont.split(',')[0], s.locSize, s.priceSize, s.priceWeight, s.dSize]));
        check(`${u} spacing: title to line 4px, line to cards 18-22px, image to name 10px`, Math.abs(s.hToW - 4) <= 2 && s.wToCards >= 17 && s.wToCards <= 23 && Math.abs(s.imgToName - 10) <= 2,
          JSON.stringify([s.hToW, s.wToCards, s.imgToName]));
        check(`${u} gap between cards 16px`, s.gap === 16, String(s.gap));
        check(`${u} heart on the image's top right`, s.heart);
        check(`${u} not taller than one screen`, s.bottom - s.top < m.vh, `${s.bottom - s.top} of ${m.vh}`);
      }
      // Every row at this width has the same card width, whatever its number of homes
      const ws = [...new Set(withCards.map(s => s.cw))];
      check(`${t} one card width in every collection`, ws.length === 1 || Math.max(...ws) - Math.min(...ws) <= 1, JSON.stringify(ws));
      (widthOf[width] = widthOf[width] || []).push(ws[0]);
      for (let i = 1; i < S.length; i++) {
        const g = S[i].top - S[i - 1].bottom;
        check(`${t} ${S[i - 1].key} to ${S[i].key}: 40 to 48px apart`, g >= 39 && g <= 49, String(g));
      }
      const fl = S[0];
      if (fl.n) check(`${t} First Look: launch label on the image, card reads name, location, price, details`, /Newly launched|Accepting EOIs now/.test(fl.label) && /·/.test(fl.loc) && /^From ₹/.test(fl.price) && /BHK · /.test(fl.d), JSON.stringify([fl.label, fl.loc, fl.price, fl.d]));
      // The next collection starts on the first screen after the one above it, on a desktop
      if (width >= 1024 && S.length > 1) check(`${t} the second collection starts on the first screen of homes`, S[1].top < m.vh, `${S[1].top} of ${m.vh}`);
      if ((SHOTS[k] || []).includes(width)) await p.screenshot({ path: `${out}/rows-${k}-homes-${width}.png` });
      if (k === 15 && [390, 1440].includes(width)) {
        await p.evaluate(() => scrollTo(0, 0)); await wait(150);
        await p.screenshot({ path: `${out}/rows-15-homes-${width}-page.png`, fullPage: true });
      }
    });
  }
}
// The card width depends on the screen only, never on how many homes there are
for (const [w, xs] of Object.entries(widthOf)) check(`${w}: same card width with 1, 3, 6 and 15 homes`, xs.length === 4 && Math.max(...xs) - Math.min(...xs) <= 1, JSON.stringify(xs));

// Arrows: at a laptop width the 6-home row overflows; next moves it, previous greys out at the start
seq = 0; projects = SETS[15]();
await guard('arrows at 1280', async keep => {
  const p = keep(await pageAt(1280)); await p.goto(site); await ready(p); await wait(300);
  const before = await p.evaluate(() => ({ prev: document.querySelector('#c-room_to_grow .cl-arr[data-dir="-1"]').disabled, x: document.querySelector('#c-room_to_grow .cl-row').scrollLeft }));
  await p.click('#c-room_to_grow .cl-arr[data-dir="1"]'); await wait(600);
  const after = await p.evaluate(() => ({ prev: document.querySelector('#c-room_to_grow .cl-arr[data-dir="-1"]').disabled, x: document.querySelector('#c-room_to_grow .cl-row').scrollLeft }));
  check('1280: previous greyed at the start; next scrolls the row by whole cards', before.prev && before.x === 0 && !after.prev && after.x > 0, JSON.stringify([before, after]));
});
// Phones: the row is swiped, and snaps to a card
await guard('swipe at 390', async keep => {
  const p = keep(await pageAt(390)); await p.goto(site); await ready(p); await wait(300);
  const s = await p.evaluate(() => { const r = document.querySelector('#c-room_to_grow .cl-row'); r.scrollLeft = 200; return getComputedStyle(r).scrollSnapType; });
  await wait(400);
  const x = await p.evaluate(() => document.querySelector('#c-room_to_grow .cl-row').scrollLeft);
  check('390: the row scrolls sideways with snapping', /x mandatory/.test(s) && x > 0, JSON.stringify([s, x]));
});
// First Look with no homes keeps its launch alert; empty lifestyle collections are left out
seq = 0; projects = SETS.noLaunch();
await guard('no launches', async keep => {
  const p = keep(await pageAt(390)); await p.goto(site); await ready(p); await wait(300);
  const m = await p.evaluate(measure);
  check('no launches: First Look keeps "Waiting for the next launch near you?" and Notify me; only Room to Grow otherwise',
    m.secs.map(s => s.key).join() === 'first_look,room_to_grow' && /Waiting for the next launch near you\?/.test(m.secs[0].empty) && /Notify me/.test(m.secs[0].empty), JSON.stringify(m.secs.map(s => [s.key, s.empty])));
  await p.screenshot({ path: `${out}/rows-no-launch-390.png` });
});

// Photo arrows on a card (2 Jan 2027 fix): the card pictures carry a srcset, and the arrows used to change only src, so the
// dots moved but the photo never did. Next and previous must now change the picture the browser shows, slide it in, and wrap
// round at either end. One home with three different photos; checked with motion at 1280 and with reduced motion at 390.
const photos = (id, k) => [...Array(k)].map((_, j) => ({ ...photo(id)[0], path: `p/${id}-${j}.webp`, thumb_path: `p/${id}-${j}-t.webp`, position: j }));
const shown = () => {
  const b = document.querySelector('#c-first_address .cc-img'), im = [...b.querySelectorAll('img')];
  return { imgs: im.length, pics: im.map(i => (/t\d+-(\d+)/.exec(i.currentSrc) || [])[1] ?? '?'), loaded: im.every(i => i.complete && i.naturalWidth > 0),
    at: b.dataset.at, dot: [...b.querySelectorAll('.cc-dots i')].findIndex(d => d.classList.contains('on')), moving: im.some(i => i.getAnimations().some(a => a.playState === 'running')) };
};
const watchSlide = () => new Promise(done => {
  let two = false, moved = false; const t0 = performance.now();
  (function look() {
    const im = document.querySelectorAll('#c-first_address .cc-img img');
    if (im.length === 2) two = true;
    if ([...im].some(i => i.getAnimations().some(a => a.playState === 'running'))) moved = true;
    if (performance.now() - t0 < 1200) requestAnimationFrame(look); else done({ two, moved });
  })();
});
for (const [width, motion] of [[1280, true], [390, false]]) {
  seq = 0; const h = home('first_address'); h.listing_media = photos(h.id, 3); projects = [launched(), h];
  await guard(`card photo arrows at ${width}`, async keep => {
    const p = keep(await pageAt(width, 0, { motion })); await p.goto(site); await ready(p);
    await p.evaluate(() => document.querySelector('#c-first_address').scrollIntoView()); await wait(600);
    const t = `${width}${motion ? '' : ' (reduced motion)'}: card photo arrows:`, sel = '#c-first_address .cc-nx', prev = '#c-first_address .cc-pv';
    const a = await p.evaluate(shown);
    const slide = motion ? p.evaluate(watchSlide) : null;
    await p.click(sel);
    if (!motion) { const now = await p.evaluate(shown); check(`${t} reduced motion swaps the photo at once`, now.imgs === 1 && now.at === '1', JSON.stringify(now)); }
    const sl = slide ? await slide : null; await wait(motion ? 200 : 500);
    const b = await p.evaluate(shown);
    check(`${t} starts on the first photo`, a.imgs === 1 && a.pics[0] === '0' && a.dot === 0 && a.loaded, JSON.stringify(a));
    check(`${t} next shows the second photo, one picture left after, dots follow`, b.imgs === 1 && b.pics[0] === '1' && b.dot === 1 && b.at === '1' && b.loaded && !b.moving, JSON.stringify(b));
    if (motion) check(`${t} the new photo slides in over the old one`, sl.two && sl.moved, JSON.stringify(sl));
    if (width === 1280) await p.screenshot({ path: `${out}/card-photo-next-${width}.png` });
    await p.click(prev); await wait(motion ? 1000 : 500);
    const c = await p.evaluate(shown);
    check(`${t} previous goes back to the first photo`, c.imgs === 1 && c.pics[0] === '0' && c.dot === 0, JSON.stringify(c));
    await p.click(prev); await wait(motion ? 1000 : 500);
    const d = await p.evaluate(shown);
    check(`${t} previous from the first photo wraps to the last`, d.imgs === 1 && d.pics[0] === '2' && d.dot === 2, JSON.stringify(d));
    await p.click(sel); await wait(motion ? 1000 : 500);
    const e2 = await p.evaluate(shown);
    check(`${t} next from the last photo wraps to the first`, e2.imgs === 1 && e2.pics[0] === '0' && e2.dot === 0, JSON.stringify(e2));
    // Two quick presses: the second finishes the first slide and lands two photos on
    if (motion) {
      await p.click(sel); await p.click(sel); await wait(1200);
      const f = await p.evaluate(shown);
      check(`${t} two quick presses land on the third photo with one picture left`, f.imgs === 1 && f.pics[0] === '2' && f.dot === 2, JSON.stringify(f));
    }
    const url = await p.evaluate(() => location.hash);
    check(`${t} the arrows never open the project`, !/#home\//.test(url), url);
  });
}

await browser.close();
for (const e of errors) results.push(['FAIL', 'page error ' + e]);
const fails = results.filter(r => r[0] === 'FAIL');
for (const r of results) console.log(r[0] + '  ' + r[1]);
console.log(`${results.length - fails.length} passed, ${fails.length} failed`);
fs.writeFileSync(path.join(out, 'rows-results.txt'), results.map(r => r.join('  ')).join('\n') + `\n${results.length - fails.length} passed, ${fails.length} failed\n`);
process.exitCode = fails.length ? 1 : 0;
