// QA fixes, 23 Dec 2026: the website forms (mobile or email, signed-in shortcut), the Today counts, the builder picker and
// the CRM sync run note. The database is a stand-in here; supabase/tests/qa_fixes_test.sql checks the real rules.
// Usage: node tests/qa-fixes-console.cjs   (needs jsdom; NODE_PATH may point at it). Nothing here touches Supabase.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true };
w.HTMLDialogElement.prototype.close = function () { this.open = false };
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public', consentVersion: '2026-12-23-v3' };
const sent = [];
w.fetch = async (url, init) => {
  if (String(url).endsWith('/rpc/submit_lead')) {
    const a = JSON.parse(init.body); sent.push({ a, auth: init.headers.Authorization || '' });
    return { ok: true, json: async () => 'BL-QA' + String(sent.length).padStart(4, '0') };
  }
  return { ok: true, json: async () => null };
};
for (const x of ['data', 'plates', 'stories-core', 'stories', 'review-core', 'lead', 'saved', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = (s, r = w.document) => r.querySelector(s), $$ = (s, r = w.document) => [...r.querySelectorAll(s)];
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));
const text = el => el.textContent.replace(/\s+/g, ' ');

// A stand-in database: who is signed in, their roles and profile, and what each count query asked for.
let session = null, roles = ['member'];
const profile = { full_name: 'Test Member', phone: '+919900011122' };
const asked = [];
const builders = [{ id: 'b1', name: 'Sample Developer One', name_key: 'sample developer one' }];
const projects = [{ id: 'p1', name: 'Test Home', developer: 'Sample Developer One', builder_id: 'b1', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
  listing_state: 'draft', is_sample: false, accepts_enquiries: true, eoi_open: false, sales_stage: 'under_construction', sources: ['https://example.org/source'],
  updated_at: '2026-12-23T00:00:00Z' }];
const writes = [];
const runNote = { at: new Date(Date.now() - 2 * 60000).toISOString(), configured: false, counts: {} };
const query = (name) => {
  const st = { name, cols: '', opts: null, filters: [] };
  let payload;
  const q = {
    select(cols, opts) { st.cols = cols; st.opts = opts; return q; },
    eq(k, v) { st.filters.push([k, v]); return q; }, in() { return q; }, is() { return q; }, not() { return q; }, gte() { return q; }, lte() { return q; },
    order() { return q; }, limit() { return q; }, or() { return q; },
    insert(row) { writes.push([name, 'insert', row]); payload = row; return q; },
    update(row) { writes.push([name, 'update', row]); payload = row; return q; },
    maybeSingle() { return q; }, single() { return q; },
    then(ok, bad) {
      if (st.opts && st.opts.head) asked.push([name, st.cols]);
      let res = { data: [], error: null, count: 0 };
      // The real database refuses a column the role cannot read; '*' on client_stories asks for such columns.
      if (st.opts && st.opts.head && name === 'client_stories' && st.cols === '*') res = { data: null, count: null, error: { message: 'permission denied for table client_stories', code: '42501' } };
      else if (st.opts && st.opts.head) res = { data: null, count: name === 'client_stories' ? 2 : 0, error: null };
      else if (name === 'user_roles') res = { data: roles.map(role => ({ role })), error: null };
      else if (name === 'profiles') res = { data: profile, error: null };
      else if (name === 'builders' && payload) res = { data: { id: 'b-new', name: payload.name, name_key: payload.name.toLowerCase() }, error: null };
      else if (name === 'builders') res = { data: builders, error: null };
      else if (name === 'projects' && payload) res = { data: { id: 'p1' }, error: null };
      else if (name === 'projects') res = { data: projects, error: null };
      else if (name === 'settings') res = { data: st.filters.some(f => f[1] === 'crm_sync_last_run') ? { value: runNote } : { value: 'on' }, error: null };
      return Promise.resolve(res).then(ok, bad);
    },
  };
  return q;
};
const subs = [];
const sb = {
  auth: {
    onAuthStateChange(cb) { subs.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session } }),
  },
  from: query,
  async rpc(name) { return name === 'my_access' ? { data: { active: true, roles }, error: null } : { data: null, error: null }; },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
