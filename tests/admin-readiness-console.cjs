// BL-028: admin console readiness, with a stand-in database (jsdom). Nothing here touches Supabase.
// Covers: dashboard counts and filtered links, unpublish and return with a reason, who sent and approved a listing,
// preview of an unpublished listing, rejecting a change with a reason, enquiries with only a mobile or only an email,
// guest and signed-in labels, CRM status on an enquiry, assignment to Content Manager, testimonial return reason,
// audit wording, and Sales = Content Manager in the console.
// Usage: NODE_PATH=<folder with jsdom> node tests/admin-readiness-console.cjs
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0;
const ok = msg => { n++; console.log('  ok ' + msg); };

const ME = { admin: 'u-admin', listings_editor: 'u-cm', advisor: 'u-sales' };
const db = {
  projects: [
    { id: 'qa-draft', name: 'QA Draft Home', listing_state: 'draft', is_sample: true, review_note: 'Add the K-RERA number', reviewed_by: 'u-admin', reviewed_at: '2026-12-21T09:00:00Z', updated_at: 1, featured: false, locality: 'Hebbal', micro_market: 'North', home_type: 'apartment', configuration: '3 BHK', price_label: 'From ₹1 Cr', sales_stage: 'under_construction', accepts_enquiries: true, sources: [] },
    { id: 'qa-review', name: 'QA Review Home', listing_state: 'in_review', is_sample: true, submitted_by: 'u-cm', submitted_at: '2026-12-21T09:30:00Z', updated_at: 1, featured: false, locality: 'Hebbal', micro_market: 'North', home_type: 'apartment', sales_stage: 'under_construction', sources: [] },
    { id: 'qa-live', name: 'QA Live Home', listing_state: 'published', is_sample: true, reviewed_by: 'u-admin', reviewed_at: '2026-12-21T10:00:00Z', submitted_by: 'u-cm', updated_at: 1, featured: true, featured_order: 1, locality: 'Hebbal', micro_market: 'North', home_type: 'villa', sales_stage: 'ready_to_move', sources: [] },
    { id: 'qa-gone', name: 'QA Delisted Home', listing_state: 'delisted', is_sample: true, delist_reason: 'Sold out', updated_at: 1, featured: false, locality: 'Hebbal', micro_market: 'North', home_type: 'plot', sources: [] },
  ],
  project_changes: [
    { id: 'c1', project_id: 'qa-live', proposed: { price_label: 'From ₹2 Cr' }, reason: 'New price sheet', state: 'submitted', submitted_at: '2026-12-21T10:05:00Z' },
    { id: 'c0', project_id: 'qa-live', proposed: { possession: 'Ready' }, state: 'rejected', review_note: 'No source given', reviewed_at: new Date().toISOString() },
  ],
  listing_media: [{ id: 'm1', project_id: 'qa-review', review_state: 'pending', kind: 'photo', position: 1 }],
  client_stories: [
    { id: 's1', byline: 'QA Client', quote: 'QA words', state: 'review', permission: true, position: 1, featured: false, service: 'home', given_on: '2026-12-01', updated_at: 'a' },
  ],
  assessment_versions: [{ id: 'a1', state: 'submitted' }],
  second_opinions: [],
  advisor_inbox: [
    { id: 'e1', ref: 'BL-PHONE1', item: 'brief', kind: 'general_enquiry', status: 'received', full_name: 'Guest With Mobile', phone: '+919900000001', email: null, user_id: null, assigned_advisor: null, payload: {}, source: 'website', created_at: '2026-12-21T08:00:00Z' },
    { id: 'e2', ref: 'BL-MAIL01', item: 'brief', kind: 'general_enquiry', status: 'needs_info', full_name: 'Member With Email', phone: null, email: 'member@example.invalid', user_id: 'u-member', assigned_advisor: 'u-cm', payload: {}, source: 'website', created_at: '2026-12-21T08:10:00Z' },
  ],
  outbox: [
    { id: 7, source_id: 'e1', state: 'failed', crm_lead_id: null, attempts: 6, last_error: 'CRM said 400', last_attempt_at: '2026-12-21T08:05:00Z', payload: { lead_name: 'Guest With Mobile' }, enquiry_ref: 'BL-PHONE1' },
    { id: 8, source_id: 'e2', state: 'delivered', crm_lead_id: 'CRM-42', attempts: 1, payload: { lead_name: 'Member With Email' }, enquiry_ref: 'BL-MAIL01' },
  ],
  pending_roles: [{ email: 'new@example.invalid', role: 'advisor', added_at: new Date().toISOString() }],
  user_roles: [{ user_id: 'u-admin', role: 'admin' }, { user_id: 'u-cm', role: 'listings_editor' }, { user_id: 'u-sales', role: 'advisor' }],
  user_deactivations: [], profiles: [{ id: 'u-cm', full_name: 'Content Manager' }, { id: 'u-sales', full_name: 'Sales Person' }, { id: 'u-admin', full_name: 'Super Admin' }],
  audit_log: [
    { id: 3, at: '2026-12-21T10:00:00Z', actor: 'u-admin', action: 'update', table_name: 'projects', row_id: 'qa-live', before: { name: 'QA Live Home', listing_state: 'published' }, after: { name: 'QA Live Home', listing_state: 'draft', review_note: 'Price sheet out of date' } },
    { id: 2, at: '2026-12-21T09:59:00Z', actor: 'u-admin', action: 'crm_retry', table_name: 'outbox', row_id: '7', before: { state: 'failed' }, after: { state: 'pending' } },
    { id: 1, at: '2026-12-21T09:58:00Z', actor: 'u-admin', action: 'update', table_name: 'settings', row_id: 'crm_delivery', before: null, after: 'held' },
  ],
  enquiry_events: [{ id: 1, brief_id: 'e2', kind: 'assignment', detail: 'u-cm', at: '2026-12-21T08:20:00Z' }],
  settings: [{ key: 'crm_delivery', value: 'held' }],
};
const calls = [];

