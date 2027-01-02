// Residential discovery (1 Jan 2027): the homepage collections, the cards, the filters, First Look's empty state, the
// launch alert and the no-match block, in jsdom with the bundled sample listings. Enquiries go to a stand-in (BLDemoLead);
// nothing reaches Supabase or the CRM. Layout at real widths is checked in a browser (tests/browser), not here.
// Usage: node tests/collections.cjs   (needs jsdom; NODE_PATH may point at it)
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = name => fs.readFileSync(name, 'utf8');

const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: false, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLElement.prototype.scrollBy = function () {};
w.requestAnimationFrame = f => setTimeout(f, 0);
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
w.BL_CONFIG = { previewOnly: true, analytics: false };
const sent = [];
w.BLDemoLead = async a => { sent.push(JSON.parse(JSON.stringify(a))); return 'BL-TEST' + String(sent.length).padStart(4, '0'); };
for (const x of ['nav', 'data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'collections', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));

const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
const tick = () => new Promise(r => setTimeout(r, 10));
const route = async h => { w.location.hash = h; await tick(); await tick(); };
const submit = fm => fm.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const pick = async (k, v) => { const s = $(`#discover [data-df="${k}"]`); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(); };
const keys = () => $$('#discover section.cl').map(s => s.dataset.key);
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

(async () => {
  await tick();
  const BL = w.BL, C = w.BLCollections;

  // 1. Seven collections in the set order; First Look first; lifestyle collections without homes are left out
  assert.deepEqual([...BL.homeCollections.map(c => c.key)], ['first_look', 'first_address', 'closer_to_life', 'room_to_grow', 'world_of_your_own', 'beyond_the_city', 'long_view']);
  assert.deepEqual(keys(), ['first_look', 'first_address', 'closer_to_life', 'room_to_grow', 'world_of_your_own', 'long_view'], 'Beyond the City has no sample home, so it is left out');
  const fl = BL.homeCollections[0];
  assert.equal($('#c-first_look-h').textContent, fl.name);
  assert.equal($('#c-first_look .cl-w').textContent, fl.write, 'the write-up only; the accent line is not shown (2 Jan 2027)');
  ok('First Look first, then the lifestyle collections in their set order; an empty lifestyle collection is hidden');

  // 2. Three or more homes sit in a sideways row with arrows; one or two keep the same card beside the heading (BL-06)
  assert.equal($$('#c-first_look .cl-row .cc').length, 2);
  assert.ok(!$('.cl-sparse') && $('#c-first_look .cl-ctl.cl-fit'), 'two homes: the same stacked layout; arrows only if they overflow');
  assert.ok($('#c-first_address .cl-head + .cl-row .cc') && !$('#c-first_address .cl-arr'), 'one home: title, line, then the card; no arrows');
  ok('one or two homes keep the standard card under the title and line, without arrows; no home is stretched across the page');

  // 3. The card: image, name, location and type, starting price, configuration and possession; the whole card opens the home
  const card = $('#c-closer_to_life .cc'), l = BL.listings.find(x => x.id === 'p08');
  assert.equal($('a.cover', card).getAttribute('href'), '#home/p08');
  assert.match(card.textContent, new RegExp(l.name));
  assert.match(card.textContent, /Rajajinagar · West Bengaluru/);
  assert.match(card.textContent, /From ₹2\.9 Cr/);
  assert.match(card.textContent, /3–4 BHK · Sep 2027/);
  assert.ok(!/score|why we selected|compare/i.test(card.textContent), 'no scores, notes or compare on the card');
  assert.equal($$('button', card).filter(b => !b.closest('.cc-img')).length, 0, 'no buttons on the card beyond the photo browser');
  ok('each card shows the image, name, location and type, starting price, configuration and possession, and opens as a whole');

  // 4. Image labels (BL-04, BL-07): a project awaiting official EOIs carries no "Accepting EOIs" label; Newly launched shows
  const eoi = $('#c-first_look a.cover[href="#home/p04"]').closest('.cc'), nl = $('#c-first_look a.cover[href="#home/p07"]').closest('.cc');
  assert.ok(!/Accepting EOI|Register interest/i.test(eoi.textContent));
  assert.match($('.cc-lb', nl).textContent, /Newly launched/);
  assert.ok(!/Newly launched|Accepting EOIs/.test($('#c-long_view').textContent), 'labels only where they apply');
  ok('the launch label only shows where it applies; a project awaiting EOIs is not shown as accepting them');

  // 5. Homes without a collection stay off the homepage but are on All homes
  const p = w.BLUI.L.find(x => x.id === 'p05'), was = p.coll; p.coll = null;
  C.draw();
  assert.ok(!$('#discover a.cover[href="#home/p05"]'));
  await route('#/homes');
  assert.ok($('#page-view a.cover[href="#home/p05"]'), 'on All homes');
  p.coll = was; await route('#top'); C.draw();
  ok('a home with no collection is on All homes only');

  // 5b. A collection without homes is hidden, First Look included, and comes back once a home is in it (2 Jan 2027)
  const launches = w.BLUI.L.filter(x => x.coll === 'first_look'), back = launches.map(x => x.coll);
  launches.forEach(x => { x.coll = 'long_view'; }); C.draw();
  assert.ok(!$('#c-first_look') && !$('#discover .cl-empty'), 'no First Look section and no empty state');
  assert.equal(keys()[0], 'first_address');
  launches.forEach((x, i) => { x.coll = back[i]; }); C.draw();
  assert.equal(keys()[0], 'first_look', 'back first as soon as it has a home');
  ok('a collection with no home is hidden, First Look included, and shows again when a home is added');

  // 6. Filters narrow every collection at once; a collection with no match is hidden, First Look included
  await pick('type', 'villa');
  assert.deepEqual(keys(), ['room_to_grow', 'world_of_your_own'], 'villaments count as villas');
  assert.match($('#dfCount').textContent, /^3 homes/);
  assert.equal($('.df-clear').hidden, false);
  await pick('budget', '400-99999');
  assert.deepEqual($$('#discover a.cover').map(a => a.getAttribute('href')), ['#home/p05'], 'a villa above ₹4 Cr');
  assert.equal($$('#c-world_of_your_own .cc').length, 1, 'one match: one card');
  $('.df-clear').click(); await tick();
  assert.deepEqual(keys(), ['first_look', 'first_address', 'closer_to_life', 'room_to_grow', 'world_of_your_own', 'long_view']);
  assert.equal($('[data-df="type"]').value, '');
  await pick('cfg', 'plot');
  assert.deepEqual($$('#discover a.cover').map(a => a.getAttribute('href')), ['#home/p04']);
  await pick('cfg', ''); await pick('poss', 'ready');
  assert.ok($$('#discover a.cover').every(a => ['#home/p02', '#home/p06'].includes(a.getAttribute('href'))));
  await pick('poss', ''); await pick('loc', 'South Bengaluru');
  assert.deepEqual($$('#discover a.cover').map(a => a.getAttribute('href')).sort(), ['#home/p03', '#home/p07']);
  await pick('loc', '');
  ok('location, budget, property type, configuration and possession narrow every collection; Clear filters brings all back');

  // 7. Nothing matches (BL-10): one message, one main action, one Clear filters, one discreet notify link
  await pick('type', 'farm');
  assert.deepEqual(keys(), []);
  assert.match($('.cl-none').textContent, /We haven't found the right match yet\./);
  assert.match($('.cl-none').textContent, /Tell us what you're looking for\. We'll look beyond our current selection\./);
  assert.equal($$('#discover .btn').length, 1, 'one primary action');
  assert.equal($$('#discover [data-dfclear]').filter(b => !b.hidden).length, 1, 'one Clear filters');
  assert.equal($$('#discover [data-lead="launch_alert"]').length, 1, 'one notify prompt');
  $('.cl-none [data-lead="shortlist"]').click(); await tick();
  const sheet = $('dialog.lsheet');
  assert.equal(sheet.open, true); assert.equal($('form.lead', sheet).dataset.intent, 'shortlist');
  sheet.close(); await tick();
  ok('with no match: one message, Tell us your requirements, one Clear filters and one quiet Notify me link');

  // 8. Notify me saves a requirement marked Upcoming Launch Interest, apart from an official EOI
  $('.cl-none [data-lead="launch_alert"]').click(); await tick();
  let fm = $('dialog.lsheet form.lead');
  assert.equal(fm.dataset.intent, 'launch_alert');
  assert.ok($$('input[name="loc"]', fm).length && fm.elements.budget && $$('input[name="ptype"]', fm).length && $$('input[name="size"]', fm).length);
  fm.elements.name.value = 'Launch Tester'; fm.elements.phone.value = '9876543210'; fm.elements.consent.checked = true;
  $('input[name="loc"]', fm).checked = true; $('input[name="ptype"]', fm).checked = true;
  submit(fm); await tick(); await tick();
  const a = sent[sent.length - 1];
  assert.equal(a.intent, 'shortlist');
  assert.equal(a.details.open_items, 'Upcoming Launch Interest');
  assert.ok(a.details.locations.length && a.details.property_type);
  assert.ok(!/EOI/.test(JSON.stringify(a)), 'no official EOI wording');
  $('dialog.lsheet').close(); await tick();
  $('.cl-none [data-dfclear]').click(); await tick();
  ok('Notify me sends location, budget, type and configuration as Upcoming Launch Interest, not an EOI');

  // 9. Hidden collections and a new order from the console are followed
  const meta = BL.homeCollections;
  meta.find(c => c.key === 'long_view').order = 0.5; meta.find(c => c.key === 'room_to_grow').visible = false;
  C.draw();
  assert.deepEqual(keys(), ['first_look', 'long_view', 'first_address', 'closer_to_life', 'world_of_your_own']);
  meta.find(c => c.key === 'first_look').order = 99; C.draw();
  assert.equal(keys()[0], 'first_look', 'First Look stays first whatever its order');
  ok('the console order and visibility are followed; First Look always stays first');

  // 10. Homes inside a collection keep the order set in the console
  w.BLUI.L.find(x => x.id === 'p07').corder = 1; w.BLUI.L.find(x => x.id === 'p04').corder = 2; C.draw();
  assert.deepEqual($$('#c-first_look a.cover').map(a => a.getAttribute('href')), ['#home/p07', '#home/p04']);
  ok('homes inside a collection follow the order set in the console');

  console.log(`Collections: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
