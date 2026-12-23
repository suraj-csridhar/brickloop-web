// BL-029 console and public tests: renewed consent for new wording, withdrawal from a draft, a photograph that could
// not be deleted, the name-form hint, the homepage link to every testimonial, the #/experiences page, the property
// scope line and the privacy notice. Stand-in database; tests/trust-db.cjs checks the real rules. Isolated fixtures only.
// Usage: NODE_PATH=<folder with jsdom> node tests/trust-console.cjs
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

for (const x of ['data', 'plates', 'stories-core', 'stories', 'review-core', 'lead', 'saved', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (f()) return; await tick(10); } assert.fail('Timed out: ' + what); };
const ok = m => console.log('  ok', m);

const me = 'u-me';
let roles = ['listings_editor', 'member'];
const PHOTO = 'testimonials/11111111-2222-4333-8444-555555555555.webp';
const writes = [], removed = [];
let removeWorks = true, clock = 0;
const rows = [
  { id: 'd1', byline: 'Fixture Draft', quote: 'Fixture words.', dilemma: '', advice: '', outcome: '', state: 'draft', permission: true,
    consent_note: 'Fixture consent', photo_path: PHOTO, service: 'home_search', given_on: '2026-12-01', position: 1, featured: false, edited_by: 'u-other', updated_at: '0' },
];
const WORDS = ['byline', 'quote', 'dilemma', 'advice', 'outcome'];
function guard(old, v) {
  if (old.permission && v.permission === false && v.state === 'archived') { Object.assign(old, { state: 'archived', permission: false, featured: false, photo_path: null }); return null; }
  if (old.permission && v.permission && WORDS.some(k => k in v && v[k] !== old[k]) && v.consent_note === old.consent_note)
    return 'The wording, name or photograph changed. Note how and when the client agreed to the new version';
  Object.assign(old, v); return null;
}
function table(name) {
  const st = { op: 'select', filters: [], row: null };
  const run = () => {
    if (name === 'projects') return { data: [{ id: 'p01', name: 'Sample One', listing_state: 'published' }], error: null };
    if (name === 'user_roles') return { data: roles.map(role => ({ role, user_id: me })), error: null };
    if (name !== 'client_stories') return { data: [], error: null };
    if (st.op === 'update') {
      writes.push(st.row);
      const r = rows.find(x => st.filters.every(([k, v]) => x[k] === v)); if (!r) return { data: null, error: null };
      const bad = guard(r, st.row); if (bad) return { data: null, error: { message: bad } };
      r.updated_at = String(++clock); return { data: { id: r.id }, error: null };
    }
    return { data: rows.map(r => ({ ...r })), error: null };
  };
  const q = {
    select() { return q; }, eq(k, v) { st.filters.push([k, v]); return q; }, order() { return q; }, limit() { return q; }, in() { return q; },
    gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; },
    insert(row) { st.op = 'insert'; st.row = row; return q; }, update(row) { st.op = 'update'; st.row = row; return q; },
    maybeSingle() { return q; }, then(a, b) { return Promise.resolve(run()).then(a, b); },
  };
  return q;
}
const sb = {
  auth: { onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session: { user: { id: me } } } }), signOut: async () => ({ error: null }) },
  from: table,
  storage: { from: bucket => ({
    upload: async () => ({ error: null }),
    // Supabase answers an empty list, not an error, when nothing was removed.
    remove: async paths => { if (!removeWorks) return { data: [], error: null }; removed.push(...paths.map(p => bucket + '/' + p)); return { data: paths.map(name => ({ name })), error: null }; },
  }) },
  async rpc(n) {
    if (n === 'my_access') return { data: { active: true, roles }, error: null };
    if (n === 'testimonial_staff_details') return { data: rows.map(r => ({ id: r.id, consent_note: r.consent_note, edited_by: r.edited_by, consent_at: r.permission ? '2026-12-20T08:00:00Z' : null })), error: null };
    return { data: null, error: null };
  },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
