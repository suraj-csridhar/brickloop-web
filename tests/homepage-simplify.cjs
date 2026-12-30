// Homepage simplification of 30 Dec 2026: one flagship (The Brickloop Selection), three businesses, two tools, one call to action.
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
for (const x of ['data', 'plates', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
const tick = () => new Promise(r => setTimeout(r, 30));
const route = async h => { w.location.hash = h; await tick(); await tick(); };
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

(async () => {
  // 1. The order on the homepage
  const home = $('#home-view');
  const order = $$(':scope > section:not([hidden]), :scope > aside', home).map(s => s.id);
  assert.deepEqual(order, ['top', 'discover', 'businesses', 'intelligence', 'tools', 'partnersRow', 'advisor']);
  ok('hero, Selection, businesses, the Brickloop Difference, tools, partners and the call to action, in that order');

  // 2. The hero and its story are exactly as on main (markup checked against the copy saved before the change, when given)
  const before = process.env.BEFORE_INDEX && file(process.env.BEFORE_INDEX);
  if (before) {
    const hero = s => s.slice(s.indexOf('<section class="day-wrap" id="top"'), s.indexOf('</section>', s.indexOf('<section class="day-wrap" id="top"')));
    assert.equal(hero(html), hero(before));
    ok('the hero markup is unchanged');
  }
  assert.equal($('.day-end .day-s').textContent, 'Homes we believe are worth a closer look.');
  assert.ok(!$('#discover .sel-copy'), 'the Selection does not repeat the line that ends the hero story');
  assert.equal($('#sel-h').textContent, 'The Brickloop Selection');
  ok('the hero ends on the Selection line, and the Selection section does not repeat it');

  // 3. Selection: up to three homes, a link to the full selection, the Life Profile as the guided way in
  assert.ok($$('#selHomes .sel-card').length <= 3);
  assert.equal($('#discover .sel-fit a').getAttribute('href'), '#/homes?profile=open');
  ok('the Selection links to the full selection and to the Life Profile inside it');

  // 4. Businesses and tools
  assert.deepEqual($$('#businesses a').map(a => [a.querySelector('b').textContent, a.getAttribute('href')]),
    [['Home Buying Advisory', '#/about'], ['Land Acquisition', '#/land-acquisition'], ['Retail Leasing', '#/retail-leasing']]);
  assert.deepEqual($$('#tools a').map(a => a.getAttribute('href')), ['#/yes-test', '#/true-cost']);
  assert.equal($$('#intelligence a').length, 1); assert.equal($('#intelligence a').getAttribute('href'), '#/how-we-assess');
  ok('three businesses link to their pages; YES Test and True Cost sit apart; the Difference has one link to how we assess');

  // 5. No clutter left on the homepage
  for (const s of ['#life-profile', '#homeLead', '#dnExample', '.bl-checks', '.bl-paths', 'form']) assert.ok(!$(s, home), s + ' is gone from the homepage');
  ok('no Life Profile, inline form, Decision Note example, assessment accordion or tool row on the homepage');

  // 6. The call to action opens the existing enquiry flows
  $('#advisor [data-lead="shortlist"]').click(); await tick();
  const sheet = $('dialog.lsheet');
  assert.equal(sheet.open, true); assert.equal($('form.lead', sheet).dataset.intent, 'shortlist');
  sheet.close(); await tick();
  assert.equal($('#advisor [data-lead="second_opinion"]').getAttribute('href'), '#/brief/second_opinion');
  ok('Speak to an advisor opens the shortlist enquiry; Request a second opinion opens the second-opinion flow');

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

  // 8. The Life Profile lives in the full selection on Homes
  await route('#/homes');
  const fold = $('#lpFold');
  assert.ok(fold && fold.contains($('#life-profile')) && !fold.open, 'on Homes, folded');
  await route('#/about');
  assert.ok($('#lpHold').contains($('#life-profile')), 'back in its holder when another page draws');
  await route('#top'); await route('#life-profile');
  assert.equal(w.location.hash, '#/homes?profile=open');
  assert.ok($('#lpFold').open && $('#lpFold').contains($('#lpStage [data-pri]')), 'an old #life-profile link opens it on Homes');
  await route('#top'); await route('#life-stories');
  assert.equal(w.location.hash, '#/homes?profile=open');
  // It still works there: pick a priority, go on, see suggestions
  $('[data-pri=time]').click(); await tick();
  $('[data-lp=next]').click(); await tick();
  assert.ok($('#lpStage').textContent.length > 40);
  // "Skip, show all homes" inside the fold folds it away rather than reloading
  await route('#top'); await route('#/homes?profile=open');
  const all = $('#lpFold a[href="#/homes"]');
  if (all) { all.click(); await tick(); assert.equal($('#lpFold').open, false); assert.equal(w.location.hash, '#/homes'); assert.ok($('#lpFold').contains($('#life-profile'))); }
  ok('Life Profile opens on Homes, keeps working there, and old links land on it');

  // 9. How we assess holds the four questions; Decision Note is reached from the second opinion, YES Test and About
  await route('#/how-we-assess');
  assert.deepEqual($$('#page-view .bl-checks summary').map(s => s.textContent), ['Who’s building it?', 'What’s approved?', 'What will you pay?', 'How will a weekday feel?']);
  assert.ok($('#page-view .bl-checks a[href="#/true-cost"]'));
  await route('#/decision-note');
  assert.ok(!/not found/i.test(d.title), 'the Decision Note page still opens');
  assert.ok(!$$('#mainnav a, footer a').some(a => a.getAttribute('href') === '#/decision-note' || a.getAttribute('href') === '#life-profile'));
  ok('the four questions are on How we assess; Decision Note and Life Profile are off the menus, and the Decision Note page still opens');

  // 10. Footer: the three businesses and both tools are there; no link points at a removed section
  await route('#top');
  const fl = $$('footer a').map(a => a.getAttribute('href'));
  for (const h of ['#/about', '#/land-acquisition', '#/retail-leasing', '#/yes-test', '#/true-cost', '#/how-we-assess', '#/contact']) assert.ok(fl.includes(h), h);
  const ids = new Set($$('[id]').map(e => e.id));
  for (const a of $$('a[href^="#"]')) { const h = a.getAttribute('href'); if (h.length > 1 && !/^#(\/|home\/)/.test(h)) assert.ok(ids.has(h.slice(1)), 'in-page link ' + h); }
  ok('the footer carries the businesses and tools; every in-page link has its target');

  console.log(`Homepage simplification: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
