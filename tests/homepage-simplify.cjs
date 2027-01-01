// Homepage simplification of 30 Dec 2026, revised 1 Jan 2027 for the seven collections (collections.js): hero, collections,
// the second opinion with the two tools, the Brickloop Difference, partners.
// 31 Dec 2026 (Suraj): the Our businesses section is gone; the services are in the menu and footer as Residential Advisory, Land Advisory, Retail Leasing.
// jsdom with the bundled samples; nothing reaches Supabase. Usage: node tests/homepage-simplify.cjs (needs jsdom).
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('fs');
const file = name => fs.readFileSync(name, 'utf8');
const html = file('index.html');
const { window: w } = new JSDOM(html, { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
w.BL_CONFIG = { previewOnly: true, analytics: false };
w.BLDemoLead = async () => 'QA123';
for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'collections', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
const tick = () => new Promise(r => setTimeout(r, 30));
const route = async h => { w.location.hash = h; await tick(); await tick(); };
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

(async () => {
  // 1. The order on the homepage (1 Jan 2027): hero, the collections, the second opinion with the two tools, the Difference, partners
  const home = $('#home-view');
  const order = $$(':scope > section:not([hidden]), :scope > aside', home).map(s => s.id);
  assert.deepEqual(order, ['top', 'discover', 'close', 'intelligence', 'partnersRow']);
  ok('hero, collections, second opinion and tools, the Brickloop Difference and partners, in that order');

  // 2. The hero: Homes. Considered differently. with the two calls to action, and a way straight to the homes
  assert.equal($('#top h1').textContent.replace(/\s+/g, ' ').trim(), 'Homes. Considered differently.');
  assert.match($('#top').textContent, /We help you find, assess and choose the right home in Bengaluru\./);
  assert.ok($$('#top a[data-to="discover"]').some(a => /Explore our selection/.test(a.textContent)));
  assert.ok($('#top .hx-alt a[data-lead="second_opinion"]'));
  assert.ok($('.day-skip[href="#discover"]'), 'a skip link to the homes');
  ok('the hero carries the new headline, Explore our selection, Get a second opinion and a skip link to the homes');

  // 3. The collections replace the old Selection block on the homepage
  assert.ok(!$('#selHomes') && !$('#discover .sel-card') && !$('#discover .sel-fit'), 'the old Selection block is gone');
  assert.ok($('#discover .df [data-df]'), 'filters sit above the collections');
  const secs = $$('#discover section.cl').map(x => x.dataset.key);
  assert.equal(secs[0], 'first_look', 'First Look comes first');
  assert.ok(secs.length >= 2);
  ok('the homepage shows filters, First Look first, then the lifestyle collections that have homes');

  // 4. Businesses and tools
  assert.ok(!$('#businesses'), 'Our businesses is gone from the homepage (31 Dec)');
  assert.deepEqual($$('#tools a').map(a => a.getAttribute('href')), ['#/yes-test', '#/true-cost']);
  assert.ok($('#close').contains($('#tools')), 'the tools sit with the second opinion');
  assert.equal($$('#intelligence a').length, 1); assert.equal($('#intelligence a').getAttribute('href'), '#/how-we-assess');
  ok('no Our businesses section; YES Test and True Cost sit with the second opinion; the Difference has one link to how we assess');

  // 5. No clutter left on the homepage
  for (const s of ['#life-profile', '#homeLead', '#dnExample', '.bl-checks', '.bl-paths', 'form', '#advisor']) assert.ok(!$(s, home), s + ' is gone from the homepage');
  ok('no Life Profile, inline form, Decision Note example, assessment accordion or old call-to-action block on the homepage');

  // 6. The closing block opens the second-opinion flow
  assert.equal($('#close h2').textContent, 'Already shortlisted a home?');
  assert.match($('#close').textContent, /Get a second opinion before you decide\./);
  assert.equal($('#close [data-lead="second_opinion"]').getAttribute('href'), '#/brief/second_opinion');
  ok('Already shortlisted a home? opens the second-opinion flow');

  // 7. Compare is nowhere on the customer site
  const shell = [html, file('app.js'), file('pages.js')].join('\n');
  assert.ok(!/href="#\/compare/.test(html), 'no Compare link in the page');
  assert.ok(!/>Compare</.test(html));
  for (const h of ['#/homes', '#/homes?view=grid', '#/zones', '#/how-we-assess']) {
    await route(h);
    assert.ok(!$('#page-view [data-cmp], #page-view a[href^="#/compare"]'), h + ' offers no Compare');
    assert.ok(!/\bCompare\b(?! the| it with the)/.test($('#page-view').textContent.replace(/compare (delivery|the progress|the all-in|it with the date)|before you compare/gi, '')), h + ' text');
  }
  await route('#home/' + w.BL.listings[0].id);
  assert.ok(!$('#prop-view a[href^="#/compare"]'), 'no Compare link on a property page');
  await route('#/compare/' + w.BL.listings[0].id);
  assert.equal(w.location.hash, '#/homes'); assert.match(d.title, /All homes/);
  assert.ok(!$$('#mainnav a, footer a').some(a => /compare/i.test(a.textContent + a.getAttribute('href'))));
  assert.ok(shell.includes('function compare('), 'the Compare code is kept, unrouted');
  ok('no Compare in navigation, cards, property pages, tools or footer; an old Compare link opens all homes');

  // 8. The Life Profile is off the customer site (1 Jan 2027); old links land on All homes
  await route('#/homes');
  assert.ok(!$('#page-view #lpFold') && !$('#page-view #life-profile'), 'no Life Profile on Homes');
  await route('#top'); await route('#life-profile');
  assert.equal(w.location.hash, '#/homes');
  await route('#top'); await route('#life-stories');
  assert.equal(w.location.hash, '#/homes');
  ok('no Life Profile on Homes; old Life Profile and story links open All homes');

  // 9. How we assess holds the four questions; the customer Decision Note page is gone (the second opinion replaces it)
  await route('#/how-we-assess');
  assert.deepEqual($$('#page-view .bl-checks summary').map(s => s.textContent), ['Who’s building it?', 'What’s approved?', 'What will you pay?', 'How will a weekday feel?']);
  assert.ok($('#page-view .bl-checks a[href="#/true-cost"]'));
  assert.ok(!$('#page-view a[href*="profile=open"]'));
  await route('#/decision-note');
  assert.equal(w.location.hash, '#/yes-test', 'an old Decision Note link opens the YES Test');
  assert.ok(!$$('#mainnav a, footer a').some(a => a.getAttribute('href') === '#/decision-note' || a.getAttribute('href') === '#life-profile'));
  ok('the four questions are on How we assess; Decision Note and Life Profile are off the menus, and an old Decision Note link opens the YES Test');

  // 10. Footer: the three businesses and both tools are there; no link points at a removed section
  await route('#top');
  const fl = $$('footer a').map(a => a.getAttribute('href'));
  for (const h of ['#/about', '#/land-acquisition', '#/retail-leasing', '#/yes-test', '#/true-cost', '#/how-we-assess', '#/contact']) assert.ok(fl.includes(h), h);
  const ids = new Set($$('[id]').map(e => e.id));
  for (const a of $$('a[href^="#"]')) { const h = a.getAttribute('href'); if (h.length > 1 && !/^#(\/|home\/)/.test(h)) assert.ok(ids.has(h.slice(1)), 'in-page link ' + h); }
  ok('the footer carries the businesses and tools; every in-page link has its target');

  console.log(`Homepage simplification: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
