// Sections 7 to 10 (23 Dec 2026), in jsdom with the bundled sample listings. Enquiries go to a stand-in (BLDemoLead);
// accounts, saved homes and Decision Notes use in-memory stand-ins. Nothing reaches Supabase or the CRM.
// Usage: node tests/sections7-10-ui.cjs   (needs jsdom; NODE_PATH may point at it)
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = name => fs.readFileSync(name, 'utf8');
const LOAD = ['nav', 'data', 'plates', 'stories-core', 'stories', 'review-core', 'lead', 'saved', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients'];

function site(opts = {}) {
  const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/' + (opts.hash || ''), pretendToBeVisual: true, runScripts: 'outside-only' });
  w.matchMedia = q => ({ matches: /min-width: 901px/.test(q), addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
  w.requestAnimationFrame = f => setTimeout(f, 0);
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.print = () => { w.__printed = (w.__printed || 0) + 1; };
  w.BL_CONFIG = { previewOnly: true, analytics: false };
  if (opts.before) opts.before(w);
  for (const x of LOAD) w.eval(file(x + '.js'));
  return w;
}
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

(async () => {
  const sent = [];
  let failNext = 0, slow = 0;
  const w = site({ before: w => { w.BLDemoLead = async a => { if (slow) await tick(slow); if (failNext) { failNext--; throw new Error('status 503'); } sent.push(JSON.parse(JSON.stringify(a))); return 'BL-T' + String(sent.length).padStart(4, '0'); }; } });
  const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
  const route = h => new Promise(res => { if (w.location.hash === h) return res(); w.addEventListener('hashchange', () => setTimeout(res, 5), { once: true }); w.location.hash = h; });
  const submit = fm => fm.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  const change = el => el.dispatchEvent(new w.Event('change', { bubbles: true }));
  const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const L = w.BL.listings;

  /* ================= 7 · One review journey ================= */
  await route('#/yes-test');
  const yt = $('#yt');
  assert.match($('legend', yt).textContent, /What are you deciding today\?/);
  assert.deepEqual($$('input[name="ytDecision"]', yt).map(i => i.value), ['visit', 'negotiate', 'pay']);
  assert.ok($('[data-start="quick"]', yt) && /All 32 checks/.test($('[data-start="all"]', yt).textContent), 'three quick checks first, all 32 on demand');
  assert.match(yt.textContent, /No account needed/);
  // An outside project, anonymously
  assert.equal($('#ytHome').value, ''); assert.equal($('.ytout').hidden, false);
  typeIn($('#ytOutside'), 'Lakeview Towers');
  const pay = $('input[name="ytDecision"][value="pay"]'); pay.checked = true; change(pay);
  $('[data-start="quick"]', yt).click();
  assert.match(yt.textContent, /Lakeview Towers \(outside our selection\)/);
  assert.equal(d.activeElement, $('h2', yt), 'focus moves to the question');
  // A serious Red despite strong preferences: registration (a gate check) answered No, the rest Yes
  const order = []; for (let i = 0; i < 3; i++) { order.push($('h2', yt).textContent); $(`[data-yt="${i === 0 ? 'no' : 'yes'}"]`, yt).click(); }
  assert.match(order[0], /seller, the promoter and the K-RERA phase/);
  assert.match($('.ytlead', yt).textContent, /Settle this first/);
  assert.ok($('.ytlead.serious', yt), 'the gate No is marked serious');
  assert.match(yt.textContent, /stops a payment on its own, however well the rest of the home fits you/);
  assert.match($$('.ytready', yt)[1].textContent, /Do not pay yet/); assert.match($$('.ytready', yt)[0].textContent, /Not ready to visit/);
  assert.match(yt.textContent, /From your answers, not checked by Brickloop/);
  assert.doesNotMatch(yt.textContent, /verified|Verified/);
  ok('the YES Test leads with the decision, offers three quick checks (all 32 on demand), works for an outside project without an account, and puts a gate No first with payment stopped');

  // Incomplete evidence: Continue shows how many are left; unanswered never counts as done
  assert.match($('[data-continue]', yt).textContent, /29 left/);
  assert.match($$('.ytready', yt)[0].textContent, /not answered/);
  ok('incomplete answers show as not answered, never as done');

  // Ask for a second opinion: see what would be shared; nothing goes without the box
  $('[data-ytshare]', yt).click();
  const share = $('#ytShare');
  assert.match(share.textContent, /What we would share/); assert.match(share.textContent, /Lakeview Towers/); assert.match(share.textContent, /Promoter, phase, K-RERA: No/);
  assert.equal($('#ytShareOk').checked, false);
  $('[data-ytsend]').click();
  let dlg = $('.lsheet'), fm = $('form.lead', dlg);
  assert.ok(dlg.open); assert.ok(!fm.elements.includeChecks, 'without the box, no answers are offered to the request');
  assert.equal($('input[name="help"]:checked', fm).value, 'review');
  assert.equal(fm.elements.homes.value, 'Lakeview Towers', 'the outside project is carried over, so nothing is typed twice');
  assert.match($('.lso', fm).textContent, /What you receive/); assert.match($('.lso', fm).textContent, /Fee:/);
  dlg.close();
  $('#ytShareOk').checked = true; $('[data-ytsend]').click();
  fm = $('form.lead', dlg);
  assert.equal(fm.elements.includeChecks.checked, true); assert.match(fm.textContent, /YES Test \(self-reported\)/);
  typeIn(fm.elements.contact, '98450 70001'); fm.elements.consent.checked = true; submit(fm); await tick(15);
  let a = sent.at(-1);
  assert.equal(a.intent, 'second_opinion'); assert.equal(a.details.help, 'review'); assert.match(a.message, /YES Test \(self-reported\)/); assert.equal(a.details.home, 'Lakeview Towers');
  dlg.close();
  // Unshared answers stay in this tab
  assert.ok(JSON.parse(w.sessionStorage.getItem('brickloop-yes-32')).answers['6'] === 'no');
  ok('Ask for a second opinion shows what would be shared; answers go only after the box is ticked; the request carries the project without retyping; unshared answers stay in this tab');

  // The Decision Note example: action, trade-off and reversal first; the rest on demand; labelled as an example
  await route('#/decision-note');
  const pv = $('#page-view');
  assert.match($('.dn-lead', pv).textContent, /What we recommend.*The trade-off.*What would change this/s);
  assert.deepEqual($$('.dn-more summary', pv).map(s => s.textContent), ['Evidence', 'Reviewer', 'Fees', 'Scope', 'Review date']);
  assert.ok($$('.dn-more', pv).every(x => !x.open), 'evidence and the rest open on demand');
  assert.match(pv.textContent, /Fictional example · not a client record/);
  $('[data-print-note]', pv).click();
  assert.equal(w.__printed, 1); assert.ok($$('.dn-more', pv).every(x => x.open), 'print opens every part first');
  ok('the Decision Note opens with the action, trade-off and what would change it, reveals evidence, reviewer, fees, scope and review date on demand, prints whole, and is labelled as an example');

  /* ---------- The owner's Decision Note: revised quote, stale, serious Red, private ---------- */
  const pid = L[0].id;
  const notes = {
    n1: { o: { id: 'n1', brief_id: 'b1', state: 'shared', shared_at: '2026-12-10T10:00:00Z', summary: 'Hold for now.', decisive_tradeoffs: 'Closer to school, but the title is not clear.', inputs: {} },
      homes: [{ id: 'h1', opinion_id: 'n1', project_id: pid, assessment_id: 'as1', assessment_version_id: 'v1', scope_kind: 'phase', position: 1, decisive_tradeoff: '', next_verification: 'Get the lawyer’s opinion.' }],
      recs: [{ id: 'r1', home_id: 'h1', kind: 'hold_before_paying', action: 'Pay nothing until the khata is A-khata.', reason: 'B-khata on a multi-unit building.', changes_if: 'An A-khata and e-Khata are issued.', position: 1 }] },
  };
  const versions = [{ id: 'v1', assessment_id: 'as1', version_no: 1, approved_at: '2026-12-01T00:00:00Z' }];
  const findings = [{ version_id: 'v1', check_no: 1, scope_kind: 'phase', rating: 'red', evidence_status: 'source_document' }];
  const table = { second_opinions: () => Object.values(notes).map(x => x.o), second_opinion_homes: () => Object.values(notes).flatMap(x => x.homes),
    second_opinion_checks: () => [], second_opinion_recs: () => Object.values(notes).flatMap(x => x.recs), assessment_versions: () => versions,
    assessment_findings: () => findings, assessment_costs: () => [], assessment_recommendations: () => [], assessments: () => [{ id: 'as1', project_id: pid, phase: 'Phase 1', property_kind: 'apartment' }] };
  const q = t => { let rows = (table[t] || (() => []))(); const api = {
    select() { return api; }, order() { return api; }, neq() { return api; },
    eq(k, v) { rows = rows.filter(r => r[k] === v); return api; }, in(k, vs) { rows = rows.filter(r => vs.includes(r[k])); return api; },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); }, then(ok, bad) { return Promise.resolve({ data: rows, error: null }).then(ok, bad); } }; return api; };
  w.BLAcct = { sb: { from: q }, isReady: () => true, signedIn: () => true, uid: () => 'u1', hero: w.BLPages.parts.hero };
  // The public assessment now has a newer approved version: a revised quote
  w.BL_ASSESS_FIXTURES = { [pid]: [{ id: 'as1', project_id: pid, phase: 'Phase 1', property_kind: 'apartment', assessment_versions: [{ id: 'v2', version_no: 2, state: 'approved', approved_at: '2026-12-20T00:00:00Z', assessment_findings: [], assessment_costs: [], assessment_recommendations: [] }] }] };
  w.eval(file('assess-console.js'));
  w.BLAssess.clear();
  const nv = d.createElement('div'); d.body.appendChild(nv);
  await w.BLAssessConsole.buyerPage(nv, 'n1');
  assert.match($('.dn-lead', nv).textContent, /Pay nothing until the khata is A-khata/);
  assert.match($('.dn-lead', nv).textContent, /Closer to school, but the title is not clear/);
  assert.match($('.dn-lead', nv).textContent, /An A-khata and e-Khata are issued/);
  assert.match($('.dn-stale', nv).textContent, /Reopened: this note needs a fresh review/);
  assert.match($('.dn-serious', nv).textContent, /A gate check is Red/);
  assert.match(nv.textContent, /only you, your advisor and Brickloop’s Super Admins can read it/);
  ok('the owner’s Decision Note leads with action, trade-off and reversal, shows a serious Red first, and is reopened when a revised assessment (a new quote) replaces the one it used');
  // An old note with nothing changed is still marked stale
  notes.n1.o.shared_at = '2026-08-01T00:00:00Z'; versions[0].id = 'v2'; notes.n1.homes[0].assessment_version_id = 'v2'; findings[0].version_id = 'v2';
  w.BLAssess.clear(); await w.BLAssessConsole.buyerPage(nv, 'n1');
  assert.match($('.dn-stale', nv).textContent, /may be out of date/); assert.match($('.dn-stale', nv).textContent, /more than 90 days old/);
  // A note that is not the visitor's (row rules return nothing) is not shown
  await w.BLAssessConsole.buyerPage(nv, 'someone-else');
  assert.match(nv.textContent, /Not available/); assert.doesNotMatch(nv.textContent, /khata/i);
  nv.remove(); delete w.BL_ASSESS_FIXTURES; w.BLAssess.clear();
  ok('a note over 90 days old is marked out of date; a note that is not the visitor’s shows nothing of it');

  /* ================= 8 · The compact enquiry form ================= */
  await route('#top');
  const hf = $('#homeLead form.lead');
  assert.deepEqual($$('input[name="help"]', hf).map(i => i.parentElement.textContent), ['Find a home', 'Review a shortlisted home', 'Compare my options']);
  assert.equal($('input[name="help"]:checked', hf).value, 'find', 'the originating action is preselected');
  assert.equal($$('input:not([type=hidden]):not([type=radio]):not([type=checkbox])', hf).filter(i => !i.closest('details') && !i.closest('.hp')).length, 1, 'one visible field: Mobile number or email');
  assert.equal($('details.lmore', hf).open, false); assert.match($('details.lmore summary', hf).textContent, /Add details/);
  assert.ok($('details.lmore [name="name"]', hf) && $('details.lmore [name="budget"]', hf) && $('details.lmore [name="timeline"]', hf) && $('details.lmore [name="location"]', hf));
  assert.equal(hf.elements.consent.checked, false); assert.equal(hf.elements.devShare.checked, false);
  assert.equal($('button[type=submit]', hf).textContent, 'Send request');
  assert.equal($('.lsoBox', hf).hidden, true);
  const rev = $('input[name="help"][value="review"]', hf); rev.checked = true; change(rev);
  assert.equal($('.lsoBox', hf).hidden, false, 'a second opinion explains what the buyer receives and the fee before anything is sent');
  const fnd = $('input[name="help"][value="find"]', hf); fnd.checked = true; change(fnd);
  ok('one compact form: How can we help? with the originating action chosen, one contact field, details folded under Add details, Send request');

  // Consent names Brickloop, the request and the channel; changing the channel asks again
  typeIn(hf.elements.contact, '98450 70002');
  assert.equal($(`#${hf.dataset.fid}-reach`, hf).hidden, false);
  assert.equal($('input[name="reach"]:checked', hf).value, 'whatsapp', 'WhatsApp first; a call is opt-in');
  assert.equal($('.lcons-t', hf).textContent, 'I agree that Brickloop may contact me by WhatsApp about my home search.');
  hf.elements.consent.checked = true;
  const ph = $('input[name="reach"][value="phone"]', hf); ph.checked = true; change(ph);
  assert.equal(hf.elements.consent.checked, false, 'a new channel asks for consent again');
  assert.match($('.lcons-t', hf).textContent, /by a phone call about my home search/);
  // Consent refused: nothing is sent
  let before = sent.length;
  submit(hf); await tick(10);
  assert.equal(sent.length, before); assert.match($(`#${hf.dataset.fid}-consent-e`, hf).textContent, /tick the box/);
  // Mobile only, phone call chosen, no name
  hf.elements.consent.checked = true; submit(hf); await tick(10);
  a = sent.at(-1);
  assert.equal(a.full_name, ''); assert.equal(a.phone, '98450 70002'); assert.equal(a.details.contact_channel, 'phone'); assert.equal(a.details.call_opt_in, true);
  assert.equal(a.details.developer_share, false); assert.equal(a.details.help, 'find'); assert.match(a.consent_wording, /by a phone call/);
  const okBox = $('#homeLead .lok');
  assert.match(okBox.textContent, /We’ll contact you by phone call on 98450 70002/);
  assert.doesNotMatch(okBox.textContent, /within|hours?|minutes|today|soon/i, 'no response time is promised');
  ok('consent names Brickloop, the request and the channel; a refusal sends nothing; mobile only with a call chosen is sent; the thank-you names the channel and promises no time');

  // Email only, with developer sharing ticked, on the contact page
  await route('#/contact');
  let cf = $('#page-view form.lead');
  typeIn(cf.elements.contact, 'buyer@example.com');
  assert.equal($(`#${cf.dataset.fid}-reach`, cf).hidden, true); assert.equal($(`#${cf.dataset.fid}-byemail`, cf).hidden, false);
  assert.match($('.lcons-t', cf).textContent, /by email/);
  const cmp = $('input[name="help"][value="compare"]', cf); cmp.checked = true; change(cmp);
  cf.elements.devShare.checked = true; cf.elements.consent.checked = true; cf.elements.homes.value = 'Home A, Home B';
  submit(cf); await tick(10);
  a = sent.at(-1);
  assert.equal(a.intent, 'second_opinion'); assert.equal(a.details.help, 'compare'); assert.equal(a.details.email, 'buyer@example.com'); assert.equal(a.phone, '');
  assert.equal(a.details.contact_channel, 'email'); assert.equal(a.details.developer_share, true); assert.equal(a.details.home, 'Home A, Home B');
  ok('email only goes by email; Compare my options sends as a second opinion; developer sharing is sent only when its own box is ticked');

  // Duplicate taps while sending, failure and retry
  await route('#/about'); await route('#/contact');
  cf = $('#page-view form.lead');
  typeIn(cf.elements.contact, '98450 70003'); cf.elements.consent.checked = true; cf.elements.name.value = 'Tap Twice';
  before = sent.length; slow = 30;
  submit(cf); submit(cf); submit(cf); await tick(60); slow = 0;
  assert.equal(sent.length, before + 1, 'three taps while sending, one request');
  await route('#/about'); await route('#/contact');
  cf = $('#page-view form.lead');
  typeIn(cf.elements.contact, '98450 70004'); cf.elements.consent.checked = true; cf.elements.name.value = 'Fails Once';
  failNext = 1; before = sent.length;
  submit(cf); await tick(10);
  assert.equal(sent.length, before); assert.match($('.done', cf).textContent, /could not send/i); assert.match($('.done', cf).textContent, /answers are still here/);
  assert.equal(cf.elements.contact.value, '98450 70004'); assert.equal(cf.elements.name.value, 'Fails Once'); assert.equal(cf.elements.consent.checked, true);
  submit(cf); await tick(10);
  assert.equal(sent.length, before + 1);
  ok('repeated taps while sending send once; a failed send keeps every answer and a retry sends it');

  // Reused answers: the next form starts from what was consented to, without requiring anything
  await route('#/about'); await route('#/contact');
  cf = $('#page-view form.lead');
  assert.equal(cf.elements.contact.value, '98450 70004'); assert.equal(cf.elements.name.value, 'Fails Once');
  assert.equal(cf.elements.consent.checked, false, 'consent is asked for each request');
  ok('a later form in the visit reuses the contact and name already sent, and asks for consent again');

  /* ================= 9D · Saved homes ================= */
  await route('#/homes');
  const card = $$('#page-view [data-saveh]')[0], id1 = card.dataset.saveh;
  assert.equal(card.getAttribute('aria-pressed'), 'false'); assert.match(card.getAttribute('aria-label'), /^Save /);
  before = sent.length;
  card.click(); await tick();
  assert.equal(card.getAttribute('aria-pressed'), 'true'); assert.equal(card.textContent, 'Saved');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('bl-saved-homes')), { v: 1, ids: [id1] }, 'only the listing id is stored on the device');
  assert.match($('#svdLive').textContent, /Saved/); $('#svdLive [data-saveh-undo]').click(); await tick();
  assert.equal(card.getAttribute('aria-pressed'), 'false', 'Undo');
  const three = $$('#page-view [data-saveh]').slice(0, 4).map(b => b.dataset.saveh);
  for (const b of $$('#page-view [data-saveh]').slice(0, 4)) { b.click(); await tick(); }
  assert.equal(sent.length, before, 'saving never sends an enquiry');
  await route('#/saved');
  await tick(10);
  assert.match($('#page-view').textContent, /Saved on this device only/);
  assert.equal($$('#page-view .svdl li').length, 4);
  for (const pid of three) { const c = $(`[data-saveh-pick="${pid}"]`); c.checked = true; change(c); }
  assert.equal($$('[data-saveh-pick]:checked').length, 3, 'up to three at once');
  assert.equal($$('[data-saveh-pick]:disabled').length, 1);
  assert.match($('#page-view .svd .btn').getAttribute('href'), new RegExp('#/compare/' + three.slice(0, 3).join(',')));
  $(`[data-saveh-rm="${three[3]}"]`).click(); await tick(10);
  assert.equal($$('#page-view .svdl li').length, 3);
  assert.notEqual($('[data-saveh-pick]'), null);
  ok('Save toggles on cards keep only ids on the device, with Undo; Saved homes lists them, compares up to three and removes; saving sends nothing');

  // Withdrawn: a saved id no longer published shows only as no longer listed
  w.BL_SAVED_FIXTURE = Object.fromEntries(three.slice(1, 3).map(x => [x, { id: x, name: 'Current ' + x, loc: 'Somewhere', price: '₹1 Cr', status: 'Ready', sample: true }]));
  await route('#/about'); await route('#/saved'); await tick(10);
  assert.match($('#page-view').textContent, /A home you saved is no longer listed/);
  assert.doesNotMatch($('.svd-gone').textContent, new RegExp(w.BLUI.byId(three[0]).name));
  assert.match($('#page-view').textContent, /Current /, 'current details are read on open');
  delete w.BL_SAVED_FIXTURE;
  ok('a withdrawn home shows only as no longer listed, without its details, and can be removed; others show current details');

  // Signing in on a shared device: ask before merging, dedupe, keep account saves, clear imported device saves; sign-out isolates
  const rows = [{ user_id: 'acct-1', project_id: three[2] }, { user_id: 'acct-1', project_id: L[6].id }, { user_id: 'other', project_id: L[7].id }];
  let me = 'acct-1';
  const sbs = { from: () => { let r = rows.filter(x => x.user_id === me); const api = {
    select() { return api; }, order() { return Promise.resolve({ data: r.map(x => ({ project_id: x.project_id })), error: null }); },
    insert(o) { rows.push({ user_id: me, project_id: o.project_id }); return Promise.resolve({ error: null }); },
    upsert(list) { list.forEach(o => { if (!rows.some(x => x.user_id === me && x.project_id === o.project_id)) rows.push({ user_id: me, project_id: o.project_id }); }); return Promise.resolve({ error: null }); },
    delete() { return { eq: (k, v) => ({ eq: () => { const i = rows.findIndex(x => x.user_id === me && x.project_id === v); if (i > -1) rows.splice(i, 1); return Promise.resolve({ error: null }); } }) }; } }; return api; } };
  w.BLUI.byId(three[0]).live = false; // withdrawn since the page loaded
  await w.BLSaved.setAccount({ sb: sbs, uid: 'acct-1' }); await tick(10);
  assert.equal(w.BLSaved.offer(), true, 'asked before merging');
  assert.match($('#page-view').textContent, /Add them to your account\?/);
  assert.deepEqual(Array.from(w.BLSaved.ids()).sort(), [three[2], L[6].id].sort(), 'until they agree, the account list shows only account saves ' + JSON.stringify([three, L[6].id]));
  $('[data-saveh-merge]').click(); await tick(20);
  const mine = rows.filter(x => x.user_id === 'acct-1').map(x => x.project_id);
  assert.equal(new Set(mine).size, mine.length, 'no duplicates');
  assert.ok(mine.includes(L[6].id) && mine.includes(three[1]) && mine.includes(three[2]), 'account saves kept, device saves added');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('bl-saved-homes')).ids, [three[0]], 'imported device saves cleared; the withdrawn one stays on the device');
  await w.BLSaved.setAccount(null); await tick();
  assert.deepEqual(Array.from(w.BLSaved.ids()), [three[0]], 'after sign-out the next person sees only the device list');
  assert.ok(!Array.from(w.BLSaved.ids()).includes(L[6].id));
  assert.ok(rows.filter(x => x.user_id === 'other').length === 1 && !mine.includes(L[7].id), 'one account never reads another’s saves');
  w.BLSaved.clear(); assert.deepEqual(JSON.parse(w.localStorage.getItem('bl-saved-homes')).ids, []);
  ok('on sign-in we ask before adding device saves; duplicates skipped, account saves kept, imported saves cleared; sign-out leaves nothing of the account; Clear saved homes empties the device');

  // Storage refused: saves last for this visit, and the page says so
  const w2 = site({ before: w => { Object.defineProperty(w, 'localStorage', { get() { throw new Error('denied'); } }); Object.defineProperty(w, 'sessionStorage', { get() { throw new Error('denied'); } }); } });
  w2.location.hash = '#/saved'; await tick(20);
  assert.equal(w2.BLSaved.mode(), 'visit');
  assert.match(w2.document.querySelector('#page-view').textContent, /only until you leave this page/);
  await w2.BLSaved.toggle(w2.BL.listings[0].id); assert.equal(w2.BLSaved.has(w2.BL.listings[0].id), true);
  w2.close();
  ok('when the browser will not store anything, saves last for the visit and the page explains it');

  /* ================= 9A/B · People and cases ================= */
  await route('#/about'); await tick(10);
  assert.equal($('#team').hidden, true, 'no published profile: nothing shows');
  assert.equal($('#teamLink').hidden, true);
  await route('#/brief/second_opinion');
  // account.js is not loaded in this copy, so the case slot is checked through the pages helper
  const slot = d.createElement('aside'); slot.hidden = true; d.body.appendChild(slot);
  w.BLPages.editorial.reset();
  w.BL_EDITORIAL_FIXTURE = [{ kind: 'team_profile', slug: 'p', title: 'Draft Person', body: 'A draft that must not show anywhere public.', state: 'draft' },
    { kind: 'decision_case', slug: 'c', title: 'Why we suggested waiting', body: 'A case.', state: 'draft' }];
  await w.BLPages.editorial.fillCase(slot); assert.equal(slot.hidden, true, 'drafts never render');
  w.BLPages.editorial.reset();
  w.BL_EDITORIAL_FIXTURE = [{ kind: 'team_profile', slug: 'tp', title: 'Test Person', subtitle: 'Advisor', body: 'Approved test profile text.', link_url: 'https://www.linkedin.com/in/test-person', state: 'published', image_kind: 'none' },
    { kind: 'decision_case', slug: 'tc', title: 'Why we suggested waiting', body: 'Brickloop’s account of a test case.', source_note: 'Test source note.', source_checked_on: '2026-12-22', disclosure: 'Test disclosure.', state: 'published', image_kind: 'none' }];
  await w.BLPages.editorial.fillCase(slot);
  assert.equal(slot.hidden, false); assert.match(slot.textContent, /Brickloop’s account/); assert.match(slot.textContent, /Disclosure: Test disclosure/);
  assert.match($('.dc-src summary', slot).textContent, /Source note, checked 22 Dec 2026/); assert.ok(!$('blockquote', slot), 'never shown as a quotation');
  await route('#/about'); await tick(15);
  assert.equal($('#team').hidden, false); assert.match($('#team').textContent, /Test Person/);
  const li = $('#team a[href^="https://www.linkedin.com/in/"]'); assert.equal(li.target, '_blank'); assert.ok(!$('#team img'), 'text-only until a portrait is approved');
  // Once an image is approved: the portrait in black and white and the case photograph as taken, both in an ink frame
  w.BL_CONFIG.url = 'https://example.invalid';
  w.BLPages.editorial.reset();
  w.BL_EDITORIAL_FIXTURE = [{ kind: 'team_profile', slug: 'tp', title: 'Test Person', body: 'Approved test profile text.', state: 'published', image_kind: 'photo', image_path: 'editorial/00000000-0000-4000-8000-000000000001.webp' },
    { kind: 'decision_case', slug: 'tc', title: 'Why we suggested waiting', body: 'Brickloop’s account of a test case.', source_note: 'n', source_checked_on: '2026-12-22', disclosure: 'd', state: 'published', image_kind: 'photo', image_path: 'editorial/00000000-0000-4000-8000-000000000002.webp' }];
  await w.BLPages.editorial.fillCase(slot);
  const cp = $('img.dc-pic', slot); assert.ok(cp && cp.classList.contains('ink-frame') && !cp.classList.contains('mono'), 'case photo framed, not altered');
  assert.match($('figcaption', slot).textContent, /shown as taken, with permission/);
  await route('#/decision-note'); await route('#/about'); await tick(15);
  const tp = $('#team img.tm-pic'); assert.ok(tp && tp.classList.contains('mono') && tp.classList.contains('ink-frame'), 'portrait in black and white, framed');
  delete w.BL_CONFIG.url;
  delete w.BL_EDITORIAL_FIXTURE; slot.remove();
  ok('profiles and cases show only once published: text-only profile with a LinkedIn link, the case as Brickloop’s account with its dated source note and disclosure');

  /* ================= 10 · Credibility by service ================= */
  await route('#/land-acquisition');
  const landRow = $$('#page-view .svc-row li').map(x => x.textContent);
  assert.equal(landRow.length, 6); assert.deepEqual(landRow, Array.from(w.BLPages.partners.inGroup('land').slice(0, 6), p => p.name));
  assert.ok($('#page-view .svc-rel a[href="#/partners"]') && /View all relationships/.test($('#page-view .svc-rel').textContent));
  const svcList = $('#page-view .svc-list'), rel = $('#page-view .svc-rel');
  assert.ok(svcList.compareDocumentPosition(rel) & w.Node.DOCUMENT_POSITION_FOLLOWING, 'after the service explanation');
  await route('#/retail-leasing');
  assert.deepEqual($$('#page-view .svc-row li').map(x => x.textContent), ['Jio-BP', 'RoyalOak', 'Bloom']);
  assert.match($('#page-view .svc-rel').textContent, /does not mean a lease has been signed or a deal completed/);
  assert.equal($$('#page-view .svc-row img').length, 0, 'no logos are approved, so names show');
  assert.doesNotMatch($('#page-view').textContent, /only \d+ left|hurry|viewers|limited time|countdown/i);
  // Confidential entries and empty rows are left out
  w.BLPages.partners.APPROVED_DISPLAY['Jio-BP'] = { confidential: true }; w.BLPages.partners.APPROVED_DISPLAY.RoyalOak = { confidential: true }; w.BLPages.partners.APPROVED_DISPLAY.Bloom = { confidential: true };
  assert.equal(w.BLPages.partners.serviceRow('retail'), '');
  await route('#top');
  assert.equal($$('#home-view .svc-row').length, 0, 'no second homepage strip');
  ok('each business page has one static row after the service explanation (six land names, the three retail brands), View all relationships, no logos without approval, no urgency, no second homepage strip');

  /* ================= No private case or unapproved logo in public output ================= */
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'tests' ? []
    : e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]);
  const pub = walk('.').filter(f => /\.(js|html|css|json|md|svg|txt|xml)$/.test(f));
  // The draft wording itself is kept out of this public repository, so the check compares word fingerprints, not the words.
  const crypto = require('node:crypto');
  const PRIVATE = new Set(['9e681630f917327445198eac1ea4a14c57a2092839c7b54c08a8d599c0c52c89', '326a72687dc06fa4e9f38426008a7bc20ff9dc2913b568c38416d7788b0361dc',
    'cc8da953dc3014a525f932d5db32062da863260a8e1cb72586b45fdb31de0a43']);
  const leak = pub.filter(f => /linkedin\.com\/in\/[a-z]/i.test(file(f)) || (file(f).toLowerCase().match(/[a-z]+/g) || []).some(x => PRIVATE.has(crypto.createHash('sha256').update(x).digest('hex'))));
  assert.deepEqual(leak, [], 'no draft profile or case text in any published file');
  assert.equal(fs.existsSync('img/partners') ? fs.readdirSync('img/partners').length : 0, 0, 'no partner logo files');
  ok('no draft profile, customer case or partner logo is in any file the site publishes');

  console.log(`Sections 7 to 10 UI: ${n} checks passed`);
  w.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
