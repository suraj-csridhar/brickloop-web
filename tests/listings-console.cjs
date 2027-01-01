// BL-019: listing management in the team console and on the public site, with a stand-in database (jsdom).
// Covers: state names, Super Admin only featuring and its position, the per-listing history,
// featured homes first on the public site, the Featured label, and the fallback for an older database.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0;
const ok = msg => { n++; console.log('  ok ' + msg); };

function page(config) {
  const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
  w.matchMedia = () => ({ matches: true, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.BL_CONFIG = config;
  return w;
}

async function consoleTests() {
  const w = page({ previewOnly: true, analytics: false });
  for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
  const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
  let role = 'listings_editor';
  const rows = [], saved = [];
  const audit = [
    { id: 3, at: '2026-12-19T10:03:00Z', actor: 'u1', action: 'update', table_name: 'projects', row_id: 'test-home',
      before: { name: 'Test Home', listing_state: 'draft', featured: false, featured_order: null }, after: { name: 'Test Home', listing_state: 'in_review', featured: false, featured_order: null } },
    { id: 2, at: '2026-12-19T10:02:00Z', actor: 'u1', action: 'update', table_name: 'projects', row_id: 'test-home',
      before: { name: 'Test Home', listing_state: 'draft', price_label: 'From ₹1 Cr', featured: false }, after: { name: 'Test Home', listing_state: 'draft', price_label: 'From ₹1.1 Cr', featured: false } },
    { id: 4, at: '2026-12-19T10:04:00Z', actor: 'u2', action: 'update', table_name: 'projects', row_id: 'test-home',
      before: { name: 'Test Home', listing_state: 'published', featured: false, featured_order: null }, after: { name: 'Test Home', listing_state: 'published', featured: true, featured_order: 2 } },
    { id: 5, at: '2026-12-19T10:05:00Z', actor: 'u1', action: 'insert', table_name: 'listing_media', row_id: 'm1',
      before: null, after: { project_id: 'test-home', kind: 'floor_plan', review_state: 'pending' } },
    { id: 6, at: '2026-12-19T10:06:00Z', actor: 'u1', action: 'update', table_name: 'projects', row_id: 'other',
      before: { name: 'Other', listing_state: 'draft' }, after: { name: 'Other', listing_state: 'in_review' } },
  ];
  let auditQuery = null;
  const sb = {
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: 'fixture' } } } }) },
    from(name) {
      const f = {};
      const q = {
        select() { return q; }, order() { return q; }, limit() { return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; }, 
        eq(k, v) { f[k] = v; return q; }, in(k, v) { f[k + ':in'] = v; return q; }, or(x) { f.or = x; return q; },
        insert(row) { const x = { updated_at: 1, featured: false, featured_order: null, ...row }; rows.push(x); saved.push(row); const done = Promise.resolve({ data: { id: x.id, updated_at: x.updated_at } }); return { select: () => ({ single: () => done }), then: (a, b) => Promise.resolve({}).then(a, b) }; },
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
          // QA 23 Dec: these checks predate the builder master, so the stand-in has no builders table (the old free-text Developer field).
          if (name === 'builders') out = { data: null, error: { message: 'relation "public.builders" does not exist' } };
          if (name === 'audit_log') {
            auditQuery = { ...f };
            const id = /row_id\.eq\.([a-z0-9-]+)/.exec(f.or || '')?.[1];
            out = { data: audit.filter(a => f['table_name:in'].includes(a.table_name) && (a.row_id === id || a.after?.project_id === id)).sort((a, b) => b.id - a.id) };
          }
          return Promise.resolve(out).then(res, rej);
        },
      };
      return q;
    },
    async rpc(name, args) {
      if (name === 'my_access') return { error: { message: 'Older database without my_access' } };
      if (name === 'admin_users') return { data: [{ id: 'u1', full_name: 'Content Manager' }, { id: 'u2', full_name: 'Super Admin' }] };
      if (name === 'transition_listing') {
        const r = rows.find(x => x.id === args.project);
        r.listing_state = args.new_state; r.updated_at++;
        if (args.new_state === 'delisted') { r.accepts_enquiries = false; r.featured = false; r.featured_order = null; }
        return {};
      }
      return { data: null };
    },
  };
  w.BLHooks = {};
  w.supabase = { createClient: () => sb };
  w.confirm = () => true;
  w.eval(file('account.js'));
  const act = async s => { assert.ok($(s), s); $(s).click(); await tick(); };
  const login = async next => {
    role = next;
    w.location.hash = '#/homes'; await tick();
    w.eval(file('account.js')); await tick();
    w.location.hash = '#/console/listings'; await tick();
  };
  const save = '.lform button[type=submit]:not([data-send])'; // Save as draft / Save changes (29 Dec: Save and send for approval sits beside it)

  await login('listings_editor');
  await act('[data-new]');
  assert.ok(!$('#lf-featured'), 'Content Manager sees no featured fields');
  for (const [k, v] of Object.entries({ name: 'Test Home', developer: 'Fixture', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment', sales_stage: 'under_construction', configuration: '2 and 3 BHK', price_label: 'From ₹1 Cr', possession: 'Dec 2028', sources: 'https://example.org/project', checked_on: new Date().toISOString().slice(0, 10) })) $('#lf-' + k).value = v;
  await act(save);
  assert.equal(rows[0].listing_state, 'draft');
  assert.ok(!('featured' in saved[0]), 'a Content Manager save never sends featured fields');
  assert.ok(!$('[data-hist]'), 'History is for a Super Admin');
  ok('a Content Manager creates a draft with no featured fields and no History button');

  await act('[data-st=in_review]');
  assert.match($('.ct tbody').textContent, /Under review/);
  assert.ok(!$('[data-st=published]'));
  ok('a listing sent for review reads "Under review" and a Content Manager has no Publish button');

  await login('advisor');
  assert.ok($('[data-new]'), 'Sales has the same listing access as a Content Manager today');
  assert.ok(!$('[data-hist]') && !$('[data-st=published]'));
  ok('Sales can add listings (same team access) but cannot publish or see History');

  await login('admin');
  await act('[data-st=published]');
  assert.equal(rows[0].listing_state, 'published');
  await act('[data-edit]');
  assert.ok($('#lf-featured'), 'Super Admin sees featured fields');
  $('#lf-featured').checked = true; $('#lf-featured_order').value = '0';
  await act(save);
  assert.match($('.lform .done').textContent, /1 to 999/);
  $('#lf-featured_order').value = '2';
  await act(save);
  assert.equal(rows[0].featured, true); assert.equal(rows[0].featured_order, 2);
  assert.match($('.ct tbody').textContent, /Featured · position 2/);
  await act('[data-edit]');
  $('#lf-featured').checked = false;
  await act(save);
  assert.equal(rows[0].featured, false); assert.equal(rows[0].featured_order, null);
  ok('a Super Admin features a listing with a position, is stopped on a bad position, and can unfeature it');

  await act('[data-hist]');
  assert.equal(JSON.stringify(auditQuery['table_name:in']), JSON.stringify(['projects', 'project_changes', 'listing_media', 'project_notes']));
  assert.match(auditQuery.or, /row_id\.eq\.test-home/);
  const hist = $('#cdetail').textContent;
  assert.match(hist, /History of Test Home/);
  assert.match(hist, /featured at position 2/);
  assert.match(hist, /Draft to Under review/);
  assert.match(hist, /edited \(price range or starting price\)/);
  assert.match(hist, /Listing media: Floor plan added/);
  assert.match(hist, /Super Admin/);
  assert.doesNotMatch(hist, /Other/);
  ok("History shows one listing's state changes, edits by field, featuring and media, with who did each");

  w.prompt = () => 'Sold out';
  rows[0].featured = true; rows[0].featured_order = 1;
  await login('admin');
  await act('[data-st=delisted]');
  assert.equal(rows[0].listing_state, 'delisted');
  assert.doesNotMatch($('.ct tbody').textContent, /Featured ·/);
  assert.ok(!$('[data-edit]') && !$('[data-media]'), 'a delisted listing is not edited until restored');
  await act('[data-st=draft]');
  assert.equal(rows[0].listing_state, 'draft');
  ok('delisting takes a listing off the featured list; it restores as a draft');

  // The Featured label on the public cards
  w.close();
  const v = page({ previewOnly: true, analytics: false });
  for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead']) v.eval(file(x + '.js'));
  v.BL.listings[1].featured = true;
  for (const x of ['app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) v.eval(file(x + '.js'));
  v.location.hash = '#/homes'; await tick();
  const cards = [...v.document.querySelectorAll('#page-view .card, #page-view .hrow, #page-view article')];
  const featuredCard = cards.find(c => c.textContent.includes(v.BL.listings[1].name));
  // 30 Dec 2026 listing simplification: cards carry no Featured badge; featured homes are simply listed first.
  assert.ok(featuredCard && !/Featured/.test(featuredCard.textContent), 'the featured home has no badge');
  assert.ok(cards.every(c => !/Featured/.test(c.textContent)), 'no card carries a Featured badge');
  ok('on Homes, cards carry no Featured badge (30 Dec simplification)');
  v.close();
}

async function bootTests() {
  for (const older of [false, true]) {
    const w = page({ url: 'https://db.example', key: 'pk', analytics: false });
    w.eval(file('data.js'));
    const asked = [];
    w.fetch = async url => {
      if (url.includes('/homepage_collections?')) return { ok: true, status: 200, json: async () => [] }; // 1 Jan 2027: collection names, not counted
      asked.push(url);
      if (older && url.includes('featured')) return { ok: false, status: 400, json: async () => ({}) };
      const rows = [
        { id: 'r2', name: 'Featured second', is_sample: false, featured: true, featured_order: 2, home_type: 'apartment', sales_stage: 'ready_to_move' },
        { id: 'r1', name: 'Featured first', is_sample: false, featured: true, featured_order: 1, home_type: 'villa', sales_stage: 'under_construction' },
        { id: 'r3', name: 'Not featured', is_sample: false, home_type: 'plot', sales_stage: 'new_launch' },
      ];
      return { ok: true, status: 200, json: async () => (older ? rows.map(({ featured, featured_order, ...r }) => r) : rows) };
    };
    w.eval(file('boot.js'));
    await tick(50);
    if (!older) {
      assert.match(asked[0], /listing_state=eq\.published/);
      assert.match(asked[0], /order=featured\.desc,featured_order\.asc\.nullslast,created_at\.asc/);
      assert.equal(asked.length, 1);
      assert.equal(JSON.stringify(w.BL.listings.map(l => l.featured)), '[true,true,false]');
      ok('the public site asks for published homes only, featured first in position order, and marks them');
    } else {
      // Newest query (1 Jan 2027 defect resolution), then 1 Jan collections, then 30 Dec development and strengths, then
      // Selection notes and BL-020 detail, then without the notes, then featured without detail, then no featured columns
      assert.equal(asked.length, 7);
      assert.match(asked[0], /possession_status/);
      assert.doesNotMatch(asked[6], /featured/);
      assert.match(asked[6], /order=created_at\.asc/);
      assert.equal(w.BL.source, 'live');
      assert.equal(JSON.stringify(w.BL.listings.map(l => l.featured)), '[false,false,false]');
      ok('before the database change, the site falls back to its earlier order and still lists homes');
    }
    w.close();
  }
}

(async () => {
  await consoleTests();
  await bootTests();
  console.log(`Listing console and public site tests passed (${n})`);
})().catch(e => { console.error(e); process.exitCode = 1; });