w.confirm = () => true;
w.eval(file('account.js'));
const go = async h => { if (w.location.hash === h) { w.location.hash = '#/console/today'; await tick(); } w.location.hash = h; await tick(); await tick(); };
const say = () => $('#cbody [role=status]').textContent;
const btn = (id, label) => $$(`[data-row="${id}"] button`).find(b => b.textContent === label);
const settle = async () => { await tick(40); await until(() => !/Saving/.test(say()), 'save'); };
const fill = vals => { const f = $('[data-editor] form').elements; for (const [k, v] of Object.entries(vals)) { if (f[k].type === 'checkbox') f[k].checked = v; else f[k].value = v; } };
const save = async () => { $('[data-editor] form').dispatchEvent(new w.Event('submit', { cancelable: true })); await settle(); };

// A public page with its own fetch stand-in.
function publicPage(hash, answer) {
  const asked = [];
  const page = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/' + hash, runScripts: 'outside-only' }).window;
  page.matchMedia = w.matchMedia; page.ResizeObserver = w.ResizeObserver; page.scrollTo = () => {};
  page.HTMLElement.prototype.scrollIntoView = () => {};
  page.BL_CONFIG = { url: 'https://db.example', key: 'public' };
  page.fetch = async (url, init) => { asked.push({ url: String(url), init }); return answer(String(url), init); };
  for (const x of ['data', 'plates', 'stories-core', 'stories', 'review-core', 'lead', 'saved', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) { try { page.eval(file(x + '.js')); } catch { /* scripts that need more than this test gives */ } }
  return { page, asked };
}
const pub = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, byline: 'Fixture ' + i, quote: 'Fixture quote ' + i + '.', state: 'published', featured: i === 0 }));
const answer = (list, total, okay = true) => async url => !/client_stories/.test(url) ? { ok: false, json: async () => [] }
  : !okay ? { ok: false, json: async () => ({}) }
  : { ok: true, headers: { get: k => k === 'content-range' ? `0-${Math.max(list.length - 1, 0)}/${total}` : null }, json: async () => list };

