// 29 Dec 2026: the Super Admin's Delete for good in the Team console, with a stand-in database (jsdom). Nothing here
// touches Supabase. The real rules are tested in tests/admin-delete-db.sh; this checks who sees the button, what the
// confirmation says, that nothing happens without it, and that stored files are removed through Storage afterwards.
// Usage: NODE_PATH=<folder with jsdom> node tests/admin-delete-console.cjs
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0;
const ok = msg => { n++; console.log('  ok ' + msg); };

const ME = { admin: 'u-admin', listings_editor: 'u-cm', advisor: 'u-sales' };
const db = {
  projects: [
    { id: 'qa-gone', name: 'QA Gone Home', listing_state: 'published', is_sample: true, updated_at: 1, featured: true, locality: 'Hebbal', micro_market: 'North', home_type: 'apartment', sales_stage: 'ready_to_move', sources: [] },
    { id: 'qa-busy', name: 'QA Busy Home', listing_state: 'draft', is_sample: true, updated_at: 1, featured: false, locality: 'Hebbal', micro_market: 'North', home_type: 'apartment', sales_stage: 'ready_to_move', sources: [] },
  ],
  project_changes: [], listing_media: [], builders: [{ id: 'b1', name: 'Spare Builder', name_key: 'spare builder' }],
  client_stories: [{ id: 's1', byline: 'QA Client', quote: 'QA words', state: 'draft', permission: false, position: 1, featured: false, service: 'home', given_on: '2026-12-01', updated_at: 'a' }],
  assessment_checks: [{ n: 1 }], assessments: [{ id: 'as1', project_id: 'qa-busy', phase: 'Phase 1', is_qa: true }],
  assessment_versions: [{ id: 'v1', assessment_id: 'as1', version_no: 1, state: 'draft' }],
  market_areas: [{ id: 'qa-north', name: 'QA North', is_qa: true }], project_markets: [], market_snapshots: [],
  second_opinions: [{ id: 'o1', brief_id: 'e1', state: 'draft' }],
  advisor_inbox: [
    { id: 'e1', ref: 'BL-TEST0001', item: 'brief', kind: 'second_opinion', status: 'received', full_name: 'Test Lead', phone: '+919900000001', user_id: null, assigned_advisor: null, payload: {}, source: 'website', created_at: '2026-12-21T08:00:00Z' },
  ],
  outbox: [{ id: 7, source_id: 'e1', state: 'delivered', crm_lead_id: 'CRM-42', attempts: 1, payload: { lead_name: 'Test Lead' }, enquiry_ref: 'BL-TEST0001' }],
  pending_roles: [], user_roles: [], user_deactivations: [], profiles: [], audit_log: [], enquiry_events: [],
  settings: [{ key: 'crm_delivery', value: 'on' }],
  file_deletions: [],
};
const PEOPLE = [
  { id: 'u-admin', full_name: 'Super Admin', email: 'boss@brickloop.test', roles: ['admin'], deactivated_at: null },
  { id: 'u-admin2', full_name: 'Second Admin', email: 'boss2@brickloop.test', roles: ['admin'], deactivated_at: null },
  { id: 'u-buyer', full_name: 'Test Buyer', email: 'buyer@example.test', roles: ['member'], deactivated_at: null },
];
const PLANS = {
  'listing:qa-gone': { kind: 'listing', target: 'qa-gone', label: 'QA Gone Home', counts: { photos: 2, brochures: 1, assessments: 0, changes: 0, saved: 1, testimonials: 1 },
    files: [{ bucket: 'listing-images', path: 'qa-gone/p1.webp' }, { bucket: 'listing-images', path: 'qa-gone/p1-s.webp' }, { bucket: 'listing-brochures', path: 'qa-gone/b.pdf' }],
    crm: null, blockers: [], flags: { published: true, featured: true } },
  'listing:qa-busy': { kind: 'listing', target: 'qa-busy', label: 'QA Busy Home', counts: {}, files: [], crm: null, blockers: [{ what: 'enquiries', n: 1, refs: 'BL-TEST0002' }], flags: {} },
  'enquiry:e1': { kind: 'enquiry', target: 'e1', label: 'BL-TEST0001', counts: { timeline: 2, opinions: 1 }, files: [], crm: { delivered: 1, waiting: 0, uncertain: 0, entries: 1 }, blockers: [], flags: {} },
  'person:u-buyer': { kind: 'person', target: 'u-buyer', label: 'Test Buyer', counts: { enquiries: 1, eois: 0, saved: 2, roles: 0, assigned: 0 }, files: [], crm: { delivered: 0, waiting: 1, uncertain: 0, entries: 1 }, blockers: [], flags: {} },
  'testimonial:s1': { kind: 'testimonial', target: 's1', label: 'QA Client', counts: {}, files: [{ bucket: 'listing-images', path: 'testimonials/t.webp' }], crm: null, blockers: [], flags: {} },
};
const calls = [], removed = [];
let storageFails = false, fid = 1;

