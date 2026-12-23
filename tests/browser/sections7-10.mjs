// Sections 7 to 10 in a real browser (headless Chrome), at phone, tablet and desktop sizes: the compact form, the YES Test
// results, the Decision Note example, Saved homes and the partner rows. Checks that nothing overflows sideways, the form
// stays one column, targets are large enough on phones, and keyboard focus reaches the controls.
// Usage: serve the repo (python3 -m http.server 8765), then node tests/browser/sections7-10.mjs <screenshot folder>
// Needs puppeteer. The database is not asked: config.js is replaced with previewOnly, so the bundled sample homes show.
import puppeteer from 'puppeteer';
import fs from 'fs';
const out = process.argv[2] || '/tmp/shots/s710';
const sizes = [[320, 568, '320', true], [390, 844, '390', true], [768, 1024, '768', true], [1366, 768, '1366', false], [1920, 1080, '1920', false]];
const b = await puppeteer.launch({ headless: 'shell', args: ['--no-sandbox'] });
fs.mkdirSync(out, { recursive: true });
let fails = 0, passes = 0;
const check = (cond, msg) => { if (cond) passes++; else { fails++; console.log('  FAIL ' + msg); } };
for (const [w, h, n, mob] of sizes) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: mob, hasTouch: mob });
  await p.setRequestInterception(true);
  p.on('request', r => { const u = r.url(); if (u.includes('supabase.co') || u.includes('jsdelivr') || u.includes('esm.sh')) return r.abort(); if (/\/config\.js/.test(u)) return r.respond({ status: 200, contentType: 'application/javascript', body: "window.BL_CONFIG={previewOnly:true,analytics:false,consentVersion:'x',url:'https://example.invalid',key:'x'};" }); r.continue(); });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  const go = async hash => { await p.evaluate(h => { location.hash = h; }, hash); await new Promise(r => setTimeout(r, 700)); };
  await p.goto('http://localhost:8765/', { waitUntil: 'networkidle2', timeout: 30000 }).catch(e => console.log('goto', e.message));
  await new Promise(r => setTimeout(r, 1200));
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); // each size starts as a new visitor
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  // Homepage form
  const form = await p.evaluate(() => {
    const f = document.querySelector('#homeLead form.lead'); if (!f) return null;
    f.scrollIntoView();
    const xs = [...f.querySelectorAll('.lhelp, .lme, .lcons, button[type=submit]')].map(e => e.getBoundingClientRect().left | 0);
    const btn = f.querySelector('button[type=submit]').getBoundingClientRect();
    return { lefts: xs, btnH: btn.height, help: f.querySelectorAll('input[name=help]').length };
  });
  check(form && form.help === 3, `${n}: homepage form has the three Homes choices`);
  check(form && new Set(form.lefts).size === 1, `${n}: homepage form is one column (${form && form.lefts})`);
  check(!mob || (form && form.btnH >= 44), `${n}: Send request is at least 44px tall on phones (${form && form.btnH})`);
  check(await wide() <= 1, `${n}: homepage has no sideways scroll`);
  await p.screenshot({ path: `${out}/home-form-${n}.png` });
  // Keyboard: Tab reaches the help choice, the contact field, the consent box and Send request in order
  const order = await p.evaluate(() => {
    const f = document.querySelector('#homeLead form.lead');
    const els = [...f.querySelectorAll('input, select, textarea, button, summary, a[href]')].filter(e => !e.closest('[hidden]') && !e.closest('.hp') && !e.disabled && e.offsetParent !== null);
    return els.map(e => e.name || e.tagName.toLowerCase()).slice(0, 12);
  });
  check(order.indexOf('help') < order.indexOf('contact') && order.indexOf('contact') < order.indexOf('consent') && order.includes('summary'), `${n}: keyboard order is help, contact, consent, details (${order.join(',')})`);
  // Contact page and the sheet
  await go('#/contact');
  check(await wide() <= 1, `${n}: contact page has no sideways scroll`);
  await p.screenshot({ path: `${out}/contact-${n}.png`, fullPage: false });
  // YES Test results with a serious Red
  await go('#/yes-test');
  await p.evaluate(() => { document.querySelector('input[name=ytDecision][value=pay]').click(); document.querySelector('[data-start=quick]').click(); });
  await new Promise(r => setTimeout(r, 200));
  for (const a of ['no', 'yes', 'yes']) { await p.evaluate(a => document.querySelector(`[data-yt=${a}]`).click(), a); await new Promise(r => setTimeout(r, 120)); }
  const yres = await p.evaluate(() => ({ serious: !!document.querySelector('.ytlead.serious'), cards: [...document.querySelectorAll('.ytready')].map(e => e.getBoundingClientRect().top | 0) }));
  check(yres.serious, `${n}: YES Test shows the serious Red first`);
  check(!mob || w > 640 || yres.cards[0] !== yres.cards[1], `${n}: readiness cards stack on small phones`);
  check(await wide() <= 1, `${n}: YES Test results have no sideways scroll`);
  await p.screenshot({ path: `${out}/yes-${n}.png` });
  // Decision Note example
  await go('#/decision-note');
  check(await wide() <= 1, `${n}: Decision Note has no sideways scroll`);
  await p.screenshot({ path: `${out}/note-${n}.png` });
  // Saved homes: save from a card with the keyboard
  await go('#/homes');
  await p.focus('[data-saveh]'); await p.keyboard.press('Enter'); await new Promise(r => setTimeout(r, 200));
  const pressed = await p.evaluate(() => document.querySelector('[data-saveh]').getAttribute('aria-pressed'));
  check(pressed === 'true', `${n}: Save works from the keyboard`);
  check(await wide() <= 1, `${n}: Homes with Save toggles has no sideways scroll`);
  await go('#/saved');
  check(await p.evaluate(() => document.querySelectorAll('.svdl li').length) === 1, `${n}: Saved homes lists the saved home`);
  check(await wide() <= 1, `${n}: Saved homes has no sideways scroll`);
  await p.screenshot({ path: `${out}/saved-${n}.png` });
  // Partner rows
  for (const [hash, k] of [['#/land-acquisition', 6], ['#/retail-leasing', 3]]) {
    await go(hash);
    check(await p.evaluate(() => document.querySelectorAll('.svc-row li').length) === k, `${n}: ${hash} shows ${k} names`);
    check(await wide() <= 1, `${n}: ${hash} has no sideways scroll`);
  }
  await p.evaluate(() => document.querySelector('.svc-rel') && document.querySelector('.svc-rel').scrollIntoView());
  await p.screenshot({ path: `${out}/retail-row-${n}.png` });
  check(!errs.length, `${n}: no page errors (${errs.join(' | ')})`);
  await p.close();
}
await b.close();
console.log(`Sections 7 to 10 browser checks: ${passes} passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
