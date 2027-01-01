// BL-021 console and homepage tests: the Testimonials tab (who sees it, the form, consent, preview, photo upload,
// approval, unpublish, archive, restore, featuring, order, consent withdrawal) and the homepage slot (featured first,
// photo and details shown, fallback for an older database). The database here is a stand-in with a few of the
// guard's rules; tests/testimonials-db.cjs checks the real ones. Nothing here touches Supabase.
// Usage: NODE_PATH=<folder with jsdom> node tests/testimonials-console.cjs
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true };
w.HTMLDialogElement.prototype.close = function () { this.open = false };
w.createImageBitmap = async () => ({ width: 1200, height: 900, close() {} });
w.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
w.HTMLCanvasElement.prototype.toBlob = function (cb, type) { cb(new w.Blob(['x'.repeat(this.width)], { type })); };
w.URL.createObjectURL = () => 'blob:preview';
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public' };
for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (f()) return; await tick(10); } assert.fail('Timed out: ' + what); };

const ME = 'u-me', OTHER = 'u-other';
const me = ME;
let roles = ['listings_editor', 'member'];
const boss = () => roles.includes('admin');
let rows = [], seq = 0, clock = 0;
const writes = [], uploads = [], removed = [];
const projects = [{ id: 'p01', name: 'Sample One', listing_state: 'published' }, { id: 'p02', name: 'Gone Home', listing_state: 'delisted' }];
const CONTENT = ['byline', 'quote', 'dilemma', 'advice', 'outcome', 'photo_path', 'service', 'project_id', 'given_on', 'consent_note'];

function guard(old, v) {
  const n = { ...old, ...v };
  if ('featured' in v && v.featured !== old.featured && !boss()) return 'Only a Super Admin can feature a testimonial';
  if (old.permission && v.permission === false && old.state !== 'draft') return Object.assign(old, n, { state: 'archived', featured: false, photo_path: null }), null;
  if (n.state === old.state) {
    if (old.state === 'draft') { if (CONTENT.some(k => k in v && v[k] !== old[k])) n.edited_by = me; Object.assign(old, n); return null; }
    if (CONTENT.some(k => k in v && v[k] !== old[k])) return 'Unpublish or return to draft before editing';
    if (v.position !== undefined && v.position !== old.position && !(old.state === 'published' && boss())) return 'Only a Super Admin can reorder a published testimonial';
    Object.assign(old, n); return null;
  }
  if (n.state === 'published' && (old.state !== 'review' || !boss() || old.edited_by === me)) return 'A different approver must publish a submitted story';
  if (n.state === 'review' && !old.permission) return 'Permission required';
  if (n.state === 'archived') n.featured = false;
  Object.assign(old, n); return null;
}
function table(name) {
  const st = { op: 'select', filters: [], row: null };
  const match = r => st.filters.every(([k, v]) => r[k] === v);
  const run = () => {
    if (name === 'projects') return { data: projects, error: null };
    if (name === 'user_roles') return { data: roles.map(role => ({ role, user_id: me })), error: null };
    if (name !== 'client_stories') return { data: [], error: null };
    if (st.op === 'insert') {
      writes.push(['insert', st.row]);
      const r = { id: 't' + ++seq, state: 'draft', featured: false, position: 1, dilemma: '', advice: '', outcome: '', ...st.row, edited_by: me, updated_at: String(++clock) };
      rows.push(r); return { data: { id: r.id }, error: null };
    }
    if (st.op === 'update') {
      writes.push(['update', st.row]);
      const r = rows.find(match); if (!r) return { data: null, error: null };
      const bad = guard(r, st.row); if (bad) return { data: null, error: { message: bad } };
      r.updated_at = String(++clock); return { data: { id: r.id }, error: null };
    }
    return { data: (roles.some(x => ['listings_editor', 'admin'].includes(x)) ? rows : []).map(r => ({ ...r })), error: null };
  };
  const q = {
    select() { return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; }, eq(k, v) { st.filters.push([k, v]); return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
    insert(row) { st.op = 'insert'; st.row = row; return q; }, update(row) { st.op = 'update'; st.row = row; return q; },
    maybeSingle() { return q; }, then(a, b) { return Promise.resolve(run()).then(a, b); },
  };
  return q;
}
const sb = {
  auth: {
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session: { user: { id: me } } } }),
    signOut: async () => ({ error: null }),
  },
  from: table,
  storage: { from: bucket => ({
    upload: async (path, blob, opt) => { uploads.push({ bucket, path, type: opt.contentType }); return { error: null }; },
    remove: async paths => { removed.push(...paths.map(p => bucket + '/' + p)); return { data: paths.map(name => ({ name })), error: null }; },
  }) },
  async rpc(name) {
    if (name === 'my_access') return { data: { active: true, roles }, error: null };
    if (name === 'testimonial_staff_details') return { data: rows.map(r => ({ id: r.id, consent_note: r.consent_note, edited_by: r.edited_by, consent_at: r.permission ? '2026-12-20T08:00:00Z' : null })), error: null };
    return { data: null, error: null };
  },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
