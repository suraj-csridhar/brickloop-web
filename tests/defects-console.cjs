// 1 Jan 2027: Post-Revamp Defect Resolution, the console side (section 14), with a stand-in database (jsdom).
// The listing editor's new fields: short display location, structured possession (read back as it is typed), phases,
// K-RERA verification, the developer's EOI window and its approval, document availability and detailed research;
// the review list on Projects; and the document requests page. Nothing here touches Supabase.
// Usage: node tests/defects-console.cjs   (needs jsdom; NODE_PATH may point at it)
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0; const ok = msg => { n++; console.log('  ok ' + msg); };

const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; };
w.BL_CONFIG = { previewOnly: true, analytics: false };
for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
let role = 'admin';
const NEW = { possession_status: 'expected', possession_date: '2032-07-31', possession_precision: 'day', possession_registered: false,
  possession_phases: [{ label: 'Phase 1 (Wings 1 & 2)', date: '2032-07-31', precision: 'day' }], possession_legacy: 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)',
  possession_review: 'Read as Phase 1 (Wings 1 & 2) only. Confirm whether this is the K-RERA date and add any other phases.', display_location: null,
  rera_verified_on: null, rera_exempt_reason: null, developer_eoi_status: 'not_open', eoi_opens_on: null, eoi_closes_on: null, eoi_approved_at: null,
  brochure_availability: null, layout_availability: null, research: {} };
const rows = [{ id: 'sobha-oneworld', name: 'SOBHA OneWorld', developer: 'SOBHA', locality: 'Old Madras Road near Hoskote', micro_market: 'East Bengaluru',
  home_type: 'apartment', property_subtype: 'apartment', sales_stage: 'under_construction', construction_status: 'Under construction', price_label: '₹1.65 Cr',
  configuration: '1, 2, 3 and 4 BHK', possession: 'Phase 1 (Wings 1 & 2): Possession July 2032 (31-07-2032)', rera_number: 'PRM/KA/RERA/1250/304/PR/080526/008634',
  listing_state: 'published', is_sample: false, accepts_enquiries: true, eoi_open: false, sources: ['https://example.org/rera'], checked_on: new Date().toISOString().slice(0, 10),
  homepage_collection: 'first_address', launch_classification: null, updated_at: 1, featured: false, featured_order: null, ...NEW }];
const saved = [], docUpdates = [];
const docs = [{ id: 'd1', project_id: 'sobha-oneworld', doc_kind: 'brochure', availability: 'via_advisor', state: 'pending', attempts: 0, last_error: null, note: null,
  doc_version: null, created_at: '2027-01-01T10:00:00Z', sent_at: null, briefs: { ref: 'BL-1001', contact_name: 'Asha Rao', payload: { email: 'asha@example.com' } } }];
const sb = {
  auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: 'fixture', email: 'admin@example.org' } } } }) },
  from(name) {
    const f = {};
    const q = {
      select() { return q; }, order() { return q; }, limit() { return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; },
      eq(k, v) { f[k] = v; return q; }, in(k, v) { f[k + ':in'] = v; return q; }, or(x) { f.or = x; return q; },
      update(row) { f.row = row; return q; },
      maybeSingle() {
        const r = rows.find(x => x.id === f.id && x.updated_at === f.updated_at);
        if (r) { Object.assign(r, f.row, { updated_at: r.updated_at + 1 }); saved.push(f.row); }
        return Promise.resolve({ data: r });
      },
      then(res, rej) {
        let out = { data: [] };
        if (name === 'user_roles') out = { data: [{ role }] };
        if (name === 'projects') out = { data: structuredClone(rows) };
        if (name === 'builders') out = { data: null, error: { message: 'relation "public.builders" does not exist' } };
        if (name === 'document_requests') { if (f.row) { docUpdates.push({ id: f.id, ...f.row }); Object.assign(docs.find(x => x.id === f.id), f.row); } out = { data: structuredClone(docs) }; }
        if (name === 'listing_media' && f['kind:in']) out = { count: 0, data: null };
        return Promise.resolve(out).then(res, rej);
      },
    };
    return q;
  },
  async rpc(name) {
    if (name === 'my_access') return { error: { message: 'Older database without my_access' } };
    if (name === 'admin_users') return { data: [] };
    if (name === 'listing_review_list') return { data: [
      { project_id: 'sobha-oneworld', name: 'SOBHA OneWorld', listing_state: 'published', issue: 'possession', detail: NEW.possession_review },
      { project_id: 'sobha-oneworld', name: 'SOBHA OneWorld', listing_state: 'published', issue: 'rera', detail: 'Published before K-RERA verification was recorded. Verify it.' }] };
    return { data: null };
  },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
w.confirm = () => true;
w.prompt = () => 'Emailed from info@';
const act = async s => { assert.ok($(s), s); $(s).click(); await tick(); };
const save = '.lform button[type=submit]:not([data-send])';