function sbFor(state) {
  const match = (row, f) => f.every(([op, k, v]) => op === 'eq' ? row[k] === v : op === 'in' ? v.includes(row[k]) : true);
  return {
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: ME[state.role] || 'u-member', email: 'x@brickloop.test' } } } }), signOut: async () => ({}) },
    storage: { from: bucket => ({ remove: async paths => { if (storageFails) return { error: { message: 'storage down' } }; removed.push(...paths.map(p => bucket + ':' + p)); return { data: paths.map(name => ({ name })), error: null }; } }) },
    from(name) {
      const f = []; let head = false, del = false;
      const q = {
        select(_c, o) { head = !!(o && o.head); return q; },
        eq(k, v) { f.push(['eq', k, v]); return q; }, in(k, v) { f.push(['in', k, v]); return q; },
        is() { return q; }, gte() { return q; }, not() { return q; }, order() { return q; }, limit() { return q; }, or() { return q; },
        delete() { del = true; return q; }, update() { return q; },
        maybeSingle() { const r = (db[name] || []).find(x => match(x, f)); return Promise.resolve({ data: r ? { ...r } : null }); },
        then(res, rej) {
          if (del) { calls.push([name, 'delete', f]); db[name] = (db[name] || []).filter(r => !match(r, f)); return Promise.resolve({ data: [], error: null }).then(res, rej); }
          const rows = name === 'user_roles' && !f.some(x => x[0] === 'in') ? [{ role: state.role }] : (db[name] || []).filter(r => match(r, f));
          return Promise.resolve(head ? { count: rows.length, data: null } : { data: structuredClone(rows) }).then(res, rej);
        },
      };
      return q;
    },
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'my_access') return { data: { active: true, roles: [state.role, 'member'] } };
      if (name === 'admin_users') return { data: structuredClone(PEOPLE) };
      if (name === 'testimonial_staff_details') return { data: [] };
      if (name === 'admin_delete_preview') {
        if (state.role !== 'admin') return { error: { message: 'only a Super Admin can delete' } };
        const p = PLANS[args.kind + ':' + args.target];
        return p ? { data: structuredClone(p) } : { data: { kind: args.kind, target: args.target, label: args.target, counts: {}, files: [], crm: null, blockers: [], flags: {} } };
      }
      if (name === 'admin_delete') {
        if (state.role !== 'admin') return { error: { message: 'only a Super Admin can delete' } };
        const p = PLANS[args.kind + ':' + args.target] || { label: args.target, files: [] };
        const files = p.files.map(x => { const row = { id: fid++, ...x }; db.file_deletions.push(row); return row; });
        if (args.kind === 'listing') db.projects = db.projects.filter(x => x.id !== args.target);
        if (args.kind === 'enquiry') db.advisor_inbox = db.advisor_inbox.filter(x => x.id !== args.target);
        return { data: { label: p.label, files, crm: p.crm } };
      }
      return { data: null };
    },
  };
}