w.confirm = () => true;
w.eval(file('account.js'));
const go = async h => { w.location.hash = h; await tick(); await tick(80); };
const fill = (fm, o) => { for (const [k, v] of Object.entries(o)) fm.elements[k].value = v; };
const submit = async fm => { fm.elements.consent.checked = true; fm.requestSubmit(); await tick(60); };

(async () => {
  await tick(80);
  // ---------- BL-QA-002 (Section 8 compact form): guests give a mobile or an email in one field ----------
  const contact = (fm, v) => { fm.elements.contact.value = v; fm.elements.contact.dispatchEvent(new w.Event('input', { bubbles: true })); };
  w.BLLead.open('price', {});
  let fm = $('dialog.lsheet form.lead');
  assert.ok(fm.elements.contact, 'one Mobile number or email field'); assert.match(text(fm), /Mobile number or email/);
  contact(fm, 'email.only@example.com');
  assert.match(text($('label.lcons', fm)), /contact me by email about my price sheet request/);
  console.log('  ok every enquiry form has one Mobile number or email field, and the consent names email when an email is given');

  await submit(fm);
  let a = sent.at(-1).a;
  assert.equal(a.phone, ''); assert.equal(a.details.email, 'email.only@example.com'); assert.equal(a.details.consent_version, '2026-12-23-v3');
  assert.equal(a.details.contact_channel, 'email'); assert.equal(a.details.call_opt_in, false);
  assert.match(text($('dialog.lsheet .lok')), /We’ll contact you by email at email.only@example.com/);
  console.log('  ok an email-only enquiry is sent and the thank-you says the reply comes by email');

  w.BLLead.open('callback', {}); fm = $('dialog.lsheet form.lead');
  contact(fm, '98450 11111'); await submit(fm);
  a = sent.at(-1).a; assert.equal(a.phone, '98450 11111'); assert.equal(a.details.email, undefined); assert.equal(a.details.contact_channel, 'whatsapp');
  console.log('  ok a mobile-only enquiry is sent, by WhatsApp unless a phone call is chosen');

  const before = sent.length;
  w.BLLead.open('callback', {}); fm = $('dialog.lsheet form.lead');
  contact(fm, ''); await submit(fm);
  assert.equal(sent.length, before); assert.match(text(fm), /Please add a mobile number or an email address/);
  contact(fm, 'not-an@email'); await submit(fm);
  assert.equal(sent.length, before); assert.match(text(fm), /Please check the email address/);
  console.log('  ok a form with no contact, or a wrong email, is not sent and says what to fix');

  // ---------- BL-QA-007: the privacy notice opens beside the form ----------
  w.BLLead.open('price', {}); fm = $('dialog.lsheet form.lead');
  fill(fm, { name: 'Keeps Typing', contact: '98450 44444' });
  const priv = $('a[href="#/privacy"]', fm);
  assert.equal(priv.target, '_blank'); assert.match(priv.rel, /noopener/); assert.match(text(priv), /opens in a new tab/);
  priv.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal($('dialog.lsheet').open, true); assert.equal(fm.elements.name.value, 'Keeps Typing'); assert.equal(fm.elements.contact.value, '98450 44444');
  $('dialog.lsheet').close();
  console.log('  ok the privacy notice link opens in a new tab and the form, with what was typed, stays open');

  // ---------- BL-QA-009: no internal review notes on public pages ----------
  for (const h of ['#/privacy', '#/work-with-us', '#/brief/second_opinion', '#/neighbourhoods', '#/contact']) {
    await go(h);
    assert.ok(!$('.draftnote'), h + ' shows a draft note');
    assert.doesNotMatch(text($('#page-view')), /before launch|for Brickloop to (review|approve)|Draft copy/i, h);
  }
  await go('#/privacy');
  assert.match(text($('#page-view')), /the mobile number or email address you give us/);
  assert.match(text($('#page-view')), /by WhatsApp, phone or email/);
  console.log('  ok no internal review notes on the privacy notice, Work with us, structured forms, areas or contact page; privacy covers email');

  // ---------- BL-QA-008: the commute calculator never shows a result for an invalid number ----------
  await go('#top'); await tick(60);
  const book = $('#lsBook');
  if (book && $('[data-ls="cta"]', book)) {
    const timeTab = $$('.ls-tab', book).find(t => /time/i.test(text(t)));
    if (timeTab) timeTab.click();
    $('#ls-p-time [data-ls="cta"]', book).click(); await tick(40);
    const pot = $('#ls-potential-n', book);
    assert.ok($('#ls-out .ls-find', book), 'result and button before');
    pot.value = '-10'; pot.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(20);
    assert.ok(!$('#ls-out .ls-find', book), 'button hidden while invalid');
    assert.doesNotMatch(text($('#ls-out', book)), /hours?/);
    assert.match(text($('#ls-out', book)), /Fix the highlighted number/);
    assert.equal(pot.getAttribute('aria-invalid'), 'true');
    await tick(800); assert.match(text($('#ls-say', book)), /Fix the highlighted number/);
    pot.value = '30'; pot.dispatchEvent(new w.Event('input', { bubbles: true })); await tick(20);
    assert.ok($('#ls-out .ls-find', book), 'button back once valid');
    pot.value = '-10'; pot.dispatchEvent(new w.Event('input', { bubbles: true }));
    pot.dispatchEvent(new w.Event('change', { bubbles: true })); await tick(20);
    assert.equal(pot.value, '30'); assert.ok($('#ls-out .ls-find', book), 'leaving the box restores the last good value and its result');
    console.log('  ok while a commute number is invalid the result and its button are hidden and announced; a valid number brings them back');
  } else console.log('  skip the lifestyle stories are not on this page copy');

  // ---------- BL-QA-002: signed in ----------
  w.sessionStorage.clear();
  session = { user: { id: 'u1', email: 'member@example.com' }, access_token: 'tok' };
  subs.forEach(cb => cb('SIGNED_IN', session)); await tick(120);
  w.BLLead.open('price', {}); fm = $('dialog.lsheet form.lead');
  assert.equal($('.lwho', fm).hidden, false); assert.equal($('.lme', fm).hidden, true);
  assert.match(text($('.lwho', fm)), /Contact: \+91•+1122/); assert.doesNotMatch(text(fm), /9900011122/);
  await submit(fm);
  a = sent.at(-1);
  assert.equal(a.a.phone, ''); assert.equal(a.a.details.email, undefined); assert.equal(a.auth, 'Bearer tok');
  console.log('  ok a signed-in visitor sees their contact masked and only ticks consent; the account fills the rest on the server');
  w.BLLead.open('callback', {}); fm = $('dialog.lsheet form.lead');
  $('.lwho button', fm).click();
  assert.equal($('.lme', fm).hidden, false); assert.equal(fm.elements.contact.required, true);
  console.log('  ok "Change" asks for another mobile or email');
  $('dialog.lsheet').close();
  await go('#/contact');
  let cf = $('#page-view form.lead');
  assert.equal($('.lwho', cf).hidden, false, 'contact page form folded for a signed-in visitor');
  await go('#top');
  cf = $('#homeLead form.lead');
  if (cf) { fill(cf, { contact: '' }); delete cf.dataset.acct; w.document.dispatchEvent(new w.CustomEvent('bl-session')); await tick(80); }
  if (cf) assert.equal($('.lwho', cf).hidden, false, 'homepage form folded');
  console.log('  ok the Contact page and the homepage form use the account contact too');

  // ---------- BL-QA-002: the structured Work with us forms ----------
  await go('#/brief/second_opinion');
  const bf = $('form.bform');
  if (bf) {
    assert.equal(bf.elements.mobile.required, true);
    $('#bf-ch', bf).value = 'email'; $('#bf-ch', bf).dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(bf.elements.mobile.required, false);
    assert.match(text(bf), /we reply to your sign-in email, member@example.com/);
    $('#bf-ch', bf).value = 'whatsapp'; $('#bf-ch', bf).dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(bf.elements.mobile.required, true);
    console.log('  ok on a structured form the mobile is required for a call or WhatsApp, and optional with Email (the sign-in email is used)');
  }

  // ---------- BL-QA-005: Today counts ----------
  roles = ['admin', 'member'];
  subs.forEach(cb => cb('SIGNED_OUT', null)); session = null; await tick(60);
  session = { user: { id: 'u-admin', email: 'admin@example.com' }, access_token: 'tok2' };
  subs.forEach(cb => cb('SIGNED_IN', session)); await tick(120);
  await go('#/console/today');
  assert.ok(asked.length > 5, 'counts were asked');
  assert.ok(!asked.some(([, c]) => c === '*'), 'no count asks for every column: ' + JSON.stringify(asked.filter(x => x[1] === '*')));
  assert.deepEqual(asked.find(([t]) => t === 'client_stories'), ['client_stories', 'id']);
  assert.doesNotMatch(text($('#page-view')), /could not be loaded/);
  const stories = $$('.ttile').find(t => /Testimonials to approve/.test(text(t)));
  assert.equal(text($('b', stories)), '2');
  console.log('  ok Today counts testimonials awaiting approval with an allowed column, and shows no load error');

  // ---------- BL-QA-001 / 003: run note in the CRM tab ----------
  await go('#/console/crm');
  assert.match(text($('#page-view')), /Last sync run/);
  assert.match(text($('#page-view')), /The CRM login is not set, so nothing can be sent/);
  console.log('  ok the CRM tab shows the last sync run and warns when the CRM login is not set');

  // ---------- BL-QA-006: builder picker ----------
  await go('#/console/listings');
  assert.ok($('[data-builders]'), 'Builders button');
  $('[data-edit="p1"]').click(); await tick(60);
  const dev = $('#lf-developer');
  assert.equal(dev.getAttribute('list'), 'lf-builders');
  assert.deepEqual($$('#lf-builders option').map(o => o.value), ['Sample Developer One']);
  dev.value = '  sample   developer ONE '; $('form.lform').requestSubmit(); await tick(80);
  let up = writes.filter(x => x[0] === 'projects').at(-1)[2];
  assert.equal(up.builder_id, 'b1'); assert.equal(up.developer, 'Sample Developer One');
  assert.ok(!writes.some(x => x[0] === 'builders'), 'no new builder for a different spelling');
  console.log('  ok the Developer field searches the builder list, and another spelling of a listed builder links to it');
  await go('#/console/listings');
  $('[data-edit="p1"]').click(); await tick(60);
  $('#lf-developer').value = 'New Builder Co'; $('form.lform').requestSubmit(); await tick(80);
  assert.equal(JSON.stringify(writes.filter(x => x[0] === 'builders').at(-1).slice(1)), JSON.stringify(['insert', { name: 'New Builder Co' }]));
  up = writes.filter(x => x[0] === 'projects').at(-1)[2];
  assert.equal(up.builder_id, 'b-new');
  console.log('  ok a new developer name is added to the builder list once, after a check, and the listing is linked to it');
  await go('#/console/listings');
  $('[data-builders]').click(); await tick(40);
  assert.match(text($('#cdetail')), /Builders/); assert.ok($('[data-ren]'), 'a Super Admin can rename');
  const addf = $('#cdetail [data-add]'); addf.elements.name.value = 'sample developer one'; addf.requestSubmit(); await tick(40);
  assert.match(text($('#cdetail')), /is already in the list/);
  console.log('  ok the Builders panel lists builders, refuses a duplicate name and lets a Super Admin rename');
  console.log('\nAll QA console checks passed');
})().catch(e => { console.error(e); process.exit(1); });