function sbFor(state) {
  const match = (row, f) => f.every(([op, k, v]) => {
    const x = row[k];
    if (op === 'eq') return x === v;
    if (op === 'in') return v.includes(x);
    if (op === 'is') return v === null ? x == null : x === v;
    if (op === 'notis') return v === null ? x != null : x !== v;
    if (op === 'notin') return !String(v).replace(/[()]/g, '').split(',').includes(x);
    if (op === 'gte') return String(x) >= String(v);
    return true;
  });
  return {
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: ME[state.role] || 'u-member' } } } }), signOut: async () => ({}) },
    from(name) {
      const f = []; let head = false, upd = null;
      const q = {
        select(_c, o) { head = !!(o && o.head); return q; },
        eq(k, v) { f.push(['eq', k, v]); return q; }, in(k, v) { f.push(['in', k, v]); return q; },
        is(k, v) { f.push(['is', k, v]); return q; }, gte(k, v) { f.push(['gte', k, v]); return q; },
        not(k, op, v) { f.push([op === 'in' ? 'notin' : 'notis', k, v]); return q; },
        order() { return q; }, limit() { return q; }, or() { return q; },
        update(v) { upd = v; return q; },
        maybeSingle() {
          const r = (db[name] || []).find(x => match(x, f));
          if (upd && r) { calls.push([name, 'update', upd]); Object.assign(r, upd); }
          return Promise.resolve({ data: r ? { id: r.id, value: r.value } : null });
        },
        then(res, rej) {
          const rows = name === 'user_roles' && !f.some(x => x[0] === 'in') ? [{ role: state.role }] : (db[name] || []).filter(r => match(r, f));
          return Promise.resolve(head ? { count: rows.length, data: null } : { data: structuredClone(rows) }).then(res, rej);
        },
      };
      return q;
    },
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'my_access') return { data: { active: true, roles: [state.role, 'member'] } };
      if (name === 'admin_users') return { data: [{ id: 'u-admin', full_name: 'Super Admin', roles: ['admin'] }, { id: 'u-cm', full_name: 'Content Manager', roles: ['listings_editor'] }] };
      if (name === 'testimonial_staff_details') return { data: [{ id: 's1', edited_by: 'u-cm', consent_note: 'By phone' }] };
      if (name === 'transition_listing') { const r = db.projects.find(x => x.id === args.project); r.listing_state = args.new_state; r.review_note = args.reason; r.updated_at++; return {}; }
      return { data: null };
    },
  };
}

