// 1 Jan 2027: Post-Revamp Defect Resolution, the site side (BL-02 to BL-13), in jsdom with stand-in listings shaped the way
// boot.js gives them after reading the database. Enquiries go to a stand-in (BLDemoLead); nothing reaches Supabase or the CRM.
// Layout at real widths (BL-01, BL-05, BL-06) is checked in a browser by tests/browser/defects.mjs; here only the structure.
// Usage: node tests/defects.cjs   (needs jsdom; NODE_PATH may point at it)
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = name => fs.readFileSync(name, 'utf8');
const tick = (ms = 15) => new Promise(r => setTimeout(r, ms));
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

// ---------- possession.js on its own (BL-02, BL-03, BL-12)
{
  const { window: w } = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  w.eval(file('possession.js'));
  const P = w.BLPoss;
  for (const t of ['Dec 2030', 'December 2030', '31/12/2030', 'Q4 2030', 'this is not a date', '', 'Possession Dec 2030']) {
    assert.notEqual(P.parse(t, 'under_construction').status, 'ready_to_move', t);
    assert.notEqual(P.of({ poss: t, stage: 'under_construction' }).status, 'ready_to_move', t);
  }
  assert.equal(P.of({ poss: 'Ready to move', stage: 'under_construction' }).status, 'not_confirmed', 'text alone never makes a home ready');
  assert.equal(P.of({ poss: '', stage: 'ready_to_move' }).status, 'ready_to_move', 'a confirmed stage does');
  assert.equal(P.of({ possStatus: 'expected', possDate: '2020-06-30', possPrec: 'month', stage: 'under_construction' }).status, 'expected', 'a passed date is not Ready');
  assert.ok(P.overdue(P.of({ possStatus: 'expected', possDate: '2020-06-30', possPrec: 'month' })), 'a passed date is flagged as overdue');
  const cases = [['Dec 2030', '2030-12-31', 'month'], ['December 2030', '2030-12-31', 'month'], ['31/12/2030', '2030-12-31', 'day'],
    ['31-07-2032', '2032-07-31', 'day'], ['Q4 2030', '2030-12-31', 'quarter'], ['2030 Q2', '2030-06-30', 'quarter'], ['2030', '2030-12-31', 'year'],
    ['Possession Feb 2028', '2028-02-29', 'month'], ['Possession Sept 2031', '2031-09-30', 'month']];
  for (const [t, d, p] of cases) { const x = P.parse(t); assert.equal(x.date, d, t); assert.equal(x.precision, p, t); }
  assert.equal(P.parse('Possession Dec 2028 to Dec 2031, by phase').status, null, 'a range is left for a person');
  ok('text never makes a home Ready to move; month names, abbreviations, exact dates, quarters and years read correctly; ranges wait for a person');

  // Acceptance order: Ready to move, December 2031, June 2032, July 2032, Not yet confirmed (the bug put July before June)
  const homes = [
    { id: 'jul', poss: 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)', stage: 'under_construction' },
    { id: 'unk', poss: '', stage: 'pre_launch' },
    { id: 'jun', poss: 'Possession Jun 2032', stage: 'new_launch' },
    { id: 'rdy', poss: '', stage: 'ready_to_move' },
    { id: 'dec', possStatus: 'expected', possDate: '2031-12-31', possPrec: 'month', stage: 'new_launch' },
  ].map(l => ({ ...l, pz: P.of(l) }));
  assert.deepEqual([...homes].sort((a, b) => P.compare(a.pz, b.pz)).map(l => l.id), ['rdy', 'dec', 'jun', 'jul', 'unk']);
  ok('Earliest possession sorts Ready to move, December 2031, June 2032, July 2032, then Not yet confirmed');

  const jul = P.of({ possStatus: 'expected', possDate: '2032-07-31', possPrec: 'day', possReg: true });
  assert.equal(P.card(jul), 'Jul 2032');
  assert.deepEqual([...P.overview(jul)], ['Expected possession', 'July 2032']);
  assert.deepEqual([...P.detail(jul)], ['Registered possession date', '31 July 2032']);
  assert.deepEqual([...P.detail({ ...jul, registered: false })], ['Expected possession date', '31 July 2032'], '"Registered" only when verified');
  assert.equal(P.detail({ ...jul, precision: 'month' }), null, 'no exact line without an exact date');
  assert.deepEqual([...P.overview({ status: 'ready_to_move' })], ['Possession', 'Ready to move']);
  assert.deepEqual([...P.overview({ status: 'not_applicable' })], ['Possession', 'Not applicable']);
  assert.ok(!/\(\d{2}-\d{2}-\d{4}\)/.test(P.card(jul) + P.overview(jul).join(' ')), 'never "July 2032 (31-07-2032)"');
  ok('possession reads "Jul 2032" on cards, "Expected possession · July 2032" on the overview and "Registered possession date · 31 July 2032" only when verified');
}

