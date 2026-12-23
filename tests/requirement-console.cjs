// BL-024 console tests: a requirement in the Enquiries tab, named in plain words, with where it came from, and the CSV.
// The database is a stand-in here; tests/requirement-capture-db.cjs checks the real rules. Nothing here touches Supabase.
// The client below is test data, not a real person.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true };
w.HTMLDialogElement.prototype.close = function () { this.open = false };
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public' };
for (const x of ['data', 'plates', 'stories-core', 'stories', 'review-core', 'lead', 'saved', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));

const me = 'u-me';
let roles = ['admin', 'member'];
const now = new Date().toISOString();
const INBOX = [
  { id: 'b1', ref: 'BL-TEST0001', item: 'brief', kind: 'general_enquiry', project_id: null, project_name: null, source: 'website: shortlist', status: 'received',
    contact_channel: 'whatsapp', contact_time: null, assigned_advisor: null, user_id: null, full_name: 'Test Buyer', phone: '+919845012345',
    payload: { intent: 'shortlist', message: 'Near a good school.', page: '#top', call_opt_in: true, email: 'test.buyer@example.com', purpose: 'investment',
      locations: ['Hebbal', 'North Bengaluru'], property_type: 'Apartment, Villa', configuration: '3 BHK', budget: '₹2 to 4 Cr', timeline: 'Within 6 months',
      attribution: { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'dec-north', referrer: 'https://www.instagram.com/', landing_page: '/brickloop-web/' } },
    created_at: now, updated_at: now },
  { id: 'b2', ref: 'BL-TEST0002', item: 'brief', kind: 'general_enquiry', project_id: 'p1', project_name: 'Test Home', source: 'website: callback', status: 'received',
    contact_channel: 'phone', contact_time: 'Morning', assigned_advisor: null, user_id: null, full_name: 'Test Caller', phone: '+919845000000',
    payload: { intent: 'callback', message: 'Please call me back.', page: '#home/p1', call_opt_in: true }, created_at: now, updated_at: now },
];
const result = data => { const p = Promise.resolve({ data, error: null }); const q = { select: () => q, gte: () => q, lte: () => q, not: () => q, is: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q, then: (a, b) => p.then(a, b) }; return q; };
const sb = {
  auth: {
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session: { user: { id: me } } } }),
  },
  from(name) {
    if (name === 'user_roles') return result(roles.map(role => ({ role, user_id: me })));
    if (name === 'advisor_inbox') return result(roles.includes('admin') ? INBOX : []);
    return result([]);
  },
  async rpc(name) {
    if (name === 'my_access') return { data: { active: true, roles }, error: null };
    return { data: null, error: null };
  },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
let blob = null;
w.URL.createObjectURL = b => { blob = b; return 'blob:test'; };
w.URL.revokeObjectURL = () => {};
w.eval(file('account.js'));
const go = async h => { w.location.hash = h; await tick(); await tick(60); };
const text = el => el.textContent.replace(/\s+/g, ' ');

(async () => {
  await tick(60);
  await go('#/console/enquiries');
  const kinds = $$('table.ct tbody tr td:nth-child(2)').map(text);
  assert.deepEqual(kinds, ['Requirements', 'Call back']);
  console.log('  ok a website requirement is listed as Requirements beside the other enquiries');

  $('[data-open="b1"]').click(); await tick(60);
  const panel = $('#cdetail');
  const kv = Object.fromEntries($$('#cdetail dl.kv > div').map(d => [text(d.querySelector('dt')), text(d.querySelector('dd'))]));
  assert.equal(kv['Buying for'], 'As an investment');
  assert.equal(kv['Preferred areas'], 'Hebbal, North Bengaluru');
  assert.equal(kv['Property type'], 'Apartment, Villa');
  assert.equal(kv.Configuration, '3 BHK');
  assert.equal(kv['Plans to buy'], 'Within 6 months');
  assert.equal(kv.Email, 'test.buyer@example.com');
  assert.equal(kv.Request, 'Requirements');
  assert.equal(kv['Calls allowed'], 'Yes');
  assert.equal(kv.Campaign, 'dec-north'); assert.equal(kv['Campaign source'], 'instagram'); assert.equal(kv['Came from'], 'https://www.instagram.com/');
  assert.match(text(panel), /Where this enquiry came from/);
  assert.doesNotMatch(text(panel), /\[object Object\]|attribution|utm_/);
  console.log('  ok the requirement opens with every answer in plain words and a separate "Where this enquiry came from" list');

  $('[data-open="b2"]').click(); await tick(60);
  assert.doesNotMatch(text($('#cdetail')), /Where this enquiry came from/);
  console.log('  ok an enquiry with no campaign shows no source list');

  $('[data-csv]').click(); await tick();
  const csv = await blob.text();
  const lines = csv.replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(lines[0], '"Ref","Kind","Home","Client","Mobile","Email","Status","Advisor","Source","Campaign","Received"');
  assert.match(lines[1], /^"BL-TEST0001","Requirements","","Test Buyer","'?\+919845012345","test.buyer@example.com","[^"]+","","website: shortlist","instagram \/ paid_social \/ dec-north",/);
  console.log('  ok the Super Admin CSV adds the email and the campaign');

  const s = $('[data-s]'); assert.match(s.dataset.s, /test\.buyer@example\.com/);
  console.log('  ok the enquiry search also finds a request by email');

  roles = ['advisor', 'member'];
  await go('#/console/today'); await go('#/console/enquiries');
  assert.match(text($('#cbody')), /Enquiries assigned to you/);
  assert.ok(!$('[data-csv]'), 'Sales has no CSV download');
  assert.ok(!$('[data-open="b1"]'), 'an unassigned requirement is not shown to Sales');
  console.log('  ok Sales sees only enquiries assigned to them, with no CSV');
  console.log('ALL PASSED');
})().catch(e => { console.error('FAILED', e); process.exitCode = 1; });