(async () => {
  const state = { role: 'admin' };
  const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
  w.BL_CONFIG = { previewOnly: true, analytics: false };
  w.eval(file('data.js'));
  w.BLHooks = {};
  w.eval(file('boot.js').replace(/listings\(\)\.then[\s\S]*$/, '})();'));
  for (const x of ['plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
  const sb = sbFor(state);
  w.supabase = { createClient: () => sb };
  let confirms = 0;
  w.confirm = () => { confirms++; return true; };
  w.alert = () => {};
  const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
  let loaded = false;
  const go = async (role, hash) => {
    state.role = role;
    w.location.hash = '#/homes'; await tick();
    w.eval(file('account.js'));
    if (!loaded) { w.eval(file('assess-console.js')); loaded = true; }
    await tick(60);
    w.location.hash = hash; await tick(150);
  };
  const dels = () => $$('#cbody [data-del]');

  // Who sees it
  for (const hash of ['listings', 'enquiries', 'clients', 'corridors', 'opinions', 'builders']) {
    await go('listings_editor', '#/console/' + hash);
    assert.equal(dels().length, 0, 'Content Manager sees a Delete on ' + hash);
  }
  ok('a Content Manager (and so Sales, who has the same access) sees no Delete on any tab');

  // 30 Dec 2026: Assessments wait for Phase 2, so their tab is off the console (its address opens Listings, Projects).
  const want = { listings: ['listing', 'listing'], enquiries: ['enquiry'], clients: [], corridors: ['corridor'], opinions: ['opinion'], crm: ['crm'], people: ['person'] };
  for (const [hash, kinds] of Object.entries(want)) {
    await go('admin', '#/console/' + hash);
    assert.deepEqual(dels().map(b => b.dataset.del), kinds, 'Super Admin on ' + hash);
  }
  await go('admin', '#/console/clients');
  assert.ok($$('#cbody [data-action="delete"]').length === 1, 'testimonial delete');
  await go('admin', '#/console/people');
  assert.deepEqual(dels().map(b => b.dataset.delid), ['u-buyer'], 'no Delete for yourself or another Super Admin');
  ok('a Super Admin sees Delete on Listings (in More actions), Enquiries, Second opinions, Corridors, Testimonials, CRM queue and People');
  ok('People shows no Delete for your own account or another Super Admin');

  // Listing: the confirmation names what goes and what stays, and nothing happens on Cancel or Escape
  await go('admin', '#/console/listings');
  const delOf = id => dels().find(b => b.dataset.delid === id);
  assert.ok(delOf('qa-gone').closest('.rm-list'), 'listing Delete sits in the More actions menu');
  delOf('qa-gone').click(); await tick(60);
  const dlg = () => $('.cdel');
  assert.ok(dlg(), 'confirmation opens');
  assert.equal(dlg().getAttribute('role'), 'alertdialog'); assert.equal(dlg().getAttribute('aria-modal'), 'true');
  assert.match(dlg().textContent, /Delete this listing for good\?/);
  assert.match(dlg().textContent, /The listing QA Gone Home, which is live on the website now and featured on the homepage/);
  assert.match(dlg().textContent, /2 photos, renders and floor plans/);
  assert.match(dlg().textContent, /Its brochure/);
  assert.match(dlg().textContent, /3 stored files removed from storage/);
  assert.match(dlg().textContent, /1 testimonial that named this home stays, without the home/);
  assert.match(dlg().textContent, /cannot be undone/);
  assert.equal(w.document.activeElement.id, 'cdel-h', 'focus moves into the confirmation');
  $('.cdel [data-no]').click(); await tick();
  assert.ok(!dlg(), 'Cancel closes'); assert.ok(!calls.some(c => c[0] === 'admin_delete'), 'Cancel deletes nothing');
  delOf('qa-gone').click(); await tick(60);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await tick();
  assert.ok(!dlg(), 'Escape closes'); assert.ok(!calls.some(c => c[0] === 'admin_delete'), 'Escape deletes nothing');
  assert.equal(confirms, 0, 'no browser confirm box: the console asks once, in its own confirmation');
  ok('the confirmation names what goes, what stays and that it cannot be undone; Cancel and Escape delete nothing');

  delOf('qa-gone').click(); await tick(60);
  $('.cdel [data-yes]').click(); await tick(200);
  assert.equal(JSON.stringify(calls.filter(c => c[0] === 'admin_delete').map(c => c[1])), JSON.stringify([{ kind: 'listing', target: 'qa-gone' }]));
  assert.deepEqual(removed.sort(), ['listing-brochures:qa-gone/b.pdf', 'listing-images:qa-gone/p1-s.webp', 'listing-images:qa-gone/p1.webp']);
  assert.equal(db.file_deletions.length, 0, 'removed files leave the list');
  assert.ok(!dlg(), 'confirmation closes');
  assert.match($('#clmsg').textContent, /Listing QA Gone Home deleted for good\. 3 files removed from storage\./);
  assert.ok(!$$('#cbody tbody tr').some(tr => /QA Gone Home/.test(tr.textContent)), 'the row is gone');
  ok('Delete for good removes the listing, then its photos and brochure through Storage, and says so');

  // Blocked: no Delete button, only what to do first
  delOf('qa-busy').click(); await tick(60);
  assert.match(dlg().textContent, /This listing cannot be deleted yet/);
  assert.match(dlg().textContent, /Delete its 1 enquiry or EOI under Enquiries first \(BL-TEST0002\)/);
  assert.ok(!$('.cdel [data-yes]'), 'no delete button while something must go first');
  $('.cdel [data-no]').click(); await tick();
  ok('a listing that an enquiry names says to delete the enquiry first and offers no Delete');

  // Enquiry: the CRM copy stays
  await go('admin', '#/console/enquiries');
  dels()[0].click(); await tick(60);
  assert.match(dlg().textContent, /The enquiry BL-TEST0001, with what the client sent/);
  assert.match(dlg().textContent, /Its second opinion/);
  assert.match(dlg().textContent, /The lead already sent to the Brickloop CRM stays there\. Delete it in the CRM if it was a test\./);
  $('.cdel [data-yes]').click(); await tick(200);
  assert.match($('#cbody [data-delmsg]').textContent, /Enquiry BL-TEST0001 deleted for good\./);
  ok('deleting an enquiry says the lead already in the CRM stays there');

  // People: a buyer's account
  await go('admin', '#/console/people');
  dels()[0].click(); await tick(60);
  assert.match(dlg().textContent, /Delete this account for good\?/);
  assert.match(dlg().textContent, /Test Buyer’s account, so they can no longer sign in/);
  assert.match(dlg().textContent, /1 enquiry waiting for the CRM, so it is never sent/);
  $('.cdel [data-no]').click(); await tick();
  ok('deleting an account lists their enquiries and says unsent ones never reach the CRM');

  // Storage fails: the delete stands, the files wait and are tried again from the Overview
  await go('admin', '#/console/clients');
  storageFails = true;
  $('#cbody [data-action="delete"]').click(); await tick(60);
  assert.match(dlg().textContent, /Its photograph, removed from storage/);
  $('.cdel [data-yes]').click(); await tick(200);
  assert.match($('#cbody [role=status]').textContent, /Testimonial QA Client deleted for good\. 1 file could not be removed from storage yet/);
  assert.equal(db.file_deletions.length, 1, 'the photo waits in the list');
  storageFails = false;
  await go('admin', '#/console/today'); await tick(150);
  assert.equal(db.file_deletions.length, 0, 'the Overview removed it');
  assert.ok(removed.includes('listing-images:testimonials/t.webp'));
  ok('if Storage fails, the record is still gone, the console says so, and the Overview removes the file later');

  console.log(`Admin delete console tests passed (${n})`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
