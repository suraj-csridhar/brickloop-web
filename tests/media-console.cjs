// BL-018 console and public-page tests: upload by category, approval, order, cover, removal, who sees the tools,
// and that only approved files reach the listing page. The database here is a stand-in that behaves like the
// listing_media trigger; tests/media-db.cjs checks the real rules. Nothing here touches Supabase.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true };
w.HTMLDialogElement.prototype.close = function () { this.open = false };
// Image handling stand-ins: jsdom has no canvas. Sizes follow the real code's arithmetic.
w.createImageBitmap = async () => ({ width: 4000, height: 3000, close() {} });
w.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
w.HTMLCanvasElement.prototype.toBlob = function (cb, type) { cb(new w.Blob(['x'.repeat(this.width)], { type })); };
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public' };
for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (f()) return; await tick(10); } assert.fail('Timed out: ' + what); };

const me = 'u-me';
let roles = ['admin', 'member'];
const boss = () => roles.includes('admin');
const calls = [], uploads = [], removed = [];
const projects = [{ id: 'p01', name: 'Sample One', listing_state: 'published', is_sample: true, locality: 'Hebbal', micro_market: 'North', updated_at: new Date().toISOString() }];
let media = [], seq = 0;
const stamp = row => boss() ? { review_state: 'approved', reviewed_by: me } : { review_state: 'pending', reviewed_by: null };
const CONTENT = ['kind', 'path', 'thumb_path', 'caption', 'file_name'];

function table(name) {
  const st = { op: 'select', filters: [], row: null, back: false };
  const rowsOf = () => name === 'listing_media' ? media : name === 'projects' ? projects : name === 'user_roles' ? roles.map(role => ({ role, user_id: me })) : [];
  const match = r => st.filters.every(([k, v]) => r[k] === v);
  const run = () => {
    calls.push([name, st.op, st.row, st.filters]);
    if (name !== 'listing_media') return { data: st.op === 'select' ? rowsOf().filter(match) : null, error: null };
    if (st.op === 'insert') { const r = { id: 'm' + ++seq, position: 0, caption: null, review_note: null, ...st.row, ...stamp() }; media.push(r); return { data: null, error: null }; }
    if (st.op === 'update') {
      media.filter(match).forEach(r => { const touched = CONTENT.some(k => k in st.row && st.row[k] !== r[k]); Object.assign(r, st.row); if (touched) Object.assign(r, stamp(), { review_note: null }); });
      return { data: null, error: null };
    }
    if (st.op === 'delete') { const gone = media.filter(match); media = media.filter(r => !match(r)); return { data: gone.map(r => ({ id: r.id })), error: null }; }
    return { data: media.filter(match).map(r => ({ ...r })), error: null };
  };
  const q = {
    select() { if (st.op !== 'select') st.back = true; return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; }, 
    eq(k, v) { st.filters.push([k, v]); return q; }, in() { return q; }, order() { return q; }, limit() { return q; },
    insert(row) { st.op = 'insert'; st.row = row; return q; }, update(row) { st.op = 'update'; st.row = row; return q; }, delete() { st.op = 'delete'; return q; },
    maybeSingle() { return q; },
    then(a, b) { return Promise.resolve(run()).then(a, b); },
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
    upload: async (path, blob, opt) => { uploads.push({ bucket, path, type: opt.contentType, size: blob.size }); return { error: null }; },
    remove: async paths => { removed.push(...paths.map(p => bucket + '/' + p)); return { error: null }; },
  }) },
  async rpc(name, args) {
    calls.push(['rpc', name, args]);
    if (name === 'my_access') return { data: { active: true, roles }, error: null };
    if (name === 'review_listing_media') {
      if (!boss()) return { data: null, error: { message: 'only a Super Admin can approve or reject media' } };
      media.filter(r => args.ids.includes(r.id)).forEach(r => Object.assign(r, { review_state: args.approve ? 'approved' : 'rejected', review_note: args.approve ? null : args.note }));
      return { data: args.ids.length, error: null };
    }
    if (name === 'reorder_listing_photos') { args.ids.forEach((id, i) => { const r = media.find(x => x.id === id); if (r) r.position = i; }); return { error: null }; }
    return { data: null, error: null };
  },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
w.confirm = () => true;
w.eval(file('account.js'));
const go = async h => { if (w.location.hash === h) { w.location.hash = '#/console/today'; await tick(); } w.location.hash = h; await tick(); await tick(); };
const pick = (files, kind) => {
  $('#mkind').value = kind;
  const input = $('#mphotos');
  Object.defineProperty(input, 'files', { value: files.map(n => new w.File(['img'], n, { type: 'image/jpeg' })), configurable: true });
  input.dispatchEvent(new w.Event('change'));
};
const status = () => $('.media .done').textContent;
const openMedia = async () => { $('[data-media="p01"]').click(); await until(() => $('.media'), 'media panel'); };

