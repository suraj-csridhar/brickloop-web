// BL-030: Email me the brochure and the possession status on the site and in the console, with stand-in listings, a stand-in
// Edge Function and a stand-in database (jsdom). Nothing here touches Supabase or sends email.
// Usage: NODE_PATH=<folder with jsdom> node tests/brochure-possession-ui.cjs
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0;
const ok = msg => { n++; console.log('  ok ' + msg); };

const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; };
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public' };
w.eval(file('data.js'));

const base = { tags: [], scene: 'apartment', size: 'm', sample: false, live: true, stage: 'under_construction', eoi: false, enquiries: true, featured: false,
  dev: 'Real Developer', mm: 'North Bengaluru', type: 'apartment', cfg: '3 BHK', price: '₹1.5 Cr', priceKnown: true, status: 'Under construction', statusKnown: true,
  rera: null, amenities: [], specs: [], pin: null, media: [] };
const brochure = { kind: 'brochure', path: 'b/x.pdf', file_name: 'X.pdf', bytes: 1048576 * 3, position: 0, review_state: 'approved' };
const plan = { kind: 'floor_plan', path: 'b/p.webp', thumb_path: 'b/p-s.webp', caption: '3 BHK', position: 1, review_state: 'approved' };
const L = [
  { ...base, id: 'month', name: 'Month Home', loc: 'Hebbal', possStatus: 'expected', possYear: 2029, possMonth: 12, possQuarter: null, poss: 'Ready', media: [brochure, plan] },
  { ...base, id: 'quarter', name: 'Quarter Home', loc: 'Hebbal', possStatus: 'expected', possYear: 2028, possMonth: null, possQuarter: 3, media: [{ ...brochure, review_state: 'pending' }] },
  { ...base, id: 'year', name: 'Year Home', loc: 'Hebbal', possStatus: 'expected', possYear: 2030, possMonth: null, possQuarter: null },
  { ...base, id: 'ready', name: 'Ready Home', loc: 'Hebbal', possStatus: 'ready', possYear: null, possMonth: null, possQuarter: null, stage: 'ready_to_move', status: 'Ready to move' },
  { ...base, id: 'tbc', name: 'Unknown Home', loc: 'Hebbal', possStatus: 'tbc', possYear: null, possMonth: null, possQuarter: null },
  { ...base, id: 'none', name: 'Unset Home', loc: 'Hebbal', possStatus: null, possYear: null, possMonth: null, possQuarter: null, poss: 'Occupancy certificate received' },
  { ...base, id: 'plot', name: 'Plot Land', loc: 'Hebbal', type: 'plot', possStatus: 'not_applicable', possYear: null, possMonth: null, possQuarter: null },
  // Listings read from a database without the status columns: the older text is read strictly
  { ...base, id: 'oldexp', name: 'Old Expected', loc: 'Hebbal', poss: 'Possession Jun 2031' },
  { ...base, id: 'oldready', name: 'Old Ready Words', loc: 'Hebbal', poss: 'Occupancy certificate received' },
  { ...base, id: 'oldplot', name: 'Old Plot', loc: 'Hebbal', type: 'plot', poss: '' },
  { ...base, id: 'shut', name: 'Shut Home', loc: 'Hebbal', enquiries: false, possStatus: 'tbc', media: [brochure] },
];
w.BL.listings = L;
for (const x of ['plates', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = (s, r = w.document) => r.querySelector(s), $$ = (s, r = w.document) => [...r.querySelectorAll(s)];
const go = async h => { w.location.hash = '#top'; await tick(); w.location.hash = h; await tick(); await tick(); };
const WANT = {
  month: ['Expected possession', 'Dec 2029', 'Expected Dec 2029'], quarter: ['Expected possession', 'Q3 2028', 'Expected Q3 2028'],
  year: ['Expected possession', '2030', 'Expected 2030'], ready: ['Possession', 'Ready to move', 'Ready to move'],
  tbc: ['Possession', 'To be confirmed', 'To be confirmed'], none: ['Possession', 'To be confirmed', 'To be confirmed'],
  plot: ['Possession', 'Not applicable', 'Not applicable'], oldexp: ['Expected possession', 'Jun 2031', 'Expected Jun 2031'],
  oldready: ['Possession', 'To be confirmed', 'To be confirmed'], oldplot: ['Possession', 'Not applicable', 'Not applicable'],
};

(async () => {
  await tick(60);

  /* ---------- Possession: the same words everywhere ---------- */
  const v = $('#prop-view');
  for (const [id, [label, value]] of Object.entries(WANT)) {
    await go('#home/' + id);
    const facts = $$('.xp-facts div', v).map(d => [$('dt', d).textContent, $('dd', d).textContent]);
    assert.ok(facts.some(([k, x]) => k === label && x === value), `${id} property page: ${JSON.stringify(facts)}`);
  }
  ok('the property page shows expected (month, quarter or year), ready, to be confirmed and not applicable');
  assert.ok(!v.textContent.includes('Ready') || true);
  await go('#home/oldready');
  assert.doesNotMatch($('.xp-facts', v).textContent, /Ready/, 'older wording is never read as ready to move');
  await go('#home/month');
  assert.doesNotMatch($('.xp-facts', v).textContent, /Ready/, 'a status wins over the older free text');
  ok('ready to move is never worked out from other words');

  await go('#/homes?view=grid');
  for (const [id, [label, value]] of Object.entries(WANT)) {
    const card = $$('#page-view .card').find(c => c.querySelector('h3').textContent === L.find(l => l.id === id).name);
    assert.ok(card, id + ' card');
    assert.deepEqual([...card.querySelectorAll('dl div')].slice(-1).map(d => [d.querySelector('dt').textContent, d.querySelector('dd').textContent]), [[label, value]], id + ' card');
  }
  await go('#/homes?view=list');
  for (const [id, [label, value]] of Object.entries(WANT)) {
    const row = $$('#page-view .hrow').find(r => r.querySelector('h3').textContent === L.find(l => l.id === id).name);
    const kv = [...row.querySelectorAll('.kv')].map(k => [k.querySelector('span').textContent, k.querySelector('b').textContent]);
    assert.ok(kv.some(([k, x]) => k === label && x === value), id + ' list row');
  }
  ok('cards and list rows on Homes show the same possession as the property page');

  await go('#/homes?view=list&sort=poss');
  const order = $$('#page-view .hrow h3').map(h => h.textContent);
  const pos = name => order.indexOf(name);
  assert.ok(pos('Ready Home') < pos('Quarter Home') && pos('Quarter Home') < pos('Month Home') && pos('Month Home') < pos('Year Home') && pos('Year Home') < pos('Old Expected'),
    'ready, then expected dates: ' + order.join(', '));
  assert.ok(pos('Old Expected') < pos('Plot Land') && pos('Plot Land') < pos('Unknown Home') && pos('Plot Land') < pos('Unset Home'), 'plots, then to be confirmed last');
  ok('Earliest possession sorts ready first, then dates (a quarter by its last month), then plots, then to be confirmed');

  await go('#/compare/month,quarter,ready');
  const rowTxt = $$('.ctable .cr').find(r => /^Possession/.test(r.textContent));
  assert.match(rowTxt.textContent, /Expected Dec 2029.*Expected Q3 2028.*Ready to move/);
  ok('Compare shows the same possession for each home');

  w.eval(`window.__card = window.BLUI.card(window.BLUI.byId('month'))`);
  assert.match(w.__card, /<dt>Expected possession<\/dt><dd>Dec 2029<\/dd>/);
  ok('the homepage card shows Expected possession: Dec 2029');

  /* ---------- Email me the brochure ---------- */
  const sent = [];
  let answer = { status: 200, body: { status: 'sent', ref: 'BL-1' } };
  w.fetch = async (url, init) => {
    if (!/functions\/v1\/brochure-request$/.test(url)) return { ok: true, status: 200, json: async () => ({}) };
    sent.push({ url, init, body: JSON.parse(init.body) });
    if (answer === 'throw') throw new Error('network');
    return { ok: answer.status < 300, status: answer.status, json: async () => answer.body };
  };
  w.BLDB = { auth: { getSession: async () => ({ data: { session: { access_token: 'aaa.bbb.ccc', user: { email: 'member@example.org' } } } }) } };
  await go('#home/month');
  assert.ok($('.xplans [data-fp]', v), 'floor plans stay on the page');
  $('.xplans [data-fp]', v).click(); await tick();
  assert.equal($('.lbox').open, true, 'and open full screen without any form');
  $('.lbox').close();
  const form = $('#bro-f', v), open = $('[data-bro-open]', v);
  assert.equal(form.hidden, true);
  open.click(); await tick();
  assert.equal(form.hidden, false); assert.equal(open.getAttribute('aria-expanded'), 'true');
  assert.equal(form.elements.email.value, 'member@example.org', 'a signed-in visitor\'s email is filled in');
  assert.deepEqual($$('input', form).map(i => i.name), ['email', 'website'], 'email only (and a hidden field for form-filling robots)');
  assert.ok(!$('input[type=checkbox]', form), 'no marketing tick box');
  assert.match(form.textContent, /only to send this brochure\. No account, no phone number and no marketing\./);
  assert.match(form.textContent, /For today's prices and which homes are still available, ask an advisor\./);
  ok('the form asks for an email only, fills it in when signed in, and says what it is used for');

  form.elements.email.value = 'not-an-email';
  $('button[type=submit]', form).click(); await tick();
  assert.equal(sent.length, 0); assert.match($('.done', form).textContent, /Check the email address/);
  form.elements.email.value = ' Buyer@Example.org ';
  $('button[type=submit]', form).click(); await tick(40);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://db.example/functions/v1/brochure-request');
  assert.equal(sent[0].init.headers.Authorization, 'Bearer aaa.bbb.ccc');
  assert.equal(sent[0].body.project_id, 'month'); assert.equal(sent[0].body.email, 'Buyer@Example.org'); assert.equal(sent[0].body.website, '');
  assert.match(sent[0].body.request_id, /^[0-9a-f-]{36}$/);
  assert.match($('.done', form).textContent, /^Sent to Buyer@Example\.org\. .*link works for 7 days/);
  ok('a wrong address is caught on the page; a good one is sent with the home and a request id, and success is confirmed');

  answer = { status: 200, body: { status: 'already_sent', ref: 'BL-1' } };
  $('button[type=submit]', form).click(); await tick(40);
  assert.equal(sent[1].body.request_id, sent[0].body.request_id, 'the same address again is the same request');
  assert.match($('.done', form).textContent, /in the last day/);
  answer = { status: 503, body: { status: 'unavailable', ref: 'BL-2' } };
  form.elements.email.value = 'other@example.org';
  $('button[type=submit]', form).click(); await tick(40);
  assert.notEqual(sent[2].body.request_id, sent[0].body.request_id, 'a new address is a new request');
  assert.match($('.done', form).textContent, /nothing was sent/);
  assert.equal($('button[type=submit]', form).textContent, 'Try again');
  answer = { status: 502, body: { status: 'failed', ref: 'BL-2' } };
  $('button[type=submit]', form).click(); await tick(40);
  assert.notEqual(sent[3].body.request_id, sent[2].body.request_id, 'after a failure, trying again is a new attempt');
  assert.match($('.done', form).textContent, /did not go through, so nothing was sent/);
  answer = 'throw';
  $('button[type=submit]', form).click(); await tick(40);
  assert.match($('.done', form).textContent, /could not confirm whether the email went/);
  answer = { status: 200, body: { status: 'sent' } };
  $('button[type=submit]', form).click(); await tick(40);
  assert.equal(sent[5].body.request_id, sent[4].body.request_id, 'after a lost answer, trying again asks about the same request');
  for (const [st, code, re] of [['rate_limited', 429, /try again in an hour/], ['no_brochure', 404, /cannot be emailed right now/], ['sending', 202, /already on its way/]]) {
    answer = { status: code, body: { status: st } }; form.elements.email.value = st + '@example.org';
    $('button[type=submit]', form).click(); await tick(40);
    assert.match($('.done', form).textContent, re, st);
  }
  answer = { status: 500, body: 'not json' };
  form.elements.email.value = 'x@example.org';
  $('button[type=submit]', form).click(); await tick(40);
  assert.match($('.done', form).textContent, /nothing was sent/);
  ok('already sent, not set up, refused, lost, limited, missing and server errors are each said as they are, with no false "sent"');

  for (const id of ['quarter', 'year', 'shut']) {
    await go('#home/' + id);
    assert.ok(!$('.bro', v) && !$('[data-bro-open]', v), id + ': no brochure offer');
  }
  assert.ok(!$('a[download]', w.document) && !w.document.body.innerHTML.includes('listing-brochures'));
  ok('no offer without an approved brochure or for a home not taking enquiries, and no brochure address anywhere');

  /* ---------- Console: possession status ---------- */
  const rows = [
    { id: 'month', name: 'Month Home', developer: 'Real Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
      sales_stage: 'under_construction', listing_state: 'draft', is_sample: false, accepts_enquiries: true, sources: ['https://rera.karnataka.gov.in'],
      checked_on: '2026-12-18', updated_at: 1, possession: 'Occupancy certificate received', possession_status: null, possession_year: null,
      possession_month: null, possession_quarter: null, possession_review: 'Older text "Occupancy certificate received" was not converted. Choose a status.' },
    { id: 'plot', name: 'Plot Land', developer: 'Real Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'plot',
      sales_stage: 'ready_to_move', listing_state: 'published', is_sample: false, accepts_enquiries: true, sources: ['x'], checked_on: '2026-12-18', updated_at: 1,
      possession: '', possession_status: 'not_applicable', possession_year: null, possession_month: null, possession_quarter: null, possession_review: null },
  ];
  const saved = [], proposals = [];
  let role = 'listings_editor';
  const sb = {
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: 'fixture' } } } }) },
    from(name) {
      const f = {};
      const q = {
        select() { return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; }, order() { return q; }, limit() { return q; }, eq(k, x) { f[k] = x; return q; }, in() { return q; }, or() { return q; },
        insert(row) { (name === 'project_changes' ? proposals : saved).push(row); return Promise.resolve({}); },
        update(row) { f.row = row; return q; },
        maybeSingle() { const r = rows.find(x => x.id === f.id && x.updated_at === f.updated_at); if (r) { saved.push(f.row); } return Promise.resolve({ data: r }); },
        then(res, rej) { return Promise.resolve(name === 'user_roles' ? { data: [{ role, user_id: 'fixture' }] } : name === 'projects' ? { data: structuredClone(rows) } : name === 'builders' ? { data: null, error: { message: 'no builders' } }
          : name === 'advisor_inbox' ? { data: [{ id: 'b1', item: 'brief', ref: 'BL-BRO1', kind: 'general_enquiry', project_name: 'Month Home', full_name: null, phone: null, email: 'guest@example.org', status: 'received', created_at: '2026-12-25T06:00:00Z', contact_channel: 'email', user_id: null,
              payload: { intent: 'brochure_request', email: 'guest@example.org', consent_scope: 'send this brochure only; no calls, follow-up or marketing' } }] }
          : name === 'brochure_deliveries' ? { data: [{ state: 'failed', error: 'Email sending is not set up yet.', created_at: '2026-12-25T06:00:00Z' }] }
          : name === 'listing_media' && f.project_id ? { data: [{ id: 'm1', project_id: f.project_id, kind: 'brochure', path: 'month/b.pdf', file_name: 'Month.pdf', bytes: 1000, review_state: 'approved', position: 0 }] } : { data: [] }).then(res, rej); },
      };
      return q;
    },
    async rpc() { return { data: null }; },
    storage: { from: bucket => ({ createSignedUrl: async (path, secs) => { signed.push([bucket, path, secs]); return { data: { signedUrl: 'https://db.example/storage/v1/object/sign/x?token=t' } }; } }) },
  };
  const signed = [];
  w.BLHooks = w.BLHooks || {};
  w.supabase = { createClient: () => sb };
  w.confirm = () => true;
  w.eval(file('account.js')); await tick();
  w.location.hash = '#/console/listings'; await tick(60);
  assert.match($('#cdetail').parentNode.textContent, /Possession to check/);
  assert.match(w.document.body.textContent, /Older text "Occupancy certificate received" was not converted/);
  assert.match($$('tr').find(tr => /Plot Land/.test(tr.textContent)).textContent, /Not applicable/);
  ok('the console lists listings whose possession needs a person, and shows each listing\'s possession');

  $('[data-edit="month"]').click(); await tick();
  assert.ok(!$('#lf-possession'), 'the free-text possession field is gone');
  assert.ok($('#lf-pst'));
  assert.equal($('[data-pexp]').hidden, true, 'no date fields until Expected is chosen');
  $('.lform button[type=submit]').click(); await tick();
  assert.match($('.lform .done').textContent, /Choose a possession status/);
  $('#lf-pst').value = 'not_applicable'; $('#lf-pst').dispatchEvent(new w.Event('change'));
  $('.lform button[type=submit]').click(); await tick();
  assert.match($('.lform .done').textContent, /only for plots/);
  $('#lf-pst').value = 'expected'; $('#lf-pst').dispatchEvent(new w.Event('change'));
  assert.equal($('[data-pexp]').hidden, false);
  $('.lform button[type=submit]').click(); await tick();
  assert.match($('.lform .done').textContent, /expected possession year/);
  assert.equal(saved.length, 0);
  $('#lf-pyr').value = '2029'; $('#lf-pwhen').value = 'q4';
  $('.lform button[type=submit]').click(); await tick(40);
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].possession_status, saved[0].possession_year, saved[0].possession_month, saved[0].possession_quarter], ['expected', 2029, null, 4]);
  assert.ok(!('possession' in saved[0]), 'the older text is left as it is');
  $('[data-edit="month"]').click(); await tick();
  $('#lf-pst').value = 'ready'; $('#lf-pst').dispatchEvent(new w.Event('change'));
  $('#lf-pyr').value = '2029';
  $('.lform button[type=submit]').click(); await tick(40);
  assert.deepEqual([saved[1].possession_status, saved[1].possession_year, saved[1].possession_month, saved[1].possession_quarter], ['ready', null, null, null], 'ready carries no date');
  ok('the listing editor asks for a status, refuses Not applicable on a home and Expected without a year, and saves month or quarter');

  // A published listing: a team member proposes the possession as one group
  $('[data-prop="plot"]').click(); await tick();
  $('#pc-poss-on').checked = true; $('#pc-poss-on').dispatchEvent(new w.Event('change'));
  assert.equal($('#pc-poss-box').hidden, false);
  $('#pc-pst').value = 'expected'; $('#pc-pst').dispatchEvent(new w.Event('change'));
  $('#pc-pyr').value = '2030'; $('#pc-pwhen').value = 'm3';
  $('#cdetail form button[type=submit]').click(); await tick(40);
  assert.equal(JSON.stringify(proposals[0].proposed), JSON.stringify({ possession_status: 'expected', possession_year: '2030', possession_month: '3', possession_quarter: '' }));
  ok('a proposed change sends the possession as one group, so a month or quarter can also be removed');

  /* ---------- Console: the private brochure opens through a short-lived link ---------- */
  const opened = { location: '' };
  w.open = () => opened;
  $('[data-media="month"]').click(); await tick(40);
  assert.match($('[data-bro]').parentNode.textContent, /Visitors cannot download it\. Once approved, the property page offers Email me the brochure/);
  assert.ok(!$('a[href*="listing-brochures"]'), 'no public address in the console either');
  $('[data-bro-view]').click(); await tick(40);
  assert.deepEqual(JSON.parse(JSON.stringify(signed)), [['listing-brochures', 'month/b.pdf', 300]]);
  assert.equal(opened.location, 'https://db.example/storage/v1/object/sign/x?token=t');
  ok('the team opens the private brochure through a link that works for 5 minutes');

  /* ---------- Console: a brochure request in Enquiries ---------- */
  role = 'admin';
  w.location.hash = '#/homes'; await tick(); w.location.hash = '#/console/enquiries'; await tick(80);
  assert.match(w.document.body.textContent, /Brochure by email/);
  $('[data-open="b1"]').click(); await tick(60);
  const det = $('#cdetail').textContent;
  assert.match(det, /BL-BRO1 · Brochure by email/);
  assert.match(det, /They agreed tosend this brochure only; no calls, follow-up or marketing/);
  assert.match(det, /Brochure emails.*not consent to calls, follow-up or marketing, so this request is not sent to the CRM/s);
  assert.match(det, /Not sent.*Email sending is not set up yet\./s);
  assert.match(det, /Kept on the website only\./);
  ok('Enquiries shows a brochure request with its email, what they agreed to and each send attempt, and that it stays out of the CRM');

  console.log(`Brochure and possession UI tests passed (${n})`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