w.confirm = () => true;
w.eval(file('account.js'));
const go = async h => { if (w.location.hash === h) { w.location.hash = '#/console/today'; await tick(); } w.location.hash = h; await tick(); await tick(); };
const tabs = () => $$('.cs-nav a .cs-t').map(a => a.textContent);
const say = () => $('#cbody [role=status]').textContent;
const btn = (id, label) => $$(`[data-row="${id}"] button`).find(b => b.textContent === label);
const labels = id => $$(`[data-row="${id}"] button`).map(b => b.textContent);
const settle = async () => { await tick(40); await until(() => !/Saving/.test(say()), 'save'); };
const fill = vals => {
  const f = $('[data-editor] form').elements;
  for (const [k, v] of Object.entries(vals)) { if (f[k].type === 'checkbox') f[k].checked = v; else f[k].value = v; }
};
const save = async () => { $('[data-editor] form').dispatchEvent(new w.Event('submit', { cancelable: true })); await settle(); };
const ok = m => console.log('  ok', m);

(async () => {
  await tick(60);

  roles = ['advisor', 'member'];
  await go('#/console/today');
  await until(() => $('.cs-nav'), 'console');
  assert.ok(tabs().includes('Testimonials'));
  ok('Sales has the Testimonials tab, like a Content Manager (BL-028)');

  roles = ['listings_editor', 'member'];
  await go('#/console/clients');
  await until(() => /No testimonials yet/.test($('#cbody').textContent), 'empty list');
  assert.ok(tabs().includes('Testimonials'));
  $('#cbody [data-action="edit"]').click();
  assert.ok($('[data-editor] form'));
  const opts = $$('[name=project_id] option').map(o => o.textContent);
  assert.deepEqual(opts, ['None', 'Sample One'], 'delisted homes are not offered');
  assert.deepEqual($$('[name=service] option').slice(1).map(o => o.value), ['home_search', 'new_launch', 'quote_check', 'land', 'leasing']);
  fill({ byline: 'R. Kumar, Yelahanka', quote: 'They checked the khata before we paid anything.' });
  await save();
  assert.equal(say(), 'Choose the service.');
  fill({ service: 'home_search', given_on: '2999-01-01' });
  await save();
  assert.match(say(), /cannot be in the future/);
  fill({ given_on: '2026-12-02', permission: true });
  await save();
  assert.equal(say(), 'Note how and when the client gave consent.');
  fill({ dilemma: 'Only one' });
  fill({ consent_note: 'Signed form, 2 Dec 2026' });
  await save();
  assert.match(say(), /three story fields/);
  fill({ dilemma: '' });
  assert.equal(writes.length, 0, 'nothing is saved until the form is valid');
  ok('the form needs name, words, service and a past date, and a consent note when consent is ticked');

  fill({ project_id: 'p01' });
  const photo = $('[name=photo]');
  Object.defineProperty(photo, 'files', { value: [new w.File(['img'], 'face.jpg', { type: 'image/jpeg' })], configurable: true });
  photo.dispatchEvent(new w.Event('change'));
  $('[data-form="preview"]').click();
  const pv = $('[data-preview]').textContent;
  assert.match(pv, /how it will look on the website/);
  assert.match(pv, /They checked the khata/);
  assert.match(pv, /Finding a home · Sample One · December 2026/);
  assert.equal($('[data-preview] img.bl-face').getAttribute('src'), 'blob:preview');
  assert.equal(writes.length, 0, 'preview saves nothing');
  ok('preview shows the homepage card, with photo, service, property and month, without saving');

  await save();
  assert.equal(uploads.length, 1);
  assert.equal(uploads[0].bucket, 'listing-images');
  assert.match(uploads[0].path, /^testimonials\/[0-9a-f-]{36}\.webp$/);
  const [, ins] = writes[0];
  assert.equal(ins.photo_path, uploads[0].path);
  assert.equal(ins.state, 'draft');
  assert.equal(ins.permission, true);
  assert.equal(ins.consent_note, 'Signed form, 2 Dec 2026');
  assert.equal(ins.project_id, 'p01');
  const id = rows[0].id;
  await until(() => btn(id, 'Submit for approval'), 'draft row');
  assert.match($(`[data-row="${id}"]`).textContent, /Draft · Order 1 · Consent recorded .*Signed form/);
  assert.ok(!btn(id, 'Feature'), 'Content Manager cannot feature');
  ok('a Content Manager saves a draft with a square photo in the listing images bucket and recorded consent');

  btn(id, 'Submit for approval').click(); await settle();
  assert.equal(rows[0].state, 'review');
  assert.ok(!btn(id, 'Approve and publish'), 'a Content Manager cannot publish');
  roles = ['admin', 'member'];
  await go('#/console/clients'); await until(() => $(`[data-row="${id}"]`), 'row');
  assert.ok(!btn(id, 'Approve and publish'), 'the editor cannot approve their own');
  assert.match($(`[data-row="${id}"]`).textContent, /another Super Admin publishes it/);
  rows[0].edited_by = OTHER; // as if a different team member had written it
  await go('#/console/clients'); await until(() => btn(id, 'Approve and publish'), 'approve button');
  btn(id, 'Approve and publish').click(); await settle();
  assert.equal(rows[0].state, 'published');
  ok('only a Super Admin other than the last editor sees Approve and publish');

  assert.deepEqual(labels(id), ['Unpublish', 'Archive', 'Change order', 'Feature', 'Client withdrew consent', 'History', 'Delete for good']);  // 29 Dec 2026: Super Admin only
  btn(id, 'Feature').click(); await settle();
  assert.equal(rows[0].featured, true);
  btn(id, 'Change order').click();
  $(`[data-row="${id}"] [data-inline] input`).value = '0';
  $(`[data-row="${id}"] [data-inline] form`).dispatchEvent(new w.Event('submit', { cancelable: true })); await tick();
  assert.match(say(), /from 1 to 999/);
  $(`[data-row="${id}"] [data-inline] input`).value = '2';
  $(`[data-row="${id}"] [data-inline] form`).dispatchEvent(new w.Event('submit', { cancelable: true })); await settle();
  assert.equal(rows[0].position, 2);
  assert.equal(rows[0].state, 'published');
  assert.match($(`[data-row="${id}"]`).textContent, /Published · Featured · Order 2/);
  ok('a Super Admin features a published testimonial and changes its order without unpublishing');

  btn(id, 'Unpublish').click(); await settle();
  assert.equal(rows[0].state, 'draft');
  assert.equal(rows[0].permission, true);
  btn(id, 'Archive').click(); await settle();
  assert.equal(rows[0].state, 'archived');
  assert.equal(rows[0].featured, false);
  assert.deepEqual(labels(id), ['Restore to draft', 'Client withdrew consent', 'History', 'Delete for good']);
  btn(id, 'Restore to draft').click(); await settle();
  assert.equal(rows[0].state, 'draft');
  ok('unpublish keeps wording and consent; archive and restore work');

  // Edit the draft: replacing the photo removes the old file after the save
  const firstPhoto = rows[0].photo_path;
  btn(id, 'Edit').click();
  assert.equal($('[name=byline]').value, 'R. Kumar, Yelahanka');
  assert.equal($('[name=permission]').checked, false, 'consent is ticked again on every edit');
  // BL-029: new wording needs a new note of the client's agreement.
  fill({ nophoto: true, permission: true, quote: 'They checked the khata first.', consent_note: 'Signed form for the new wording, 5 Dec 2026' });
  await save();
  assert.equal(rows[0].photo_path, null);
  assert.deepEqual(removed, ['listing-images/' + firstPhoto]);
  ok('editing a draft re-asks for consent; removing the photograph deletes the file');

  // Withdrawal of consent from a published testimonial
  rows[0].photo_path = 'testimonials/11111111-2222-4333-8444-555555555555.webp';
  rows[0].state = 'published'; rows[0].featured = true;
  await go('#/console/clients'); await until(() => btn(id, 'Client withdrew consent'), 'withdraw');
  btn(id, 'Client withdrew consent').click(); await settle();
  assert.equal(rows[0].state, 'archived');
  assert.equal(rows[0].permission, false);
  assert.equal(rows[0].featured, false);
  assert.ok(removed.includes('listing-images/testimonials/11111111-2222-4333-8444-555555555555.webp'));
  ok('withdrawn consent archives the testimonial and deletes its photograph');

  roles = ['listings_editor', 'member'];
  rows[0].state = 'published'; rows[0].permission = true;
  await go('#/console/clients'); await until(() => btn(id, 'Unpublish'), 'row');
  assert.ok(!btn(id, 'Change order') && !btn(id, 'Feature'));
  ok('a Content Manager cannot feature or reorder a published testimonial');

  // Homepage: featured first, photo and details, and the older-database fallback
  const asked = [];
  const page = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', runScripts: 'outside-only' }).window;
  page.matchMedia = w.matchMedia; page.ResizeObserver = w.ResizeObserver; page.scrollTo = () => {};
  page.BL_CONFIG = { url: 'https://db.example', key: 'public' };
  let older = false;
  page.fetch = async url => {
    asked.push(String(url));
    if (!/client_stories/.test(url)) return { ok: false, json: async () => [] };
    if (older && /featured/.test(url)) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => [
      { id: 'a', byline: 'Featured Client', quote: 'Featured words.', state: 'published', featured: true, photo_path: 'testimonials/11111111-2222-4333-8444-555555555555.webp', service: 'new_launch', given_on: '2026-11-04', project: { name: 'Sample One' } },
      { id: 'b', byline: 'Other Client', quote: 'Other words.', state: 'published', featured: false },
    ] };
  };
  for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) { try { page.eval(file(x + '.js')); } catch { /* page scripts that need more than this test gives */ } }
  await tick(60);
  const q = asked.find(u => /client_stories/.test(u));
  assert.match(q, /state=eq\.published&order=featured\.desc,position\.asc,id\.asc&limit=3/);
  assert.match(q, /project:projects\(name\)/);
  const s = page.document.querySelector('#stories');
  assert.equal(s.hidden, false);
  assert.match(s.textContent, /Featured words\.[\s\S]*Other words\./);
  assert.match(s.textContent, /New launch and EOI · Sample One · November 2026/);
  assert.match(s.querySelector('img.bl-face').src, /storage\/v1\/object\/public\/listing-images\/testimonials\//);
  assert.ok(!/consent/i.test(q), 'the homepage never asks for consent details');
  older = true; asked.length = 0;
  await page.BLClients.refresh(); await tick();
  assert.ok(asked.some(u => !/featured/.test(u) && /order=position\.asc/.test(u)), 'falls back to the older query');
  assert.equal(s.hidden, false);
  ok('homepage shows featured first with photo and details, and still works before the database change');

  console.log('Testimonial console tests passed');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