(async () => {
  const state = { role: 'admin' };
  const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
  w.matchMedia = () => ({ matches: true, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.BL_CONFIG = { previewOnly: true, analytics: false };
  w.eval(file('data.js'));
  w.BLHooks = {};
  w.eval(file('boot.js').replace(/listings\(\)\.then[\s\S]*$/, '})();'));  // only the shared mapping, no network
  for (const x of ['plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
  const sb = sbFor(state);
  w.supabase = { createClient: () => sb };
  const answers = [];
  w.confirm = () => true;
  w.prompt = () => answers.shift() ?? null;
  const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
  const go = async (role, hash) => {
    state.role = role;
    w.location.hash = '#/homes'; await tick();
    w.eval(file('account.js')); await tick(60);
    w.location.hash = hash; await tick(120);
  };
  const shown = () => $$('#cbody tbody tr').filter(tr => !tr.hidden);

  // Dashboard
  await go('admin', '#/console/today');
  // 30 Dec 2026 Overview (listing simplification): only actionable figures. Headline numbers (.ckpi), pending actions (.crw)
  // with something waiting, and recent business activity.
  const tile = t => $$('#cbody .ckpi, #cbody .crw').find(a => [...a.children].some(c => c.textContent === t));
  const num = t => tile(t).querySelector('b').textContent;
  assert.equal(num('Published listings'), '1'); assert.equal(num('Draft listings'), '1'); assert.equal(num('Awaiting approval'), '1');
  assert.equal(num('Need verification'), '0', 'samples need no verification');
  assert.equal(num('New enquiries'), '1'); assert.equal(num('Failed CRM deliveries'), '1');
  assert.equal(num('Listings to approve'), '1'); assert.equal(num('Listing changes to approve'), '1');
  assert.equal(num('Photos and files to approve'), '1'); assert.equal(num('Testimonials to approve'), '1');
  assert.ok(!tile('Second opinions to approve'), 'a line with nothing waiting is left out');
  assert.ok(!tile('Assessments') && !tile('Assessments to approve'), 'assessments wait for Phase 2');
  assert.ok(!tile('Delisted') && !tile('Featured') && !tile('Invitations not yet accepted') && !$('#cbody .cstrip'), 'no counters that need no action');
  assert.equal(tile('Listings to approve').getAttribute('href'), '#/console/listings?state=in_review');
  assert.equal(tile('Photos and files to approve').getAttribute('href'), '#/console/media');
  assert.equal(tile('Need verification').getAttribute('href'), '#/console/listings?check=need');
  assert.doesNotMatch($('#cbody').textContent, /CRM sending held|\{"/, 'no heartbeat lines or raw JSON');
  ok('Super Admin overview: listing status and verification, new enquiries, failed CRM deliveries and pending approvals, each linked');

  // Filtered links
  w.location.hash = '#/console/listings?state=in_review'; await tick(120);
  assert.deepEqual(shown().map(tr => tr.querySelector('b').textContent), ['QA Review Home']);
  w.location.hash = '#/console/listings?state=published'; await tick(120);
  assert.deepEqual(shown().map(tr => tr.querySelector('b').textContent), ['QA Live Home']);
  w.location.hash = '#/console/enquiries?adv=none'; await tick(120);
  assert.deepEqual(shown().map(tr => tr.querySelector('[data-open]').textContent), ['BL-PHONE1']);
  w.location.hash = '#/console/crm?state=attention'; await tick(120);
  assert.equal(shown().length, 1);
  ok('dashboard links open Listings, Enquiries and the CRM queue already filtered');

  // Listings: trail, return, unpublish, change rejection, preview
  await go('admin', '#/console/listings');
  const rowOf = name => shown().find(tr => tr.querySelector('b').textContent === name);
  assert.match(rowOf('QA Review Home').textContent, /Sent for approval by Content Manager/);
  assert.match(rowOf('QA Draft Home').textContent, /Returned by you, .*Add the K-RERA number/);
  assert.match(rowOf('QA Live Home').textContent, /Approved by you, .*sent by Content Manager/);
  assert.match($('#cbody').textContent, /Changes not approved in the last 30 days[\s\S]*No source given/);
  ok('each listing shows who sent it, who approved or returned it, when and why; rejected changes show their reason');

  answers.push('');
  rowOf('QA Review Home').querySelector('[data-ask=return]').click(); await tick(60);
  assert.equal(db.projects[1].listing_state, 'in_review');
  assert.match($('#clmsg').textContent, /Say what needs correcting/);
  answers.push('Floor plan missing');
  rowOf('QA Review Home').querySelector('[data-ask=return]').click(); await tick(100);
  assert.equal(JSON.stringify(calls.filter(c => c[0] === 'transition_listing').pop()[1]), JSON.stringify({ project: 'qa-review', new_state: 'draft', expected_at: 1, reason: 'Floor plan missing' }));
  assert.match($('#clmsg').textContent, /Returned for corrections/);
  ok('Return for corrections asks what needs correcting and refuses an empty answer');

  answers.push(null);
  rowOf('QA Live Home').querySelector('[data-ask=unpublish]').click(); await tick(60);
  assert.equal(db.projects[2].listing_state, 'published');
  answers.push('Price sheet out of date');
  rowOf('QA Live Home').querySelector('[data-ask=unpublish]').click(); await tick(100);
  assert.equal(db.projects[2].listing_state, 'draft'); assert.equal(db.projects[2].review_note, 'Price sheet out of date');
  assert.match($('#clmsg').textContent, /Unpublished/);
  ok('Unpublish needs a reason, can be cancelled, and is separate from Delist');

  db.projects[2].listing_state = 'published';
  await go('admin', '#/console/listings');
  answers.push('');
  $('[data-rv="0"]').click(); await tick(60);
  assert.ok(!calls.some(c => c[0] === 'review_project_change'), 'no call without a reason');
  answers.push('Needs the developer price sheet');
  $('[data-rv="0"]').click(); await tick(60);
  assert.equal(JSON.stringify(calls.filter(c => c[0] === 'review_project_change').pop()[1]), JSON.stringify({ change: 'c1', approve: false, note: 'Needs the developer price sheet' }));
  ok('rejecting a listing change asks for the reason');

  await go('admin', '#/console/listings');
  rowOf('QA Draft Home').querySelector('[data-preview]').click(); await tick(150);
  assert.equal(w.location.hash, '#home/qa-draft');
  assert.ok(!$('#prop-view').hidden, 'property page shown');
  assert.match($('#prop-view .pvbar').textContent, /Visitors cannot see this listing/);
  assert.match($('#prop-view').textContent, /QA Draft Home/);
  assert.ok($$('#prop-view [data-lead]').every(b => b.disabled), 'forms send nothing in preview');
  assert.ok(!w.BLUI.L.some(l => l.id === 'qa-draft'), 'the draft never joins the homes list');
  w.location.hash = '#/homes'; await tick(80);
  w.location.hash = '#home/qa-draft'; await tick(80);
  assert.ok($('#prop-view').hidden || !$('#prop-view .pvbar'), 'the preview is gone once you leave it');
  ok('Preview shows an unpublished listing on the real property page, only in that tab, with forms switched off');

  // Enquiries
  await go('admin', '#/console/enquiries');
  const body = $('#cbody tbody').textContent;
  assert.match(body, /Guest With Mobile\+919900000001Guest/);
  assert.match(body, /Member With Emailmember@example\.invalidSigned in/);
  $('#fe-acct').value = 'guest'; $('#fe-acct').dispatchEvent(new w.Event('change')); await tick();
  assert.deepEqual(shown().map(tr => tr.querySelector('[data-open]').textContent), ['BL-PHONE1']);
  $('[data-open="e1"]').click(); await tick(80);
  const d = $('#cdetail').textContent;
  assert.match(d, /CRMFailed · last tried/); assert.match(d, /CRM said 400/);
  assert.ok($$('#cadv option').some(o => o.textContent === 'Content Manager'), 'Content Manager can be assigned');
  $('[data-open="e2"]').click(); await tick(80);
  assert.match($('#cdetail').textContent, /Synced · CRM lead id CRM-42/);
  assert.match($('#cdetail').textContent, /Assigned to Content Manager/);
  ok('mobile-only and email-only enquiries show their contact, guest or signed in, CRM status and assignment to Content Manager');

  // Sales = Content Manager in the console
  await go('advisor', '#/console/today');
  const salesTabs = $$('.cs-nav a .cs-t').map(a => a.textContent).join('|');
  await go('listings_editor', '#/console/today');
  assert.equal($$('.cs-nav a .cs-t').map(a => a.textContent).join('|'), salesTabs);
  assert.match(salesTabs, /Testimonials/); assert.ok(!/People|Audit|CRM/.test(salesTabs));
  assert.ok($$('#cbody .crw span').some(s => s.textContent === 'Listings sent back with a note'));
  assert.ok(!$$('#cbody :is(.crw, .ckpi) span').some(s => /approve|CRM/.test(s.textContent)), 'no approvals or CRM for Sales');
  ok('Sales and Content Manager see the same tabs and their own dashboard (returned work), with no approvals or CRM');

  // Testimonial returned with a reason
  await go('admin', '#/console/clients');
  const ret = $$('button[data-action="return"]')[0];
  assert.ok(ret, 'Return for corrections on a testimonial someone else wrote');
  answers.push('Check the client name spelling');
  ret.click(); await tick(100);
  const up = calls.filter(c => c[0] === 'client_stories' && c[1] === 'update').pop();
  assert.equal(JSON.stringify(up[2]), JSON.stringify({ state: 'draft', review_note: 'Check the client name spelling' }));
  ok('a testimonial is returned for corrections with a reason');

  // Audit wording
  await go('admin', '#/console/audit');
  const a = $('#cbody tbody').textContent;
  assert.match(a, /QA Live Home: unpublished \(Price sheet out of date\)/);
  assert.match(a, /CRM queue/); assert.match(a, /Enquiry sent to the CRM again \(was Failed\)/);
  assert.match(a, /CRM sending held/);
  ok('the audit log names unpublishing with its reason, CRM retries and the CRM sending switch');

  console.log(`Admin readiness console tests passed (${n})`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
