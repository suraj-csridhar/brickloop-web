// BL-024 browser checks: the requirement form on the homepage and in the sheet, at phone, tablet and desktop widths, against a
// local copy of the site. The database is stood in: submit_lead is answered here and what the page sends is checked. Nothing reaches Supabase.
// Usage: serve the repo (python3 -m http.server 8765), then
// CHROME=<path to a Chrome or chrome-headless-shell> PLAYWRIGHT=<playwright-core index.mjs> AXE=<axe.min.js>
//   node tests/browser/bl024.mjs http://localhost:8765/index.html /tmp/bl024-shots
// The name, number and email typed below are test data, not a real person.
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
import fs from 'node:fs';

const [site, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const axe = process.env.AXE ? fs.readFileSync(process.env.AXE, 'utf8') : null;
const errors = [], results = [];
const check = (name, cond, extra = '') => results.push([cond ? 'ok' : 'FAIL', name + (extra ? ' ' + extra : '')]);
let sent = [], reply = { status: 200, json: 'BL-TEST0001' };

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
      if (u.pathname === '/rest/v1/rpc/submit_lead') { sent.push(JSON.parse(route.request().postData())); return route.fulfill({ status: reply.status, json: reply.json }); }
      if (u.pathname.startsWith('/rest/v1/')) return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    }
    return route.abort();
  });
  return p;
}
const vis = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; }, s);
// 30 Dec: the homepage has no inline form; Speak to an advisor opens the shortlist form in the sheet
const F = 'dialog.lsheet form';

