// 30 Dec 2026 listing simplification: the one listing card, the six-section project page with the brochure by email, the
// five-module console sidebar with its redirects, the five-tab listing editor, the Overview and the Enquiries types.
// jsdom with a stand-in database. Nothing here touches Supabase.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0;
const ok = msg => { n++; console.log('  ok ' + msg); };

function page(config) {
  const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.BL_CONFIG = config;
  return w;
}
const SITE = ['app', 'collections', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients'];

async function publicTests() {
  const w = page({ previewOnly: true, analytics: false });
  for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion']) w.eval(file(x + '.js'));
  w.BL.source = 'preview';
  Object.assign(w.BL.listings[0], { featured: true, why: 'Walk to the metro in eight minutes.', compromise: 'A smaller clubhouse than nearby projects.', eoi: true });
  for (const x of SITE) w.eval(file(x + '.js'));
  const $ = (s, r = w.document) => r.querySelector(s), $$ = (s, r = w.document) => [...r.querySelectorAll(s)];

  // Homes cards (1 Jan 2027: the collection card in the grid; the list view keeps the row card)
  w.location.hash = '#/homes'; await tick(60);
  const cards = $$('#hres .cc');
  assert.equal(cards.length, w.BL.listings.length);
  for (const c of cards) {
    assert.ok($('.cc-img', c) && $('h3', c) && $('.cc-l', c) && $('.cc-p', c), 'image, name, location and type, price');
    assert.match($('.cc-p', c).textContent, /^(From|Expected) ₹|on request/i);
    assert.equal($$('button:not(.cc-nav), [data-lead], [data-eoi], [data-cmp], .foot', c).length, 0, 'no buttons on a card; the whole card opens the home');
    assert.ok($('a.cover', c).getAttribute('href').startsWith('#home/'));
    assert.doesNotMatch(c.textContent, /Featured|Compare|Only \d|left|selling fast|Score|Why we selected it|Explore project/i);
    assert.match($('.cc-s', c).textContent, /Sample/, 'sample data stays labelled');
  }
  const first = cards.find(c => c.textContent.includes(w.BL.listings[0].name));
  assert.doesNotMatch(first.textContent, /Walk to the metro/, 'the reason shows on the project page, not the card (Suraj, 1 Jan 2027)');
  assert.match($('.cc-d', first).textContent, /^2–4 BHK · Dec 2028$/);
  ok('Homes cards show the image, name, location and type, starting price, configurations and possession, and open the home; no buttons or reasons');

  // The list view keeps the row card, without the reason either
  $('[data-hv="list"]')?.click(); await tick();
  if ($('#hres.hlist')) { assert.ok($$('#hres .card.hrow-card').length === cards.length); assert.ok(!$('#hres .lc-why')); }
  ok('the list view shows a row card, without the reason');

  // The homepage: the collections replace the Selection
  w.location.hash = '#top'; await tick(60);
  assert.ok(!$('#selHomes'), 'no Brickloop Selection on the homepage');
  assert.ok($('#c-first_look') && $('#c-first_look .cc'), 'First Look leads the homepage collections');
  assert.doesNotMatch($('#discover').textContent, /Walk to the metro|smaller clubhouse/, 'neither note on the homepage');
  ok('the homepage shows the collections, with neither Selection note');

  // Project page
  const id = w.BL.listings[0].id;
  w.location.hash = '#home/' + id; await tick(80);
  const v = $('#prop-view');
  assert.deepEqual($$('.xp-main > section[id]', v).map(s => s.id).filter(x => x !== 'p-said'), ['p-over', 'p-why', 'p-dev', 'p-homes', 'p-loc', 'p-docs']);
  assert.match($('#p-why', v).textContent, /Why Brickloop selected it[\s\S]*Walk to the metro[\s\S]*What you should consider[\s\S]*smaller clubhouse/);
  assert.match($('#p-over', v).textContent, /indicative and not all-inclusive/);
  assert.match($('#p-over', v).textContent, /an advisor confirms it with the developer/);
  assert.match($('.xp-proof', v).textContent, /Sample listing/);
  assert.ok(!$('#p-assess', v) && !/Brickloop Score/.test(v.textContent), 'no Brickloop Score on the page');
  assert.ok(!$('a[download]', v), 'no downloads');
  // 1 Jan 2027 (BL-04): this home has an open, approved official EOI window, so the side card takes EOI requests
  assert.ok($('#p-ask form[data-intent="eoi_request"]', v), 'an EOI request form beside the page');
  assert.match($('#p-ask-h', v).textContent, /Accepting EOIs now/);
  assert.ok($('#p-ask input[name="eoiConfirm"]', v), 'the buyer confirms the EOI request afresh');
  ok('the project page has the six sections, indicative prices, no promise of a particular home, and no score or downloads');

  // Brochure by email
  const sent = [];
  w.BLDemoLead = async a => { sent.push(a); return 'BL-TEST1'; };
  $('#p-docs [data-lead="brochure"]', v).click(); await tick();
  const sheet = $('.lsheet');
  assert.equal(sheet.open, true);
  assert.match($('#lsh-h').textContent, new RegExp('Brochure for ' + w.BL.listings[0].name));
  const fm = $('form.lead', sheet);
  assert.ok(!$('.chips.reach', fm), 'no WhatsApp or call choice: it goes by email');
  fm.elements.name.value = 'Asha Rao'; fm.elements.phone.value = '9876543210'; fm.elements.consent.checked = true;
  fm.requestSubmit(); await tick();
  assert.equal(sent.length, 0);
  assert.match($(`#${fm.dataset.fid}-email-e`, fm).textContent, /by email/);
  fm.elements.email.value = 'asha@example.com';
  fm.requestSubmit(); await tick(40);
  assert.equal(sent.length, 1);
  const a = sent[0];
  assert.equal(a.intent, 'price', 'saved as the price and floor plan request the database and CRM already know');
  assert.equal(a.project, id);
  assert.equal(a.details.contact_channel, 'email');
  assert.equal(a.details.email, 'asha@example.com');
  assert.equal(a.details.open_items, 'Brochure, by email');
  assert.match(a.message, /email me the brochure/);
  // BL-13: availability not set, so an advisor obtains it; the confirmation promises no delivery
  assert.match($('.lsheet .lok').textContent, /An advisor will get the latest brochure and email it to you[\s\S]*BL-TEST1[\s\S]*email you at asha@example.com/);
  assert.doesNotMatch($('.lsheet .lok').textContent, /has been sent|is on its way|delivered/i);
  ok('the brochure is requested by email: an email is needed, the request reaches the CRM as a price request, and nothing claims it was sent');
  w.close();
}

async function consoleTests() {
  const w = page({ previewOnly: true, analytics: false });
  for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', ...SITE]) w.eval(file(x + '.js'));
  const $ = (s, r = w.document) => r.querySelector(s), $$ = (s, r = w.document) => [...r.querySelectorAll(s)];
  let role = 'admin';
  const old = '2026-06-01';
  const rows = [
    { id: 'real-old', name: 'Old Check Home', developer: 'Real Dev', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment', sales_stage: 'under_construction',
      listing_state: 'published', is_sample: false, sources: ['https://example.org'], checked_on: old, updated_at: 1, accepts_enquiries: true, featured: false,
      amenities: [], specifications: [], development: {}, strengths: [], suits: null, carpet_sqft_min: null, carpet_sqft_max: null, selection_reason: null, selection_compromise: null, price_label: '₹1 Cr', configuration: '2 BHK' },
    { id: 'draft-1', name: 'Draft Home', developer: 'Real Dev', locality: 'Whitefield', micro_market: 'East Bengaluru', home_type: 'apartment', sales_stage: 'new_launch',
      listing_state: 'draft', is_sample: false, sources: [], checked_on: null, updated_at: 1, accepts_enquiries: true, featured: false,
      amenities: [], specifications: [], development: {}, strengths: [], suits: null, carpet_sqft_min: null, carpet_sqft_max: null, selection_reason: null, selection_compromise: null },
  ];
  const writes = [];
  const inbox = [
    { id: 'e1', ref: 'BL-1', item: 'brief', kind: 'general_enquiry', payload: { intent: 'shortlist', page: '#/homes' }, status: 'received', created_at: '2026-12-30T08:00:00Z' },
    { id: 'e2', ref: 'BL-2', item: 'brief', kind: 'general_enquiry', payload: { intent: 'price', open_items: 'Brochure and floor plans, by email' }, project_name: 'Old Check Home', status: 'received', created_at: '2026-12-30T08:00:00Z' },
    { id: 'e3', ref: 'BL-3', item: 'brief', kind: 'general_enquiry', payload: { intent: 'second_opinion', source: 'yes-test', page: '#/yes-test/real-old' }, status: 'received', created_at: '2026-12-30T08:00:00Z' },
    { id: 'e4', ref: 'BL-4', item: 'brief', kind: 'general_enquiry', payload: { intent: 'callback' }, status: 'received', created_at: '2026-12-30T08:00:00Z' },
    { id: 'e5', ref: 'BL-5', item: 'brief', kind: 'general_enquiry', payload: { intent: 'site_visit' }, project_name: 'Old Check Home', status: 'closed', created_at: '2026-12-30T08:00:00Z' },
  ];
  const sb = {
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: 'me' } } } }), signOut: async () => ({}) },
    storage: { from: () => ({ remove: async () => ({}) }) },
    from(name) {
      const f = {};
      const q = {
        select() { return q; }, order() { return q; }, limit() { return q; }, gte() { return q; }, not() { return q; }, is() { return q; }, or() { return q; },
        eq(k, v) { f[k] = v; return q; }, in(k, v) { f[k + ':in'] = v; return q; },
        insert(row) { writes.push([name, 'insert', row]); return { select: () => ({ single: async () => ({ data: { id: row.id, updated_at: 1 } }) }), then: (a, b) => Promise.resolve({}).then(a, b) }; },
        upsert(row) { writes.push([name, 'upsert', row]); return Promise.resolve({}); },
        delete() { writes.push([name, 'delete']); return q; },
        update(row) { f.row = row; return q; },
        maybeSingle() { const r = rows.find(x => x.id === f.id && x.updated_at === f.updated_at); if (r) { Object.assign(r, f.row, { updated_at: r.updated_at + 1 }); writes.push([name, 'update', f.row]); } return Promise.resolve({ data: r }); },
        then(res, rej) {
          let out = { data: [] };
          if (name === 'user_roles') out = { data: [{ role }] };
          if (name === 'projects') out = { data: structuredClone(rows) };
          if (name === 'builders') out = { data: null, error: { message: 'no builders table in this stand-in' } };
          if (name === 'project_notes') out = { data: [{ project_id: 'draft-1', notes: 'Price revision due in March.' }] };
          if (name === 'advisor_inbox') out = { data: inbox, count: inbox.filter(x => x.status === 'received').length };
          if (name === 'outbox') out = { data: [], count: 2 };
          return Promise.resolve(out).then(res, rej);
        },
      };
      return q;
    },
    async rpc(nm) {
      if (nm === 'my_access') return { data: { active: true, roles: [role] } };
      if (nm === 'admin_users') return { data: [] };
      return { data: null };
    },
  };
  w.BLHooks = w.BLHooks || {};
  w.supabase = { createClient: () => sb };
  let confirmAnswer = true;
  w.confirm = () => confirmAnswer;
  w.eval(file('account.js'));
  const go = async h => { w.location.hash = h; await tick(80); };

  // Sidebar: five modules
  await go('#/console/today');
  const groups = $$('.cs-nav .cs-g').map(g => g.textContent);
  assert.deepEqual(groups, ['Listings', 'Enquiries', 'Content', 'Settings']);
  assert.deepEqual($$('.cs-nav .cs-i .cs-t').map(x => x.textContent), ['Overview', 'Projects', 'Collections', 'Developers', 'Corridors', 'Media', 'All enquiries', 'Customer requirements',
    'Second opinions', 'Brochure requests', 'Testimonials', 'Users and roles', 'CRM integration', 'Audit log']);
  assert.doesNotMatch($('.cs-nav').textContent, /Assessments|Life Profile visits/);
  ok('the sidebar has Overview and four modules with their parts; Assessments and Life Profile visits are hidden');

  // Overview: actionable figures only
  const kpi = t => $$('#cbody .ckpi').find(a => a.querySelector('span').textContent === t);
  assert.equal(kpi('Published listings').querySelector('b').textContent, '1');
  assert.equal(kpi('Draft listings').querySelector('b').textContent, '1');
  assert.equal(kpi('Need verification').querySelector('b').textContent, '2', 'a real listing last checked in June, and a real draft with no source, need verifying');
  assert.equal(kpi('New enquiries').querySelector('b').textContent, '4');
  assert.equal(kpi('Failed CRM deliveries').querySelector('b').textContent, '2');
  ok('the Overview counts listings by status and those needing verification, new enquiries and failed CRM deliveries');

  // Old addresses
  await go('#/console/assess');
  assert.equal(w.location.hash, '#/console/listings');
  assert.equal($('.cs-nav [aria-current]').dataset.k, 'listings');
  await go('#/console/discovery');
  assert.equal(w.location.hash, '#/console/requirements');
  assert.equal($('#fe-type').value, 'requirements');
  ok('the old Assessments and Life Profile addresses open Projects and Customer requirements');

  // Enquiries by type
  const shown = () => $$('#cbody tbody tr').filter(tr => !tr.hidden).map(tr => tr.querySelector('[data-open]').textContent);
  assert.deepEqual(shown(), ['BL-1']);
  await go('#/console/brochures');
  assert.deepEqual(shown(), ['BL-2']);
  assert.match($('#cbody tbody').textContent, /Brochure by email/);
  const pick = async v => { $('#fe-type').value = v; $('#fe-type').dispatchEvent(new w.Event('change')); await tick(); };
  await pick('tools'); assert.deepEqual(shown(), ['BL-3']);
  await pick('project'); assert.deepEqual(shown(), ['BL-2', 'BL-5']);
  await pick('general'); assert.deepEqual(shown(), ['BL-4']);
  await pick('opinion'); assert.deepEqual(shown(), ['BL-3']);
  ok('Enquiries filters by general, project, requirements, second opinion, brochure and YES Test or True Cost');

  // Listings table
  await go('#/console/listings');
  assert.deepEqual($$('#cbody thead th').map(t => t.textContent), ['Project', 'Developer', 'Location', 'Status', 'Last verified', 'Last updated', 'Actions']);
  const tr = $$('#cbody tbody tr').find(r => /Old Check Home/.test(r.textContent));
  assert.match(tr.textContent, /Needs verification/);
  ok('the listings table shows project, developer, location, status, last verified (with a flag) and last updated');

  // Publishing an unverified real listing is refused before the database
  let calls = 0; const rpc0 = sb.rpc; sb.rpc = async (nm, a) => { if (nm === 'transition_listing') calls++; return rpc0(nm, a); };
  rows[1].listing_state = 'in_review'; await go('#/console/today'); await go('#/console/listings');
  $$('#cbody [data-st="published"]').find(b => b.dataset.id === 'draft-1').click(); await tick(40);
  assert.equal(calls, 0);
  assert.match($('#clmsg').textContent, /not ready to publish[\s\S]*Source references/);
  rows[1].listing_state = 'draft';
  ok('an incomplete or unverified real listing cannot be published');

  // The five-tab editor
  await go('#/console/today'); await go('#/console/listings');
  $('[data-edit="draft-1"]').click(); await tick(40);
  const tabs = $$('.ltabs [role=tab]');
  assert.deepEqual(tabs.map(t => t.textContent.trim()), ['1. Essentials', '2. Development', '3. Advisory', '4. Media and documents', '5. Review and publish']);
  assert.equal($('[role=tab][aria-selected=true]').dataset.tab, 'ess');
  assert.ok(!$('#lp-ess').hidden && $('#lp-dev').hidden);
  assert.match($('label:has(#lf-name)').textContent, /\*/); assert.match($('label:has(#lf-price_label)').textContent, /†/); assert.match($('label:has(#lf-rera_number)').textContent, /Optional/);
  ok('the editor opens on Essentials with five tabs, and marks fields needed to save, needed to publish and optional');

  // Switching keeps what was typed; keyboard moves between tabs
  $('#lf-price_label').value = '₹1.2 Cr to ₹1.8 Cr';
  tabs[0].dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await tick();
  assert.equal($('[role=tab][aria-selected=true]').dataset.tab, 'dev');
  $('#ld-extent').value = '6 acres'; $('#ld-connectivity').value = 'Whitefield metro, 1 km\nITPL road, 2 km';
  $('#lf-carpet_sqft_min').value = '1200'; $('#lf-carpet_sqft_max').value = '1100';
  tabs[2].click(); await tick();
  assert.equal($('#lf-notes').value, 'Price revision due in March.');
  assert.ok($('#lf-selection_reason'), 'a Super Admin writes the selection notes on Advisory');
  $('#lf-strengths').value = 'Low density\nClose to metro'; $('#lf-notes').value = 'Ask about the March revision.';
  tabs[0].click(); await tick();
  assert.equal($('#lf-price_label').value, '₹1.2 Cr to ₹1.8 Cr');
  ok('values typed on one tab stay when moving to another, by click or arrow keys');

  // Errors are shown against their tabs
  $('#lf-name').value = '';
  $('.lfx [type=submit][data-send]').click(); await tick(40);
  const bad = $$('.ltabs [role=tab]').filter(t => !t.querySelector('.lt-err').hidden).map(t => t.dataset.tab);
  assert.deepEqual(bad.sort(), ['dev', 'ess', 'media', 'rev'].sort());
  assert.match($('.lfx > .done').textContent, /before sending for approval:Essentials Fill in Project name[\s\S]*Development The smallest carpet area is larger[\s\S]*Media and documents Fill in Source references\.Review and publish Fill in Last verified on\./);
  assert.equal(writes.filter(x => x[0] === 'projects').length, 0, 'nothing saved');
  ok('problems are listed against Essentials, Development, Media and documents and Review and publish, and nothing is saved');

  // Unsaved changes: Close asks first
  $('#lf-locality').dispatchEvent(new w.Event('input', { bubbles: true }));
  confirmAnswer = false;
  $('.lfx [data-close]').click(); await tick();
  assert.ok($('.lfx'), 'the editor stays open');
  $('.cs-nav a[href="#/console/today"]').click(); await tick(40);
  assert.equal(w.location.hash, '#/console/listings', 'a sidebar link asks too, and stays on the listing');
  confirmAnswer = true;
  ok('closing the editor or leaving by the sidebar with unsaved changes asks first');

  // A draft saves with gaps; the editor stays on the tab
  $('#lf-name').value = 'Draft Home'; $('#lf-carpet_sqft_max').value = '1500';
  tabs[1].click(); await tick();
  $('.lfx [type=submit]:not([data-send])').click(); await tick(80);
  const up = writes.filter(x => x[0] === 'projects').at(-1)[2];
  assert.equal(up.price_label, '₹1.2 Cr to ₹1.8 Cr');
  assert.deepEqual(JSON.parse(JSON.stringify(up.development)), { extent: '6 acres', connectivity: ['Whitefield metro, 1 km', 'ITPL road, 2 km'] });
  assert.deepEqual([...up.strengths], ['Low density', 'Close to metro']);
  assert.equal(up.carpet_sqft_min, 1200); assert.equal(up.carpet_sqft_max, 1500);
  assert.ok(!('notes' in up), 'internal notes never go to the public listing');
  const note = writes.filter(x => x[0] === 'project_notes').at(-1);
  assert.deepEqual(JSON.parse(JSON.stringify(note.slice(1))), ['upsert', { project_id: 'draft-1', notes: 'Ask about the March revision.' }]);
  assert.match($('#clmsg').textContent, /Changes saved/);
  assert.equal($('[role=tab][aria-selected=true]').dataset.tab, 'dev', 'the editor reopens on the same tab');
  ok('an incomplete draft saves, with the development facts, strengths and sizes on the listing and the internal notes apart');

  // Review and publish: completeness
  $$('.ltabs [role=tab]')[4].click(); await tick();
  assert.match($('#lf-check').textContent, /Before this listing can be sent for approval[\s\S]*Source references[\s\S]*Last verified on/);
  $$('.ltabs [role=tab]')[3].click(); await tick();
  assert.match($('#lf-mediabox').textContent, /Photos, floor plans and brochure/);
  assert.ok(!$('#lf-mediabox [data-close]'), 'no Close inside the tab');
  $('#lf-sources').value = 'https://example.org/draft'; $('#lf-configuration').value = '2 and 3 BHK';
  $$('.ltabs [role=tab]')[4].click(); await tick();
  $('#lf-checked_on').value = new Date().toISOString().slice(0, 10); $('#lf-checked_on').dispatchEvent(new w.Event('input', { bubbles: true }));
  await tick();
  assert.match($('#lf-check').textContent, /Everything needed is filled in/);
  ok('Review and publish lists what is missing, by tab, until the listing is complete and verified; media opens in its tab');
  w.close();
}

(async () => {
  await publicTests();
  await consoleTests();
  console.log(`Listing simplification tests passed (${n})`);
})().catch(e => { console.error(e); process.exitCode = 1; });
