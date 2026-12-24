// 24 Dec 2026 review, sections 6 and 10: the homepage Decision Note example and the question-first second opinion in a
// real browser, at 360, 390, 768 and 1440 px, against a local copy of the site. The database and the CRM sync are stood in
// by fixtures here: nothing reaches Supabase or the CRM. The homes below are test fixtures, not real listings.
// Usage: serve the repo (python3 -m http.server 8765), then
//   node tests/browser/second-opinion.mjs http://localhost:8765/index.html /tmp/so-shots
// Needs puppeteer (PUPPETEER: path to puppeteer's index if it is not installed here).
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';

const [site, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const home = (id, name, extra = {}) => ({ id, name, developer: 'Test Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  configuration: '3 BHK apartments', price_label: '₹1.6 Cr', price_from_inr: 16000000, construction_status: 'Under construction', sales_stage: 'under_construction',
  possession: 'Possession Dec 2028', is_sample: false, eoi_open: false, eoi_route: null, accepts_enquiries: true, rera_number: null, checked_on: '2026-12-18',
  created_at: '2026-12-18T00:00:00Z', listing_media: [], featured: false, featured_order: null, life_profile: null, amenities: [], specifications: [],
  map_lat: null, map_lng: null, ...extra });
const PROJECTS = [home('t1', 'Test Home Alpha'), home('t2', 'Test Home Beta', { locality: 'Whitefield', micro_market: 'East Bengaluru' }), home('t3', 'Test Home Gamma', { locality: 'Sarjapur' })];
const results = [], errors = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);
let calls = [], crmKicks = 0, failNext = 0, loseReply = 0;
const refs = new Map();

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function pageAt(width, height) {
  const p = await browser.newPage();
  const mobile = width < 760;
  await p.setViewport({ width, height, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`${width}: ${m.text()}`); });
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = new URL(r.url());
    if (u.origin === new URL(site).origin) return r.continue();
    if (u.hostname.endsWith('supabase.co')) {
      const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
      const respond = r.respond.bind(r); r.respond = o => respond({ ...o, headers: { ...H, ...(o.headers || {}) } });
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, body: '' });
      if (u.pathname === '/rest/v1/projects') return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(PROJECTS) });
      if (u.pathname === '/rest/v1/rpc/submit_lead') {
        const a = JSON.parse(r.postData() || '{}');
        if (failNext) { failNext--; return r.respond({ status: 503, contentType: 'application/json', body: '{"message":"unavailable"}' }); }
        // The database returns the first reference for the same request id (tests/second-opinion-db.sh checks the real rule)
        const id = a.details && a.details.request_id;
        const isNew = !refs.has(id);
        if (isNew) { refs.set(id, 'BL-TEST' + String(refs.size + 1).padStart(4, '0')); calls.push(a); }
        if (loseReply) { loseReply--; return r.abort('connectionreset'); } // saved, but the reply never arrives
        return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(refs.get(id) || 'BL-OTHER') });
      }
      if (u.pathname === '/functions/v1/crm-sync') { crmKicks++; return r.respond({ status: 200, body: '' }); }
      if (u.pathname.startsWith('/rest/v1/')) return r.respond({ status: 200, contentType: 'application/json', body: '[]' });
      if (u.pathname.startsWith('/auth/')) return r.respond({ status: 200, contentType: 'application/json', body: '{}' });
      return r.respond({ status: 200, contentType: 'application/json', body: '{}' });
    }
    return r.abort();
  });
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const go = async (p, hash) => { await p.evaluate(h => { location.hash = h; }, hash); await wait(250); };
const overlap = (a, b) => a && b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);