for (const width of [360, 390, 430, 768, 1024, 1440]) {
  sent = []; reply = { status: 200, json: 'BL-TEST0001' };
  const p = await pageAt(width);
  await p.goto(site + '?utm_source=instagram&utm_medium=paid_social&utm_campaign=dec-north&fbclid=xyz', { referer: 'https://l.instagram.com/some/path?private=1' });
  await p.waitForSelector('#advisor [data-lead="shortlist"]', { timeout: 15000 });
  await p.locator('#advisor [data-lead="shortlist"]').click();
  await p.waitForSelector(F + ' input[name=name]', { timeout: 15000 });
  const s = await p.evaluate(f => {
    const fm = document.querySelector(f), q = x => fm.querySelector(x);
    const tall = [...fm.querySelectorAll('input:not([type=hidden]):not([name=website]), select, button[type=submit]')]
      .filter(e => e.offsetParent).map(e => { const r = (e.closest('label') || e).getBoundingClientRect(); return Math.round(r.height); });
    return {
      sw: document.scrollingElement.scrollWidth, iw: innerWidth,
      wide: [...fm.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => e.tagName + '.' + e.className),
      email: !!q('input[name=email][type=email]') && !q('input[name=email]').required,
      purpose: [...fm.querySelectorAll('input[name=purpose]')].map(i => i.value).join(),
      budget: !!q('select[name=budget]'), timeline: q('select[name=timeline]') ? [...q('select[name=timeline]').options].map(o => o.text).slice(1).join('|') : '',
      locs: fm.querySelectorAll('input[name=loc]').length, more: !!q('details.lmore') && !q('details.lmore').open,
      required: [...fm.querySelectorAll('[required]')].map(e => e.name).join(),
      consent: !!q('input[name=consent]') && !q('input[name=consent]').checked, button: q('button[type=submit]').textContent,
      minTall: Math.min(...tall),
    };
  }, F);
  check(`${width}px: no sideways scroll`, s.sw <= s.iw, `(${s.sw} vs ${s.iw}${s.wide.length ? ', wide: ' + s.wide.join(' ') : ''})`);
  check(`${width}px form: optional email, purpose, budget, purchase timeline and areas up front; type, size, localities and notes folded away`,
    s.email && s.purpose === 'self_use,investment' && s.budget && s.timeline === 'Within 3 months|Within 6 months|Within a year|Just exploring' && s.locs === 6 && s.more, JSON.stringify(s));
  check(`${width}px form: only name and consent are required, with a mobile or an email (QA 23 Dec); consent starts unticked`, s.required === 'name,consent' && s.consent, s.required);
  if (width < 760) check(`${width}px form: every control is at least 40px tall to tap on a phone`, s.minTall >= 40, `(${s.minTall})`);
  await p.locator('dialog.lsheet').screenshot({ path: `${out}/form-${width}.png` });

  // Empty: three things to fix, nothing sent
  await p.locator(F + ' button[type=submit]').click();
  let st = await p.evaluate(f => ({ msg: document.querySelector(f + ' .done').textContent, errs: [...document.querySelectorAll(f + ' .err')].map(e => e.textContent).filter(Boolean).length, focus: document.activeElement.name }), F);
  check(`${width}px empty form: three things to fix, the name field focused, nothing sent`, /3 things/.test(st.msg) && st.errs === 3 && st.focus === 'name' && sent.length === 0, JSON.stringify(st));

  // A bad email stops it too
  await p.fill(F + ' input[name=name]', 'Test Buyer');
  await p.fill(F + ' input[name=phone]', '98450 12345');
  await p.fill(F + ' input[name=email]', 'test.buyer@example');
  await p.check(F + ' input[name=consent]');
  await p.locator(F + ' button[type=submit]').click();
  st = await p.evaluate(f => ({ e: document.querySelector(f + ' input[name=email]').getAttribute('aria-invalid'), t: document.querySelector(f + ' [id$=-email-e]').textContent }), F);
  check(`${width}px a mistyped email is caught before sending`, st.e === 'true' && /email/.test(st.t) && sent.length === 0, JSON.stringify(st));

  // The full requirement
  await p.fill(F + ' input[name=email]', 'Test.Buyer@example.com');
  await p.locator(F + ' input[name=purpose][value=investment]').check({ force: true });
  await p.selectOption(F + ' select[name=budget]', '₹2 to 4 Cr');
  await p.selectOption(F + ' select[name=timeline]', 'Within 6 months');
  await p.locator(F + ' input[name=loc][value="North Bengaluru"]').check({ force: true });
  await p.locator(F + ' input[name=loc][value="East Bengaluru"]').check({ force: true });
  await p.locator(F + ' details.lmore summary').click();
  await p.locator(F + ' input[name=ptype][value=Apartment]').check({ force: true });
  await p.locator(F + ' input[name=size][value="3 BHK"]').check({ force: true });
  await p.fill(F + ' input[name=localities]', 'Hebbal, thanisandra , north bengaluru');
  await p.fill(F + ' textarea[name=message]', 'Near a good school.');
  if (width === 390 || width === 1440) await p.locator('dialog.lsheet').screenshot({ path: `${out}/form-filled-${width}.png` });
  if (axe && (width === 390 || width === 1440)) {
    await p.addScriptTag({ content: axe });
    const v = await p.evaluate(async () => (await window.axe.run('dialog.lsheet', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(x => x.id + ':' + x.nodes.length));
    check(`${width}px axe (WCAG 2 A and AA) on the filled form: no violations`, v.length === 0, v.join(' '));
  }
  await p.locator(F + ' button[type=submit]').click();
  await p.waitForSelector('dialog.lsheet .lok', { timeout: 10000 });
  const a = sent[0] || {}, d = a.details || {};
  check(`${width}px sends one request with the requirement`, sent.length === 1 && a.intent === 'shortlist' && a.consent === true && /may contact me/.test(a.consent_wording)
    && a.full_name === 'Test Buyer' && a.phone === '98450 12345' && a.message === 'Near a good school.', JSON.stringify(a).slice(0, 300));
  check(`${width}px answers sent: email, purpose, areas (no repeats), type, size, budget, timeline, WhatsApp first`,
    d.email === 'Test.Buyer@example.com' && d.purpose === 'investment' && JSON.stringify(d.locations) === JSON.stringify(['North Bengaluru', 'East Bengaluru', 'Hebbal', 'thanisandra'])
    && d.property_type === 'Apartment' && d.configuration === '3 BHK' && d.budget === '₹2 to 4 Cr' && d.timeline === 'Within 6 months' && d.contact_channel === 'whatsapp'
    && d.consent_version && d.area === undefined, JSON.stringify(d));
  check(`${width}px campaign sent: UTM tags, ad click, the referring site without its query, the first page`,
    d.attribution && d.attribution.utm_source === 'instagram' && d.attribution.utm_medium === 'paid_social' && d.attribution.utm_campaign === 'dec-north'
    && d.attribution.fbclid === 'xyz' && d.attribution.referrer === 'https://l.instagram.com/some/path' && /index\.html$/.test(d.attribution.landing_page || ''), JSON.stringify(d.attribution));
  const ok = await p.locator('dialog.lsheet .lok').innerText();
  check(`${width}px confirmation: reference, honest about timing, no promise that a home is available`,
    /BL-TEST0001/.test(ok) && /can take some time/.test(ok) && !/available|guarantee|match(ed)? (now|today)/i.test(ok), ok.replace(/\s+/g, ' '));
  if (width === 390 || width === 1440) await p.locator('dialog.lsheet').screenshot({ path: `${out}/sent-${width}.png` });

  // The same request again in this visit, from the sheet on the Homes page: nothing new is sent
  if (width === 390 || width === 1440) {
    await p.evaluate(() => window.BLLead.open('shortlist', {}));
    const S = '.lsheet form';
    await p.waitForSelector(S);
    const pre = await p.evaluate(S => ({ h: document.querySelector('#lsh-h').textContent, n: document.querySelector(S + ' [name=name]').value, e: document.querySelector(S + ' [name=email]').value }), S);
    check(`${width}px sheet: titled "Tell us what you need", name and email filled in from this visit`, pre.h === 'Tell us what you need' && pre.n === 'Test Buyer' && pre.e === 'Test.Buyer@example.com', JSON.stringify(pre));
    await p.locator(S + ' input[name=purpose][value=investment]').check({ force: true });
    await p.selectOption(S + ' select[name=budget]', '₹2 to 4 Cr');
    await p.selectOption(S + ' select[name=timeline]', 'Within 6 months');
    for (const v of ['North Bengaluru', 'East Bengaluru']) await p.locator(S + ` input[name=loc][value="${v}"]`).check({ force: true });
    await p.locator(S + ' details.lmore summary').click();
    await p.locator(S + ' input[name=ptype][value=Apartment]').check({ force: true });
    await p.locator(S + ' input[name=size][value="3 BHK"]').check({ force: true });
    await p.fill(S + ' input[name=localities]', 'Hebbal, thanisandra');
    await p.fill(S + ' textarea[name=message]', 'Near a good school.');
    await p.check(S + ' input[name=consent]');
    await p.locator(S + ' button[type=submit]').click();
    await p.waitForSelector('.lsheet .lok');
    const t = await p.locator('.lsheet .lok').innerText();
    check(`${width}px the same request again: "already have this request", same reference, nothing sent`, sent.length === 1 && /already have this request/.test(t) && /BL-TEST0001/.test(t), t.replace(/\s+/g, ' '));
    await p.locator('.lsx').click();

    // A server refusal reads plainly
    reply = { status: 400, json: { message: 'email check failed' } };
    await p.evaluate(() => window.BLLead.open('shortlist', { area: 'Hebbal' }));
    await p.waitForSelector(S);
    const pre2 = await p.evaluate(S => ({ open: document.querySelector(S + ' details.lmore').open, loc: document.querySelector(S + ' [name=localities]').value }), S);
    check(`${width}px an area not in the list (from a neighbourhood page) goes into the localities box, opened`, pre2.open && pre2.loc === 'Hebbal', JSON.stringify(pre2));
    await p.check(S + ' input[name=consent]');
    await p.locator(S + ' button[type=submit]').click();
    await p.waitForFunction(S => /email/.test(document.querySelector(S + ' .done').textContent), S, { timeout: 8000 });
    check(`${width}px a refusal from the database reads plainly and keeps the form`, sent.length === 2 && await p.locator(S + ' button[type=submit]').isEnabled());
    await p.locator('.lsx').click();
    await p.evaluate(() => window.BLLead.open('shortlist', { area: 'North Bengaluru' }));
    check(`${width}px an area in the list is ticked`, await p.locator('.lsheet input[name=loc][value="North Bengaluru"]').isChecked());
    await p.locator('.lsx').click();
  }

  // Other forms are unchanged: no email box on a call back
  await p.evaluate(() => window.BLLead.open('callback', {}));
  check(`${width}px a call back form has no requirement fields`, await p.evaluate(() => !document.querySelector('.lsheet [name=email], .lsheet [name=purpose], .lsheet [name=loc]')));
  await p.locator('.lsx').click();

  // Homes with no match offers the same form
  await p.goto(site + '#/homes');
  await p.waitForSelector('#page-view [data-lead="shortlist"]', { state: 'attached', timeout: 10000 });
  const empty = p.locator('#hres [data-lead="shortlist"]:visible');
  if (await empty.count()) {
    await empty.first().click();
    check(`${width}px Homes with no match: "Ask us to look for you" opens the requirement form`, await vis(p, '.lsheet form [name=purpose]'));
    await p.locator('.lsx').click();
  } else {
    const cta = p.locator('#page-view [data-lead="shortlist"]:visible').first();
    await cta.click();
    check(`${width}px Homes: "Get a shortlist" opens the requirement form`, await vis(p, '.lsheet form [name=purpose]'));
  }
  await p.context().close();
}

await browser.close();
for (const r of results) console.log(r[0] + ' ' + r[1]);
if (errors.length) console.log('PAGE ERRORS\n' + errors.join('\n'));
const failed = results.filter(r => r[0] === 'FAIL').length + errors.length;
console.log(failed ? `FAILED ${failed}` : `ALL PASSED (${results.length} checks)`);
process.exitCode = failed ? 1 : 0;