(async () => {
  await tick(60);

  // 1. Renewed consent in the console
  await go('#/console/clients');
  await until(() => btn('d1', 'Edit'), 'draft row');
  assert.match($('#cbody').textContent, /note how and when the client agreed to the new version/);
  btn('d1', 'Edit').click();
  assert.match($('[data-editor] form').textContent, /full name, first name or initials/);
  fill({ quote: 'Changed fixture words.', permission: true });
  await save();
  assert.equal(say(), 'The wording, name or photograph changed. Note how and when the client agreed to the new version.');
  assert.equal(writes.length, 0, 'nothing was written');
  fill({ consent_note: 'Fixture: agreed to the new wording' });
  await save();
  assert.equal(rows[0].quote, 'Changed fixture words.');
  assert.equal(rows[0].permission, true);
  btn('d1', 'Edit').click();
  fill({ position: 2, permission: true });
  await save();
  assert.equal(rows[0].position, 2, 'an order change needs no new note');
  ok('AC-10 new wording needs a new consent note; other edits do not; the name hint offers full name, first name or initials');

  // 2. Withdrawal from a consented draft, with a photograph that will not delete at first
  assert.ok(btn('d1', 'Client withdrew consent'), 'offered on a consented draft');
  removeWorks = false; writes.length = 0;
  btn('d1', 'Client withdrew consent').click(); await settle();
  assert.equal(JSON.stringify(writes[0]), JSON.stringify({ permission: false, state: 'archived' }));
  assert.equal(rows[0].state, 'archived');
  assert.equal(rows[0].photo_path, null);
  assert.match(say(), /photograph could not be deleted/);
  removeWorks = true;
  $('#cbody [role=status] [data-retry]').click(); await tick(40);
  assert.equal(say(), 'Photograph deleted.');
  assert.deepEqual(removed, ['listing-images/' + PHOTO]);
  ok('AC-09 a consented draft can be withdrawn; a photograph that fails to delete is reported with Try again');

  // 3. Homepage: three shown, a quiet link to the rest only when there are more
  let { page, asked } = publicPage('', answer(pub(3), 5));
  await tick(80);
  let s = page.document.querySelector('#stories');
  assert.equal(s.hidden, false);
  assert.equal(s.querySelectorAll('.bl-case').length, 3);
  const link = s.querySelector('.bl-more a');
  assert.equal(link.getAttribute('href'), '#/experiences');
  assert.equal(link.textContent, 'All client experiences (5)');
  assert.equal(asked.find(a => /client_stories/.test(a.url)).init.headers.Prefer, 'count=exact');
  ({ page } = publicPage('', answer(pub(3), 3)));
  await tick(80);
  assert.equal(page.document.querySelector('#stories .bl-more'), null, 'no link when all are shown');
  ({ page } = publicPage('', answer([], 0)));
  await tick(80);
  assert.equal(page.document.querySelector('#stories').hidden, true, 'AC-01 hidden with none');
  ({ page } = publicPage('', answer([], 0, false)));
  await tick(80);
  s = page.document.querySelector('#stories');
  assert.equal(s.hidden, true, 'AC-14 hidden when the database does not answer');
  assert.equal(s.querySelectorAll('.bl-case').length, 0);
  ok('homepage: up to three, a link to all only when more exist, hidden when none or on failure');

  // 4. The #/experiences page
  ({ page, asked } = publicPage('#/experiences', answer(pub(5), 5)));
  await tick(120);
  let slot = page.document.getElementById('xp-all');
  assert.ok(slot, 'page drawn');
  assert.equal(slot.querySelectorAll('.bl-case').length, 5);
  assert.equal(slot.querySelectorAll('img').length, 0, 'AC-07 no portrait when there is no photograph');
  const q = asked.find(a => /client_stories/.test(a.url)).url;
  assert.match(q, /state=eq\.published&order=featured\.desc,position\.asc,id\.asc/);
  assert.ok(!/consent|permission|edited_by|approved_by/.test(q), 'AC-12 no private fields asked for');
  ({ page } = publicPage('#/experiences', answer([], 0)));
  await tick(120);
  assert.match(page.document.getElementById('xp-all').textContent, /No client experiences are published yet/);
  ({ page } = publicPage('#/experiences', answer([], 0, false)));
  await tick(120);
  slot = page.document.getElementById('xp-all');
  assert.match(slot.textContent, /could not be loaded/);
  assert.equal(slot.querySelectorAll('.bl-case').length, 0);
  ok('#/experiences lists every published testimonial, with plain empty and failure states');

  // 5. Property scope line and the privacy notice
  const card = w.BLClients.item({ byline: 'A very long fixture name '.repeat(6), quote: 'Long '.repeat(120), state: 'published' });
  assert.match(card, /class="bl-case"/);
  ({ page } = publicPage('#/privacy', answer([], 0)));
  await tick(120);
  const priv = page.document.getElementById('page-view').textContent;
  assert.match(priv, /Client testimonials/);
  assert.match(priv, /withdraw consent at any time/);
  const slotP = page.document.createElement('section'); slotP.id = 'p-said'; slotP.dataset.project = 'p01'; slotP.hidden = true;
  page.document.body.appendChild(slotP);
  page.fetch = async url => answer([{ id: 'x', byline: 'Fixture P', quote: 'Fixture.', state: 'published', project_id: 'p01' }], 1)(String(url));
  await page.BLClients.prop(); await tick();
  assert.equal(slotP.hidden, false);
  assert.match(slotP.querySelector('.bl-scope').textContent, /did not develop or build this home and does not guarantee it/);
  ok('property section says Brickloop advised and did not build or guarantee the home; privacy notice covers testimonials');

  console.log('BL-029 console and public tests passed');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