for (const [width, height] of [[360, 760], [390, 844], [768, 1024], [1440, 900]]) {
  const p = await pageAt(width, height), tag = `${width}px`;
  await p.goto(site, { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.BLOpinion && document.querySelector('#dnExample .dn-homes'), { timeout: 15000 });

  /* ---------- Homepage example ---------- */
  const ex = await p.evaluate(() => {
    const e = document.querySelector('#dnExample'); e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90);
    const r = el => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width }; };
    const homes = [...e.querySelectorAll('.dn-homes > div')].map(r);
    return { sw: document.scrollingElement.scrollWidth, iw: innerWidth, homes, rec: getComputedStyle(e.querySelector('.dn-rec')).display !== 'none',
      fs: parseFloat(getComputedStyle(e.querySelector('.dn-homes dd')).fontSize) };
  });
  check(`${tag} no sideways scroll on the homepage`, ex.sw <= ex.iw, `${ex.sw} > ${ex.iw}`);
  check(`${tag} the recommendation shows without expanding`, ex.rec);
  check(`${tag} the example text is readable (16px or more)`, ex.fs >= 15.5, String(ex.fs));
  const side = ex.homes.length === 2 && Math.abs(ex.homes[0].top - ex.homes[1].top) < 2;
  check(`${tag} Home A and Home B ${width > 760 ? 'side by side' : 'stacked'}`, width > 760 ? side : !side);
  await wait(400);
  const exEl = await p.$('#dnExample'); await exEl.screenshot({ path: `${out}/home-example-${width}.png` });
  // The mobile contact bar never covers the example's actions
  const bar = await p.evaluate(() => {
    // Scrolled to where a reader would tap it: the bar stays at the bottom edge, and the page leaves room above it
    const btn = document.querySelector('#dnExample .btn'); btn.scrollIntoView({ block: 'center' });
    const abar = document.querySelector('#abar'), vis = abar && !abar.hidden && getComputedStyle(abar).display !== 'none';
    const r = el => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
    return { vis, a: vis ? r(abar) : null, b: r(btn), l: r(document.querySelector('#dnExample .dn-acts .lk')) };
  });
  check(`${tag} the contact bar does not cover the example's actions`, !bar.vis || (!overlap(bar.a, bar.b) && !overlap(bar.a, bar.l)));

  /* ---------- Open from the example by keyboard ---------- */
  calls = []; crmKicks = 0; refs.clear();
  await p.evaluate(() => { sessionStorage.removeItem('bl-so-draft'); document.querySelector('#dnExample .btn').focus(); });
  await p.keyboard.press('Enter'); await wait(300);
  let s = await p.evaluate(() => ({ open: document.querySelector('dialog.sosheet')?.open, h: document.querySelector('#so-h')?.textContent, step: document.querySelector('#so-step')?.textContent,
    contact: !!document.querySelector('dialog.sosheet input[name="phone"]'), lsopen: document.documentElement.classList.contains('lsopen') }));
  check(`${tag} Enter on Get a second opinion opens step 1 first`, s.open && s.h === 'What are you unsure about?' && s.step === 'Step 1 of 3' && !s.contact);
  await p.screenshot({ path: `${out}/step1-${width}.png` });
  // Keyboard: Tab to the first option, Space ticks it, Tab on to Continue, Enter continues
  await p.keyboard.press('Tab');
  let f = await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80));
  for (let i = 0; i < 6 && !/value="price"/.test(f); i++) { await p.keyboard.press('Tab'); f = await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80)); }
  check(`${tag} Tab reaches the first question`, /value="price"/.test(f), f);
  await p.keyboard.press('Space');
  await p.evaluate(() => document.querySelector('.so-go').focus()); await p.keyboard.press('Enter'); await wait(200);
  s = await p.evaluate(() => ({ step: document.querySelector('#so-step')?.textContent, focus: document.activeElement.id }));
  check(`${tag} Space ticks, Enter continues, focus moves to the new question`, s.step === 'Step 2 of 3' && s.focus === 'so-h', JSON.stringify(s));

  /* ---------- Step 2: three homes, one outside, then Back and forward ---------- */
  await p.type('#so-q', 'Test Home');
  await p.click('#so-res [data-id="t1"]'); await p.type('#so-q', 'Beta'); await p.click('#so-res [data-id="t2"]');
  await p.click('[data-so="out"]'); await p.type('.so input[name="hname"]', 'Outside Test Project'); await p.type('.so input[name="hloc"]', 'Yelahanka');
  await p.type('#so-follow', 'Parking and GST');
  await p.screenshot({ path: `${out}/step2-${width}.png` });
  await p.evaluate(() => document.querySelector('.so-go').click()); await wait(200);
  await p.evaluate(() => document.querySelector('[data-so="back"]').click()); await wait(150);
  s = await p.evaluate(() => ({ n: document.querySelectorAll('.so-home').length, out: document.querySelector('.so input[name="hname"]')?.value }));
  check(`${tag} Back keeps three homes, the outside one editable`, s.n === 3 && s.out === 'Outside Test Project', JSON.stringify(s));
  await p.evaluate(() => document.querySelector('.so-go').click()); await wait(200);

  /* ---------- Step 3 ---------- */
  await p.type('#so-phone', '98450 12345');
  await p.screenshot({ path: `${out}/step3-${width}.png` });
  const full = await p.$('dialog.sosheet');
  const st3 = await p.evaluate(() => {
    const d = document.querySelector('dialog.sosheet'), r = d.getBoundingClientRect();
    return { fits: r.left >= 0 && r.right <= innerWidth + 0.5, sw: d.scrollWidth <= d.clientWidth + 1, consent: document.querySelector('.so input[name="consent"]').checked };
  });
  check(`${tag} step 3 fits the screen with no sideways scroll; consent starts unticked`, st3.fits && st3.sw && !st3.consent);
  // Declined consent sends nothing
  await p.evaluate(() => document.querySelector('#so-send').click()); await wait(200);
  check(`${tag} without consent nothing is sent`, calls.length === 0 && /Tick the box/.test(await p.$eval('#so-consent-e', e => e.textContent)));
  const cov = await p.evaluate(() => { const c = document.querySelector('.so input[name="consent"]'); c.scrollIntoView({ block: 'center' }); const b = c.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e === c || c.closest('label').contains(e) ? '' : e.outerHTML.slice(0, 160) + ' | ' + JSON.stringify(b); });
  check(`${tag} the consent box is not covered`, !cov, cov);
  const sendCov = await p.evaluate(() => { const c = document.querySelector('#so-send'); c.scrollIntoView({ block: 'center' }); const b = c.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e === c ? '' : e.outerHTML.slice(0, 120); });
  check(`${tag} Request my second opinion is not covered by the contact bar or anything else`, !sendCov, sendCov);
  await p.click('.so input[name="consent"]');
  // Failure, then a lost reply, then the retry: one request saved, one reference
  failNext = 1;
  await p.evaluate(() => document.querySelector('#so-send').click()); await wait(400);
  const fail = await p.evaluate(() => ({ msg: document.querySelector('#so-msg')?.textContent, phone: document.querySelector('#so-phone')?.value }));
  check(`${tag} a failed save keeps the answers and says so`, /could not send/.test(fail.msg) && fail.phone === '98450 12345' && calls.length === 0, JSON.stringify(fail));
  loseReply = 1;
  await p.evaluate(() => document.querySelector('#so-send').click()); await wait(600);
  check(`${tag} a lost reply still shows an error, never a false confirmation`, await p.evaluate(() => !!document.querySelector('#so-send') && !document.querySelector('.so-done')));
  await p.evaluate(() => { const b = document.querySelector('#so-send'); b.click(); b.click(); }); await wait(600);
  s = await p.evaluate(() => ({ done: document.querySelector('.so-done')?.textContent.replace(/\s+/g, ' '), draft: sessionStorage.getItem('bl-so-draft'), url: location.href }));
  check(`${tag} the retry after a lost reply saves one request and confirms its reference`, calls.length === 1 && /BL-TEST0001/.test(s.done || ''), `${calls.length} ${s.done}`);
  check(`${tag} the CRM is nudged once the request is saved (stand-in only)`, crmKicks >= 1);
  check(`${tag} the draft is cleared and nothing personal is in the address`, !s.draft && !/98450|@/.test(s.url));
  const a = calls[0] || { details: {} };
  check(`${tag} the request carries source, concerns, homes, follow-up, reply choice and consent time`,
    a.intent === 'second_opinion' && a.details.source === 'home-example' && a.details.concerns.join() === 'price'
    && a.details.homes.length === 3 && a.details.homes[2].name === 'Outside Test Project' && a.details.followup === 'Parking and GST'
    && a.details.contact_channel === 'whatsapp' && /^\d{4}-/.test(a.details.consent_at) && a.full_name === '', JSON.stringify(a.details));
  { const m = JSON.stringify(a).match(/\bHome [AB]\b|1\.74|1\.79|1\.80|school run took/); check(`${tag} nothing from the fictional example goes into the request`, !m, m ? m[0] + " in " + JSON.stringify(a).slice(0, 400) : ""); }
  await p.screenshot({ path: `${out}/sent-${width}.png` });

  /* ---------- Escape closes; focus returns to the action ---------- */
  await p.keyboard.press('Escape'); await wait(200);
  s = await p.evaluate(() => ({ open: document.querySelector('dialog.sosheet').open, focus: document.activeElement === document.querySelector('#dnExample .btn'), lsopen: document.documentElement.classList.contains('lsopen') }));
  check(`${tag} Escape closes and focus returns to Get a second opinion`, !s.open && s.focus && !s.lsopen, JSON.stringify(s));

  /* ---------- Hero shortcut and direct link ---------- */
  await p.evaluate(() => { scrollTo(0, 0); document.querySelector('.hx-alt a[data-lead="second_opinion"]').click(); }); await wait(250);
  check(`${tag} the hero shortcut opens step 1`, await p.evaluate(() => document.querySelector('dialog.sosheet').open && document.querySelector('#so-h').textContent === 'What are you unsure about?'));
  await p.evaluate(() => document.querySelector('[data-so="close"]').click()); await wait(150);
  await go(p, '#/brief/second_opinion');
  s = await p.evaluate(() => {
    const abar = document.querySelector('#abar');
    return { h: document.querySelector('#page-view #so-h')?.textContent, abar: !abar || abar.hidden || getComputedStyle(abar).display === 'none', sw: document.scrollingElement.scrollWidth <= innerWidth };
  });
  check(`${tag} a direct link shows step 1 as a page, with no contact bar over it`, s.h === 'What are you unsure about?' && s.abar && s.sw, JSON.stringify(s));
  await p.screenshot({ path: `${out}/direct-${width}.png` });

  /* ---------- Full note ---------- */
  await go(p, '#/decision-note'); await wait(200);
  s = await p.evaluate(() => ({ t: document.querySelector('#page-view').textContent, print: !!document.querySelector('[data-print-note]'), so: !!document.querySelector('#page-view [data-lead="second_opinion"]'), sw: document.scrollingElement.scrollWidth <= innerWidth }));
  check(`${tag} the full note shows the same example, before-paying checks, print and the second-opinion action`, /Visit the smaller home first/.test(s.t) && /Before paying/.test(s.t) && /not clear either home for payment/.test(s.t) && s.print && s.so && s.sw);
  await p.screenshot({ path: `${out}/full-note-${width}.png`, fullPage: false });

  /* ---------- Property and compare carry real homes ---------- */
  await go(p, '#home/t1'); await wait(300);
  const hasProp = await p.evaluate(() => !!document.querySelector('.acta [data-lead="second_opinion"]'));
  if (hasProp) {
    await p.evaluate(() => { sessionStorage.removeItem('bl-so-draft'); document.querySelector('.acta [data-lead="second_opinion"]').click(); }); await wait(250);
    s = await p.evaluate(() => window.BLOpinion.state());
    check(`${tag} the property page carries its home`, s.homes.some(h => h.id === 't1') && s.source === 'property');
    await p.evaluate(() => document.querySelector('[data-so="close"]').click()); await wait(150);
  }
  await go(p, '#/compare/t1,t2'); await wait(300);
  await p.evaluate(() => { sessionStorage.removeItem('bl-so-draft'); document.querySelector('#page-view [data-src="compare"]').click(); }); await wait(250);
  s = await p.evaluate(() => window.BLOpinion.state());
  check(`${tag} the compare page carries both homes and the choose question`, s.homes.map(h => h.id).join() === 't1,t2' && s.concerns.includes('choose'));
  await p.evaluate(() => document.querySelector('[data-so="close"]').click()); await wait(150);
  await p.close();
}
await browser.close();
for (const [k, m] of results) console.log(`  ${k} ${m}`);
if (errors.length) { console.log('Page errors:'); errors.forEach(e => console.log('  ' + e)); }
const failed = results.filter(r => r[0] !== 'ok').length;
console.log(failed || errors.length ? `${failed} failed, ${errors.length} page errors` : `Second opinion browser checks: ${results.length} passed`);
process.exitCode = failed || errors.length ? 1 : 0;