// ---------- the site with stand-in listings
const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: false, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLElement.prototype.scrollBy = function () {};
w.requestAnimationFrame = f => setTimeout(f, 0);
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public' };
const sent = [];
w.BLDemoLead = async a => { sent.push(JSON.parse(JSON.stringify(a))); return 'BL-T' + String(sent.length).padStart(4, '0'); };
w.eval(file('data.js'));
const future = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const base = { tags: [], scene: 'apartment', size: 'm', sample: false, live: true, enquiries: true, featured: false, media: [], amenities: [], specs: [], pin: null,
  priceKnown: true, statusKnown: true, status: 'Under construction', dev: 'Real Developer', type: 'apartment', eoiState: 'not_open', docs: { brochure: null, layout: null } };
const photo = id => [{ kind: 'brickloop_render', path: `${id}/a.webp`, thumb_path: `${id}/a-s.webp`, caption: 'Render', position: 0, review_state: 'approved' },
  { kind: 'photo', path: `${id}/b.webp`, thumb_path: `${id}/b-s.webp`, caption: 'Site', position: 1, review_state: 'approved' }];
w.BL.listings = [
  { ...base, id: 'sobha', name: 'SOBHA OneWorld', loc: 'Old Madras Road near Hoskote, Marketed as "Greater Whitefield"', short: 'Hoskote', mm: 'East Bengaluru',
    cfg: '1, 2, 3 and 4 BHK', price: '₹1.65 Cr', priceFrom: 16500000, stage: 'under_construction', coll: 'first_address',
    possStatus: 'expected', possDate: '2032-07-31', possPrec: 'day', possReg: false, possPhases: [{ label: 'Phase 1 (Wings 1 & 2)', date: '2032-07-31', precision: 'day' }],
    media: photo('sobha'), why: 'A large township with its own schools planned.', suits: 'Families who can wait for 2032.', compromise: 'Far from the city centre today.',
    research: { infrastructure: ['Satellite Town Ring Road (planned)'], surroundings: [], market: ['Many launches nearby'] }, devt: { work_hubs: ['ITPL, 14 km'] }, sourceCount: 2, checked: '2026-12-31', rera: 'PRM/KA/RERA/1250/304/PR/080526/008634' },
  { ...base, id: 'brigade', name: 'Brigade Autograph', loc: 'Whitefield–Kadugodi Road', mm: 'East Bengaluru', cfg: '2, 3 and 4 BHK', price: '₹1.79 Cr', priceFrom: 17900000,
    stage: 'new_launch', coll: 'first_look', launch: 'newly_launched', possStatus: 'expected', possDate: '2032-06-30', possPrec: 'month', rera: 'PRM/X' },
  { ...base, id: 'santorra', name: 'Santorra at Godrej MSR City', loc: 'Devanahalli', mm: 'North Bengaluru', cfg: '3 BHK', price: '₹2.09 Cr', priceFrom: 20900000,
    stage: 'new_launch', coll: 'room_to_grow', possStatus: 'expected', possDate: '2031-12-31', possPrec: 'month', rera: 'PRM/Y' },
  { ...base, id: 'await', name: 'Awaiting Heights', loc: 'Bellandur', mm: 'East Bengaluru', cfg: '2 and 3 BHK', price: '₹1.2 Cr', stage: 'pre_launch', coll: 'first_look', launch: 'eoi', possStatus: 'not_confirmed', rera: 'PRM/Z' },
  { ...base, id: 'open', name: 'Open Window', loc: 'Hebbal', mm: 'North Bengaluru', cfg: '3 BHK', price: '₹2 Cr', stage: 'pre_launch', coll: 'first_look', launch: 'eoi',
    eoi: true, eoiState: 'open', eoiOpens: future(-2), eoiCloses: future(20), possStatus: 'not_confirmed', rera: 'PRM/Q', media: photo('open') },
  { ...base, id: 'shut', name: 'Shut Window', loc: 'Hebbal', mm: 'North Bengaluru', cfg: '3 BHK', price: '₹2 Cr', stage: 'new_launch', coll: 'long_view',
    eoi: true, eoiState: 'open', eoiOpens: future(-30), eoiCloses: future(-1), possStatus: 'not_confirmed', rera: 'PRM/R' },
  { ...base, id: 'ready', name: 'Ready Court', loc: 'Yelahanka', mm: 'North Bengaluru', cfg: '2 BHK', price: '₹90 L', stage: 'ready_to_move', coll: 'closer_to_life', possStatus: 'ready_to_move', status: 'Ready to move',
    docs: { brochure: 'available', layout: 'unavailable' } },
];
for (const x of ['nav', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'collections', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
const route = async h => { w.location.hash = h; await tick(); await tick(); };
const submit = fm => fm.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const pick = async (k, v) => { const s = $(`#discover [data-df="${k}"]`); s.value = v; s.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(); };
const cardOf = id => $(`#discover a.cover[href="#home/${id}"]`).closest('.cc');

(async () => {
  await tick(30);
  const U = w.BLUI;

  // BL-07: the card
  const c = cardOf('sobha');
  assert.equal($('.cc-t', c).textContent, 'SOBHA OneWorld');
  assert.equal($('.cc-l', c).textContent, 'Hoskote · East Bengaluru');
  assert.equal($('.cc-p', c).textContent, 'From ₹1.65 Cr');
  assert.equal($('.cc-d', c).textContent, '1–4 BHK · Jul 2032');
  assert.ok(!/Greater Whitefield|Marketed/.test(c.textContent), 'no marketing wording on the card');
  assert.equal($$('.cc-nav', c).length, 2, 'image arrows for more than one image');
  assert.ok($('.cc-img', c).contains($('.cc-nav', c)), 'the arrows sit inside the image');
  assert.equal(U.cfgShort('2 and 4 BHK'), '2, 4 BHK', 'no range that implies a 3 BHK');
  assert.equal(U.cfgShort('2, 3 and 3.5 BHK'), '2, 3, 3.5 BHK');
  assert.equal(U.cfgShort('1,500 to 2,400 sq ft plots'), '1,500 to 2,400 sq ft plots');
  assert.equal(U.shortLoc({ loc: 'Old Madras Road near Hoskote, Marketed as x' }), 'Old Madras Road near Hoskote', 'without a short location the first part is used');
  ok('the card reads SOBHA OneWorld / Hoskote · East Bengaluru / From ₹1.65 Cr / 1–4 BHK · Jul 2032, with the gallery arrows inside the image');

  // BL-08: no sketch for a genuine listing without images
  const s = cardOf('santorra');
  assert.ok($('.cc-ph', s) && !$('img.etch', s) && !/Sketch/.test(s.textContent), 'a plain placeholder, not an ink sketch');
  ok('a published home without an approved image shows a plain placeholder, never an ink sketch');

  // BL-04: launch states on cards
  assert.equal($('.cc-lb', cardOf('brigade')).textContent, 'Newly launched');
  assert.equal($('.cc-lb', cardOf('open')).textContent, 'Accepting EOIs now');
  assert.ok(!$('.cc-lb', cardOf('await')), 'awaiting official EOIs: no label');
  assert.ok(!$('.cc-lb', cardOf('shut')), 'a window past its closing date is not accepting');
  assert.equal(U.launchState(U.byId('await')), 'eoi_awaiting');
  assert.equal(U.launchState(U.byId('open')), 'eoi_open');
  assert.equal(U.launchState(U.byId('shut')), 'eoi_closed');
  assert.equal(U.launchState({ launch: 'eoi', stage: 'pre_launch', eoi: false }), 'eoi_awaiting', 'the classification alone never opens EOIs');
  ok('only an open, approved window inside its dates says Accepting EOIs now; the launch classification alone never does');

  // BL-04: project pages
  await route('#home/await');
  let v = $('#prop-view');
  assert.match($('#p-ask-h', v).textContent, /Notify me when EOIs open/);
  let fm = $('#p-ask form.lead', v);
  assert.equal(fm.dataset.intent, 'eoi_notify');
  fm.elements.name.value = 'Asha Rao'; fm.elements.phone.value = '9876543210'; fm.elements.consent.checked = true;
  submit(fm); await tick(40);
  let a = sent.pop();
  assert.equal(a.intent, 'callback'); assert.equal(a.details.open_items, 'Notify when EOIs open'); assert.equal(a.project, 'await');
  assert.ok(!/booked|allocated/.test(a.message || ''));
  await route('#home/open'); v = $('#prop-view');
  assert.match($('#p-ask-h', v).textContent, /Accepting EOIs now/);
  fm = $('#p-ask form.lead', v);
  assert.equal(fm.dataset.intent, 'eoi_request');
  fm.elements.name.value = 'Asha Rao'; fm.elements.phone.value = '9876543210'; fm.elements.consent.checked = true;
  submit(fm); await tick(40);
  assert.equal(sent.length, 0, 'an EOI request needs fresh confirmation');
  fm.elements.eoiConfirm.checked = true; submit(fm); await tick(40);
  a = sent.pop();
  assert.equal(a.details.open_items, 'EOI requested');
  assert.match($('#p-ask .lok', v).textContent, /Nothing is allocated until the developer confirms/);
  await route('#home/shut'); v = $('#prop-view');
  assert.match($('#p-ask-h', v).textContent, /EOIs have closed/);
  assert.equal($('#p-ask form.lead', v).dataset.intent, 'callback');
  ok('awaiting: Notify me when EOIs open; open: Request an EOI with fresh confirmation; closed: Speak to an advisor; each saved apart');

  // BL-11, BL-12: project page
  await route('#home/sobha'); v = $('#prop-view');
  const facts = $$('.xp-facts > div', v).map(x => x.textContent);
  assert.ok(facts.includes('Expected possessionJuly 2032'), facts.join(' | '));
  assert.match($('#p-homes', v).textContent, /Phase 1 \(Wings 1 & 2\)\s*Expected possession · 31 July 2032/);
  assert.doesNotMatch(v.textContent, /Registered possession date/, 'not registered until a Super Admin verifies it');
  assert.doesNotMatch(v.textContent, /July 2032 \(31-07-2032\)/);
  assert.deepEqual($$('#p-why .xwhy h3', v).map(x => x.textContent), ['Why we selected it', 'Who it is ideal for', 'What you should consider']);
  const res = $$('#p-loc details.xres > summary', v).map(x => x.textContent.replace(/\s+/g, ' ').trim());
  assert.deepEqual(res, ['Infrastructure (1)', 'Employment corridors (1)', 'Market considerations (1)', 'Sources and verification']);
  assert.ok($$('#p-loc details.xres', v).every(x => !x.open), 'research is closed until opened');
  ok('the project page leads with why, who for and what to consider; research folds away; possession by phase, never "Registered" unverified');

  // BL-13: documents by availability
  assert.deepEqual($$('#p-docs .xdocs button[data-doc]', v).map(b => b.textContent), ['Request brochure', 'Request floor plans'], 'unset: an advisor obtains it');
  await route('#home/ready'); v = $('#prop-view');
  assert.deepEqual($$('#p-docs .xdocs button[data-doc]', v).map(b => b.textContent), ['Email me the brochure', 'Notify me when available']);
  $('#p-docs [data-doc="layout"]', v).click(); await tick();
  fm = $('dialog.lsheet form.lead');
  assert.equal($('#lsh-h').textContent, 'Floor plans for Ready Court');
  fm.elements.name.value = 'Asha Rao'; fm.elements.email.value = 'asha@example.com'; fm.elements.consent.checked = true;
  submit(fm); await tick(40);
  a = sent.pop();
  assert.equal(a.details.open_items, 'Floor plans, notify when available');
  assert.match($('dialog.lsheet .lok').textContent, /We will let you know when the floor plans are available/);
  $('dialog.lsheet').close(); await tick();
  $('#p-docs [data-doc="brochure"]', v).click(); await tick();
  fm = $('dialog.lsheet form.lead');
  fm.elements.name.value = 'Asha Rao'; fm.elements.phone.value = '9876543210'; fm.elements.email.value = ''; fm.elements.consent.checked = true;
  submit(fm); await tick(40);
  assert.equal(sent.length, 0, 'an email address is needed for documents; the mobile stays optional');
  fm.elements.email.value = 'asha@example.com'; submit(fm); await tick(40);
  a = sent.pop();
  assert.equal(a.details.open_items, 'Brochure, by email');
  assert.match($('dialog.lsheet .lok').textContent, /We will email the approved brochure to you/);
  assert.doesNotMatch($('dialog.lsheet .lok').textContent, /has been sent|delivered|on its way/i, 'no delivery claim');
  $('dialog.lsheet').close(); await tick();
  ok('brochure and layouts follow their availability: email, request through an advisor, or notify; an email is needed; nothing claims delivery');

  // BL-02 on All homes
  await route('#/homes?sort=poss');
  const order = $$('#hres a.cover').map(x => x.getAttribute('href').slice(6));
  assert.deepEqual(order.slice(0, 4), ['ready', 'santorra', 'brigade', 'sobha'], order.join(' '));
  ok('All homes, Earliest possession: Ready Court, then Dec 2031, Jun 2032, Jul 2032, then the rest');

  // BL-10: empty states keep the filters
  await route('#top');
  await pick('budget', '0-100'); await pick('cfg', '4');
  assert.match($('.cl-none').textContent, /We haven't found the right match yet\./);
  $('.cl-none [data-lead="shortlist"]').click(); await tick();
  fm = $('dialog.lsheet form.lead');
  assert.equal(fm.elements.budget.value, 'Under ₹1 Cr', 'the budget comes along');
  assert.ok($('input[name="size"][value="4 BHK or more"]', fm).checked, 'the size comes along');
  $('dialog.lsheet').close(); await tick();
  $('.cl-none [data-dfclear]').click(); await tick();
  assert.ok(!$('.cl-none') && $$('#discover .cc').length === 7, 'clearing brings every collection back');
  ok('no match keeps the chosen budget and size in the requirement form; Clear filters restores every collection');

  // BL-06: layouts with 1, 2, 3, 6, 10 and 15 homes (stand-ins only, never published)
  const L = U.L, keep = L.slice();
  for (const k of [1, 2, 3, 6, 10, 15]) {
    L.length = 0;
    for (let i = 0; i < k; i++) L.push({ ...keep[0], id: 'fx' + i, name: 'Fixture ' + i, coll: 'room_to_grow' });
    w.BLCollections.draw();
    const sec = $('#c-room_to_grow');
    assert.equal($$('.cc', sec).length, k);
    assert.ok(!sec.classList.contains('cl-sparse') && $('.cl-head + .cl-row', sec), `title, line, then the row for ${k} (2 Jan 2027)`);
    assert.equal(!!$('.cl-arr', sec), k >= 2, `arrows offered for ${k} (shown only when the row overflows, as two homes do on a phone)`);
    if (k === 2) assert.ok($('.cl-ctl', sec).classList.contains('cl-fit'), 'two homes that fit show no arrows');
    assert.ok(!$('.cc-wide', sec), 'no stretched single card');
  }
  L.length = 0; keep.forEach(x => L.push(x)); w.BLCollections.draw();
  ok('every number of homes gets the same stacked layout; one home never has arrows, and from two homes up the arrows show only when the row overflows');

  // BL-09, BL-05: homepage messaging and hero
  const home = $('#home-view');
  assert.equal((home.textContent.match(/Not Every Property/g) || []).length, 1, 'the motto once on the homepage');
  assert.equal($$('#home-view a[href="#discover"]').filter(x => /Explore our selection/.test(x.textContent)).length, 1, 'one Explore our selection');
  assert.match($('.hx-alt a').textContent, /Get a second opinion/);
  // 1 Jan 2027: the hero is still (the scroll story is kept on archive/animated-hero-2027-01-01)
  assert.ok(!$('#top canvas') && !$('.day-cap') && !fs.existsSync('day.js'), 'no scroll animation in the hero');
  assert.match($('#vh-h').textContent.replace(/\s+/g, ' ').trim(), /^Homes\. Considered differently\.$/);
  assert.match($('#top .kicker').textContent.replace(/\s+/g, ' '), /Residential Advisory/);
  ok('the motto shows once, the hero keeps Explore our selection and Get a second opinion, and it has no scroll animation');

  console.log(`Defect resolution (site): ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