(async () => {
  await tick(60);

  // BL-028: Sales has the same media tools as Content Manager
  roles = ['advisor', 'member'];
  await go('#/console/listings');
  await until(() => $('.ct'), 'listings table');
  assert.ok($('[data-media]'), 'Sales has the Photos and media button');
  console.log('  ok Sales opens media management like a Content Manager (BL-028)');

  // Content Manager uploads renders and a floor plan; they wait for approval
  roles = ['listings_editor', 'member'];
  await go('#/console/listings');
  await until(() => $('[data-media="p01"]'), 'media button');
  await openMedia();
  assert.match($('.media').textContent, /wait for a Super Admin/);
  assert.deepEqual($$('#mkind option').map(o => o.textContent), ['Actual photo', 'Developer render', 'Brickloop render', 'Floor plan']);
  pick(['tower.jpg', 'lobby.jpg'], 'render');
  await until(() => /2 added, waiting for approval/.test(status()), 'render upload');
  assert.equal(media.length, 2);
  assert.ok(media.every(r => r.kind === 'render' && r.review_state === 'pending' && r.path.startsWith('p01/') && r.thumb_path.endsWith('-s.webp')));
  assert.deepEqual(media.map(r => r.file_name), ['tower.jpg', 'lobby.jpg']);
  const big = uploads.filter(u => !u.path.includes('-s.'));
  assert.ok(big.every(u => u.bucket === 'listing-images' && u.type === 'image/webp' && u.size === 1600), 'renders resized to 1600 px');
  assert.ok(uploads.filter(u => u.path.includes('-s.')).every(u => u.size === 640), 'thumbnails at 640 px');
  pick(['plan.png'], 'floor_plan');
  await until(() => /1 added/.test(status()), 'plan upload');
  assert.equal(uploads.filter(u => !u.path.includes('-s.')).pop().size, 2400, 'floor plans keep 2400 px so labels stay readable');
  assert.equal($$('.mlist li').length, 3);
  assert.equal($$('.mrev.pending').length, 3);
  assert.ok(!$('[data-ok]') && !$('[data-okall]'), 'a Content Manager sees no Approve button');
  assert.ok(!$('.mcov'), 'nothing is the cover until something is approved');
  console.log('  ok Content Manager uploads renders and floor plans, resized, waiting for approval');

  // Order and cover
  const [r1, r2] = media;
  $$('.mlist li')[1].querySelector('[data-cover]').click();
  await until(() => /becomes the cover once approved/.test(status()), 'cover');
  assert.equal(JSON.stringify(calls.filter(c => c[1] === 'reorder_listing_photos').pop()[2].ids.slice(0, 2)), JSON.stringify([r2.id, r1.id]));
  assert.ok(!$$('.mlist li')[2].querySelector('[data-cover]'), 'a floor plan cannot be the cover');
  $$('.mlist li')[0].querySelector('[data-mv="1"]').click();
  await until(() => /Order saved/.test(status()), 'move');
  assert.equal(media.find(r => r.id === r1.id).position, 0);
  console.log('  ok order and cover use one order for every image, floor plans never the cover');

  // Category change and caption
  const sel = $(`#mk-${r1.id}`); sel.value = 'photo'; sel.dispatchEvent(new w.Event('change'));
  await until(() => /Marked as actual photo/.test(status()), 'kind change');
  assert.equal(media.find(r => r.id === r1.id).kind, 'photo');
  const cap = $(`li[data-id="${r2.id}"] [data-cap]`); cap.value = ' Clubhouse at dusk '; cap.dispatchEvent(new w.Event('change'));
  await until(() => /Caption saved. It waits/.test(status()), 'caption');
  assert.equal(media.find(r => r.id === r2.id).caption, 'Clubhouse at dusk');
  console.log('  ok type and caption can be changed, and wait for approval');

  // Remove takes the file and its thumbnail out of storage
  const plan = media.find(r => r.kind === 'floor_plan');
  $(`li[data-id="${plan.id}"] [data-rm]`).click();
  await until(() => /Removed/.test(status()), 'remove');
  assert.ok(!media.includes(plan));
  assert.deepEqual(removed.slice(-2), ['listing-images/' + plan.path, 'listing-images/' + plan.thumb_path]);
  pick(['plan2.png'], 'floor_plan');
  await until(() => $$('.mlist li').length === 3, 'second plan');
  console.log('  ok remove deletes the record and both files');

  // Nothing waiting reaches the public page
  let l = w.BLUI.byId('p01');
  assert.equal(l.photos.length, 0);
  assert.equal(l.plans.length, 0);
  console.log('  ok files waiting for approval never show on the listing');

  // Super Admin sees the queue and approves; a rejection needs a reason
  roles = ['admin', 'member'];
  // 30 Dec 2026: what waits for approval is on Listings → Media (it was a panel above the listings list)
  await go('#/console/media');
  await until(() => /3 files waiting for your approval/.test($('#cbody').textContent), 'admin queue');
  assert.match($('[data-media="p01"]').closest('tr').textContent, /3 to approve/);
  await openMedia();
  assert.match($('.mqueue').textContent, /3 files are waiting/);
  const plan2 = media.find(r => r.kind === 'floor_plan');
  w.prompt = () => '  ';
  $(`li[data-id="${plan2.id}"] [data-no]`).click(); await tick();
  assert.match(status(), /reason is needed/);
  assert.ok(!calls.some(c => c[1] === 'review_listing_media'), 'blank reason stops before the database');
  w.prompt = () => 'Plan is for the other tower';
  $(`li[data-id="${plan2.id}"] [data-no]`).click();
  await until(() => /Not approved/.test(status()), 'reject');
  assert.match($('.mnote').textContent, /other tower/);
  $('[data-okall]').click();
  await until(() => /2 approved/.test(status()), 'approve all');
  assert.equal(JSON.stringify(calls.filter(c => c[1] === 'review_listing_media').pop()[2]), JSON.stringify({ ids: [r1.id, r2.id], approve: true, note: null }));
  assert.equal($('.mcov').closest('li').dataset.id, r1.id, 'first approved photo or render is the cover');
  console.log('  ok Super Admin approves all at once, rejects with a reason, and the cover appears');

  // Super Admin's own upload is approved at once
  pick(['site-visit.jpg'], 'photo');
  await until(() => /^1 added\./.test(status()), 'admin upload');
  assert.equal(media[media.length - 1].review_state, 'approved');
  console.log("  ok a Super Admin's own upload is approved straight away");

  // Public page: approved only, renders labelled, floor plans not shown when rejected
  l = w.BLUI.byId('p01');
  assert.equal(JSON.stringify(l.photos.map(p => p.render)), JSON.stringify([false, true, false]));
  assert.equal(l.plans.length, 0, 'rejected floor plan stays off the page');
  await go('#home/p01');
  await until(() => $('#prop-view .xg'), 'property page');
  assert.equal($$('#prop-view .xg .mtag').length, 1, 'the render tile is labelled');
  assert.match($('#prop-view .xg-all').textContent, /See all 3 images/);
  assert.ok(!$('#prop-view .xplans'));
  media.find(r => r.kind === 'floor_plan').review_state = 'approved';
  w.BLUI.withMedia(Object.assign(l, { media })); w.BLUI.redraw();
  await go('#top'); await go('#home/p01');
  await until(() => $('#prop-view .xplans'), 'floor plans');
  $('#prop-view [data-fp="0"]').click(); await tick();
  assert.match($('.lbox figcaption').textContent, /^Floor plan/);
  $('.lbox [data-lb="0"]').click();
  $('#prop-view [data-ph="1"]').click(); await tick();
  assert.match($('.lbox figcaption').textContent, /^Developer render: Clubhouse at dusk/);
  $('.lbox [data-lb="0"]').click();
  console.log('  ok the listing shows approved images only, labels renders, and opens floor plans full screen');

  // 1 Jan 2027: a Brickloop render is its own category and is labelled as Brickloop's on the page
  await go('#/console/listings');
  await until(() => $('[data-media="p01"]'), 'media button');
  await openMedia();
  pick(['brickloop-view.jpg'], 'brickloop_render');
  await until(() => /^1 added\./.test(status()), 'Brickloop render upload');
  const br = media[media.length - 1];
  assert.equal(br.kind, 'brickloop_render');
  assert.equal($(`.mlist li[data-id="${br.id}"] .mkind`).textContent, 'Brickloop render');
  l = w.BLUI.byId('p01');
  const bp = l.photos.find(p => p.kind === 'brickloop_render');
  assert.ok(bp && bp.render && bp.label === 'Brickloop render', 'a Brickloop render is a labelled render on the page');
  console.log('  ok a Brickloop render uploads as its own category and is labelled "Brickloop render" on the listing');

  console.log('Media console tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