(async () => {
  w.eval(file('account.js')); await tick();
  w.location.hash = '#/console/listings'; await tick(60);

  // Review list
  const panel = $('.lreviews');
  assert.ok(panel, 'the review list shows on Projects');
  assert.match(panel.textContent, /SOBHA OneWorld[\s\S]*Possession:[\s\S]*K-RERA: Published before K-RERA verification/);
  assert.match(panel.textContent, /published listings stay published/);
  ok('Projects lists what needs a look (possession read from old text, K-RERA not yet verified), without changing any listing');

  await act('.lreviews [data-edit]');
  // Essentials
  assert.ok($('#lf-display_location'), 'short display location');
  assert.equal($('#lf-locality').previousElementSibling.textContent.trim().replace(/\s*\*$/, ''), 'Detailed location');
  assert.ok(!$('#lf-possession'), 'the free-text possession is replaced');
  assert.equal($('#lf-possession_status').value, 'expected');
  assert.equal($('#lf-poss-when').value, '31/07/2032');
  assert.match($('#lf-poss-read').textContent, /Reads as 31 July 2032 \(exact date\)\. Cards show Jul 2032\./);
  assert.equal($('#lf-poss-phases').value, 'Phase 1 (Wings 1 & 2): 31/07/2032');
  assert.match($('.lreview').textContent, /Needs a look[\s\S]*Earlier text: Phase 1/);
  const inp = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
  inp('#lf-poss-when', 'sometime soon');
  assert.match($('#lf-poss-read').textContent, /Not understood/);
  await act(save);
  assert.match($('.lform .done').textContent, /Enter the expected possession date/);
  inp('#lf-poss-when', 'Q4 2032');
  assert.match($('#lf-poss-read').textContent, /Reads as Q4 2032 \(quarter and year\)/);
  ok('Essentials has the short display location, and possession as a status and a date read back as it is typed; unreadable dates are stopped');

  inp('#lf-display_location', 'Hoskote, East');
  await act(save);
  assert.match($('.lform .done').textContent, /without commas/);
  inp('#lf-display_location', 'Hoskote');
  inp('#lf-poss-when', '31/07/2032');
  $('#lf-poss-reg').checked = true; $('#lf-poss-ok').checked = true;
  $('#lf-rera-ok').checked = true;
  $('#lf-eoi-state').value = 'closed';
  $('#lf-bro-avail').value = 'available'; $('#lf-lay-avail').value = 'via_advisor';
  inp('#lr-infrastructure', 'Satellite Town Ring Road, planned\nMetro Phase 3A, proposed');
  await act(save);
  const s = saved.pop();
  assert.ok(s, $('.lform .done') ? $('.lform .done').textContent : 'not saved');
  assert.equal(s.display_location, 'Hoskote');
  assert.equal(s.possession_status, 'expected'); assert.equal(s.possession_date, '2032-07-31'); assert.equal(s.possession_precision, 'day');
  assert.equal(s.possession_registered, true); assert.equal(s.possession_review, null);
  assert.equal(s.possession, 'Possession Jul 2032', 'the older text follows the structured fields');
  assert.equal(JSON.stringify(s.possession_phases), JSON.stringify([{ label: 'Phase 1 (Wings 1 & 2)', date: '2032-07-31', precision: 'day' }]));
  assert.match(s.rera_verified_on, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(s.developer_eoi_status, 'closed'); assert.equal(s.eoi_approved_at, null); assert.ok(!('eoi_open' in s), 'the old switch is not sent: the database derives it');
  assert.equal(s.brochure_availability, 'available'); assert.equal(s.layout_availability, 'via_advisor');
  assert.equal(JSON.stringify(s.research), JSON.stringify({ infrastructure: ['Satellite Town Ring Road, planned', 'Metro Phase 3A, proposed'] }));
  ok('a Super Admin saves the structured possession (registered date, phases, checked), K-RERA verification, the EOI window, document availability and research');

  // EOI approval only while open; stage and possession must agree before sending
  await act('.lreviews [data-edit]');
  $('#lf-eoi-state').value = 'not_open'; $('#lf-eoi-ok').checked = true;
  await act(save);
  assert.match($('.lform .done').textContent, /only while the developer's window is open/);
  $('#lf-eoi-ok').checked = false;
  $('#lf-possession_status').value = 'ready_to_move'; $('#lf-possession_status').dispatchEvent(new w.Event('change', { bubbles: true }));
  assert.ok($('#lf-poss-when-box').hidden, 'no date for Ready to move');
  ok('EOI approval is refused unless the developer window is open; Ready to move hides the date');

  // Document requests page
  w.location.hash = '#/console/brochures'; await tick(60);
  assert.match($('#cdocs').textContent, /Document requests[\s\S]*BL-1001[\s\S]*Brochure[\s\S]*Advisor to obtain[\s\S]*Waiting to be sent/);
  assert.match($('#cdocs').textContent, /Automatic sending is off until the email service is set up/);
  await act('[data-dsent="d1"]');
  assert.equal(JSON.stringify(docUpdates.pop()), JSON.stringify({ id: 'd1', state: 'fulfilled_manually', note: 'Emailed from info@' }));
  assert.match($('#cdocs').textContent, /Sent by hand/);
  ok('Brochure requests lists each document request; a team member records a send by hand; nothing says Sent unless the service confirmed it');

  console.log(`Defect resolution (console): ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
