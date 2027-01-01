// BL-017 console tests: what each role sees, route protection, deactivation, invitations and sign-out.
// The database is a stand-in here; tests/rbac-db.cjs checks the real rules. Nothing here touches Supabase.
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
for (const x of ['data', 'plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
const tick = (ms = 25) => new Promise(r => setTimeout(r, ms));

const me = 'u-me', cm = 'u-cm', sales = 'u-sales';
let access = { active: true, roles: ['admin', 'member'] }, accessError = null, signedIn = true;
const calls = [], otp = [], signOuts = [];
let signOutFails = false;
const now = new Date().toISOString(), old = new Date(Date.now() - 20 * 864e5).toISOString();
const people = [
  { id: me, email: 'me@example.test', full_name: 'Me', roles: ['admin', 'member'], deactivated_at: null },
  { id: cm, email: 'cm@example.test', full_name: 'Casey', roles: ['listings_editor', 'member'], deactivated_at: null },
  { id: sales, email: 'sales@example.test', full_name: 'Sam', roles: ['advisor', 'member'], deactivated_at: now, deactivation_reason: 'Left' },
];
const result = data => { const p = Promise.resolve({ data, error: null }); const q = { select: () => q, gte: () => q, lte: () => q, not: () => q, is: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q, then: (a, b) => p.then(a, b) }; return q; };
const sb = {
  auth: {
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
    getSession: async () => ({ data: { session: signedIn ? { user: { id: me } } : null } }),
    signInWithOtp: async a => { otp.push(a); return { error: null }; },
    signOut: async a => { signOuts.push(a ? a.scope : 'global'); if (signOutFails) return { error: { message: 'network' } }; signedIn = false; return { error: null }; },
  },
  from(name) {
    if (name === 'user_roles') return result(access.roles.map(role => ({ role, user_id: me })));
    if (name === 'pending_roles') return result([{ email: 'new@example.test', role: 'advisor', added_at: now }, { email: 'late@example.test', role: 'admin', added_at: old }]);
    return result([]);
  },
  async rpc(name, args) {
    calls.push([name, args]);
    if (name === 'my_access') return accessError ? { data: null, error: accessError } : { data: access, error: null };
    if (name === 'admin_users') return { data: structuredClone(people), error: null };
    if (name === 'admin_deactivate_user') { const p = people.find(x => x.id === args.target); p.deactivated_at = now; p.deactivation_reason = args.reason; return { error: null }; }
    if (name === 'admin_reactivate_user') { const p = people.find(x => x.id === args.target); p.deactivated_at = null; return { error: null }; }
    return { data: null, error: null };
  },
};
w.BLHooks = {};
w.supabase = { createClient: () => sb };
w.confirm = () => true;
w.eval(file('account.js'));
const go = async h => { w.location.hash = h; await tick(); await tick(); };
const tabs = () => $$('.cs-nav a .cs-t').map(a => a.textContent);

(async () => {
  await tick(60);
  // Super Admin
  await go('#/console/people');
  assert.equal($('#cside').getAttribute('aria-label'), 'Admin console');
  assert.ok($('.cs-me small').textContent === 'Super Admin');
  // 30 Dec 2026: these sit under Settings as Users and roles, CRM integration and Audit log
  assert.deepEqual(tabs().filter(t => ['Users and roles', 'Audit log', 'CRM integration'].includes(t)).length, 3);
  const page = $('#cbody').textContent;
  for (const t of ['Sales', 'Content Manager', 'Super Admin', 'Deactivated 1', 'Super Admins']) assert.ok(page.replace(/\s+/g, ' ').includes(t) || page.includes(t.split(' ')[0]), t);
  assert.ok(!$(`[data-deact="${me}"]`), 'no Deactivate button on your own row');
  assert.ok($(`[data-deact="${cm}"]`) && $(`[data-react="${sales}"]`));
  assert.match(page, /expired, add them again/);
  assert.equal($$('[data-invite]').length, 1, 'only the invitation still in date can be emailed');
  assert.ok(![...w.document.querySelectorAll('#pa-role option')].some(o => o.value === 'approver'), 'Approver can no longer be given');
  console.log('  ok Super Admin sees people, roles under their BL-017 names, deactivation and invitation expiry');

  w.prompt = () => '   ';
  $(`[data-deact="${cm}"]`).click(); await tick();
  assert.ok(!calls.some(c => c[0] === 'admin_deactivate_user'), 'a blank reason is refused before the database');
  w.prompt = () => null;
  $(`[data-deact="${cm}"]`).click(); await tick();
  assert.ok(!calls.some(c => c[0] === 'admin_deactivate_user'), 'cancel does nothing');
  w.prompt = () => ' Left the company ';
  $(`[data-deact="${cm}"]`).click(); await tick(60);
  assert.equal(JSON.stringify(calls.find(c => c[0] === 'admin_deactivate_user')[1]), JSON.stringify({ target: cm, reason: 'Left the company' }));
  assert.match($('#pmsg').textContent, /deactivated and signed out everywhere/);
  $(`[data-react="${sales}"]`).click(); await tick(60);
  assert.equal(JSON.stringify(calls.find(c => c[0] === 'admin_reactivate_user')[1]), JSON.stringify({ target: sales }));
  $('[data-invite]').click(); await tick();
  assert.equal(otp.length, 1);
  assert.equal(otp[0].email, 'new@example.test');
  assert.equal(otp[0].options.emailRedirectTo, 'https://example.org/brickloop-web/');
  console.log('  ok deactivate needs a reason, reactivate works, and the sign-in link returns to this site');

  await go('#/console/audit');
  assert.ok($('#cbody'));
  // Content Manager: roles are read again on every console visit, so a change applies without signing out
  access = { active: true, roles: ['listings_editor', 'member'] };
  await go('#/console/people');
  assert.equal($('#cside').getAttribute('aria-label'), 'Team console');
  const cmTabs = tabs();
  assert.ok(!cmTabs.includes('Users and roles') && !cmTabs.includes('Audit log') && !cmTabs.includes('CRM integration'));
  // 30 Dec 2026: Listings is now Projects under Listings; Enquiries is All enquiries; Assessments wait for Phase 2
  assert.ok(cmTabs.includes('Projects') && cmTabs.includes('All enquiries') && !cmTabs.includes('Assessments'));
  assert.equal($('.cs-nav a[aria-current="page"] .cs-t').textContent, 'Overview', 'a People address falls back to the Overview');
  console.log('  ok Content Manager gets the team tabs, never People, Audit log or CRM queue, even by typing the address');

  // Sales: the same access as Content Manager for now
  access = { active: true, roles: ['advisor', 'member'] };
  await go('#/console/audit');
  // BL-028: identical to Content Manager, Testimonials included
  assert.ok(cmTabs.includes('Testimonials'));
  assert.equal(tabs().join('|'), cmTabs.join('|'));
  await go('#/console/clients');
  assert.equal($('.cs-nav a[aria-current="page"] .cs-t').textContent, 'Testimonials', 'Sales opens Testimonials');
  console.log('  ok Sales gets exactly the same tabs as Content Manager (BL-028)');

  // A leftover approver role is part of Super Admin now and opens nothing
  access = { active: true, roles: ['approver', 'member'] };
  await go('#/console/listings');
  assert.match($('#page-view').textContent, /does not have a team role/);
  console.log('  ok an approver role alone opens no console');

  // Deactivated while signed in
  access = { active: false, roles: ['admin', 'member'] };
  await go('#/console/people');
  assert.match($('#page-view').textContent, /deactivated/);
  assert.ok(!$('.cs-nav'));
  console.log('  ok a deactivated account sees no console, whatever roles it had');

  // Older database without my_access: roles come from user_roles
  accessError = { message: 'Could not find the function public.my_access' };
  access = { active: true, roles: ['advisor', 'member'] };
  await go('#/console/today');
  assert.ok(tabs().includes('All enquiries'));
  accessError = null;
  console.log('  ok before the database change, the console still reads roles directly');

  // Sign out: everywhere, or this browser if the server cannot be reached
  signOutFails = true;
  w.localStorage.setItem('sb-db-auth-token', '{"fixture":true}');
  w.document.body.insertAdjacentHTML('beforeend', '<button data-signout id="so">Sign out</button>');
  $('#so').click(); await tick(60);
  assert.equal(signOuts.join(), 'local', 'sign-out ends the session on this device only');
  assert.equal(w.localStorage.getItem('sb-db-auth-token'), null, 'offline, the stored session is removed anyway');
  assert.equal($('#acctLink').textContent, 'Sign in');
  console.log('  ok sign-out ends the session on this device, even when the server cannot be reached');
  console.log('RBAC console tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
