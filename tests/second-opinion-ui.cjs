// 24 Dec 2026 review, sections 6 and 10: the homepage Decision Note example and the question-first second opinion, in jsdom
// with the bundled sample listings. Requests go to a stand-in (BLDemoLead); nothing reaches Supabase or the CRM.
// Usage: node tests/second-opinion-ui.cjs   (needs jsdom; NODE_PATH may point at it)
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = name => fs.readFileSync(name, 'utf8');

const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = q => ({ matches: /min-width: 901px/.test(q), addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.requestAnimationFrame = f => setTimeout(f, 0);
w.HTMLElement.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [1]; };
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.open = false; this.dispatchEvent(new w.Event('close')); };
w.confirm = () => true;
w.BL_CONFIG = { previewOnly: true, analytics: false, consentVersion: '2026-12-24-so' };
const sent = [];
let failNext = 0, slow = null;
w.BLDemoLead = async a => {
  if (slow) await slow;
  if (failNext) { failNext--; throw new Error('status 503'); }
  sent.push(JSON.parse(JSON.stringify(a))); return 'BL-TEST' + String(sent.length).padStart(4, '0');
};
for (const x of ['nav', 'data', 'plates', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));

const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
const route = hash => new Promise(res => { if (w.location.hash === hash) return res(); w.addEventListener('hashchange', () => setTimeout(res, 5), { once: true }); w.location.hash = hash; });
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
const text = el => { if (!el) return ''; const t = [], tw = d.createTreeWalker(el, 4); while (tw.nextNode()) t.push(tw.currentNode.nodeValue); return t.join(' ').replace(/\s+/g, ' ').replace(/ ([.,;?:])/g, '$1').trim(); };
const sheet = () => $('dialog.sosheet');
const flow = () => (sheet() && sheet().open ? sheet() : $('#page-view'));
const form = () => $('.so-form', flow());
const submit = () => form().dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const change = el => el.dispatchEvent(new w.Event('change', { bubbles: true }));
const input = (el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const tickBox = (name, value, on = true) => { const x = $(`input[name="${name}"]${value ? `[value="${value}"]` : ''}`, form()); x.checked = on; change(x); };
const act = (a, extra = '') => { const b = $(`[data-so="${a}"]${extra}`, flow()); assert.ok(b, 'button ' + a + extra); b.click(); };
const heading = () => text($('#so-h', flow()));
const step = () => text($('#so-step', flow()));
const draft = () => w.sessionStorage.getItem('bl-so-draft');
const FICTION = /Home A|Home B|1\.74|1\.79|1\.80|school run took/;
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

(async () => {
  const X = w.BL.decisionExample;
  /* ---------- 1. The homepage example ---------- */
  const sec = $('#intelligence'), ex = $('#dnExample');
  assert.ok(ex && sec.contains(ex));
  assert.match(text($("#method-h")), /Not Every Property ?Deserves Your ?YES\./, "the brand line stays");
  const order = [...sec.querySelectorAll('#method-h, #dnExample, .bl-checks')];
  assert.deepEqual(order.map(x => x.id || x.className), ['method-h', 'dnExample', 'bl-checks'], 'brand line, then the example, then the accordions');
  assert.equal(text($('.eyebrow', ex)), 'Decision Note · Fictional example');
  assert.equal(text($('.dn-rec', ex)), 'Visit the smaller home first.');
  assert.ok(!$('.dn-rec', ex).closest('details'), 'the recommendation is visible without expanding anything');
  assert.equal(text($('.dn-brief', ex)), X.brief);
  assert.equal(text($('.dn-homes', ex)), 'Home A · ₹1.74 Cr A desk fits in the smaller bedroom. The school run took 22 minutes. Parking is included. Home B · ₹1.79 Cr quoted A separate study, but the school run took 39 minutes. Parking is still unpriced.');
  assert.equal(text($('.dn-change', ex)), 'What could change our view? A school bus that brings the journey under 30 minutes and a written total for Home B within budget.');
  assert.equal($('.dn-acts a.lk', ex).getAttribute('href'), '#/decision-note');
  assert.equal(text($('.dn-acts a.lk', ex)), 'Read the full Decision Note');
  assert.equal($('.dn-acts .btn', ex).dataset.lead, 'second_opinion');
  assert.ok(!$('.dn-acts .btn', ex).dataset.project, 'the example carries no home');
  assert.equal($$('#intelligence a[href="#/decision-note"]').length, 1, 'one Decision Note teaser, not two');
  assert.deepEqual($$('.bl-paths a').map(a => a.getAttribute('href')), ['#/yes-test', '#/true-cost', '#/compare']);
  assert.ok($('.hx-alt a[data-lead="second_opinion"]'), 'the hero shortcut stays');
  ok('the homepage shows one compact fictional Decision Note after the brand line and before the checks; the old teaser is gone');

  /* ---------- 2. The full note reads the same source ---------- */
  await route('#/decision-note');
  const pv = $('#page-view');
  assert.match(text(pv), new RegExp(X.recommendation));
  for (const h of X.homes) assert.ok(text(pv).includes(`${h.name} · ${h.price}`) && text(pv).includes(h.note));
  assert.ok(text(pv).includes(X.change) && text(pv).includes(X.brief) && text(pv).includes(X.label));
  assert.match(text(pv), /Before paying/); assert.ok(text(pv).includes(X.beforePaying));
  assert.match(text($('.bl-scope', pv)), /A visit, not a payment\. This recommends which home to visit first\. It does not clear either home for payment\./);
  assert.ok($('[data-print-note]', pv)); assert.ok($('a[href="#/about"]', pv), 'who reviews it link'); assert.doesNotMatch(text(pv), /\bfees?\b|commission/i, 'no fee wording');
  const noteBtn = $('[data-lead="second_opinion"]', pv);
  assert.equal(noteBtn.dataset.src, 'note');
  ok('the full Decision Note draws from the same example, keeps the checks before paying and print, mentions no fees, and says a visit is not clearance to pay');

  /* ---------- 3. Entry points open the same flow, question first ---------- */
  const entries = [];
  async function entry(hash, sel, label) {
    await route(hash); await tick();
    const b = $(sel); assert.ok(b, label + ' action'); b.focus(); b.click(); await tick();
    assert.equal(sheet().open, true, label + ' opens the flow');
    assert.equal(step(), 'Step 1 of 3', label); assert.equal(heading(), 'What are you unsure about?', label);
    assert.ok(!$('input[name="phone"], input[name="email"]', sheet()), label + ': no contact fields before the question');
    const st = JSON.parse(JSON.stringify(w.BLOpinion.state())); entries.push([label, st]);
    act('close'); await tick();
    assert.equal(sheet().open, false);
    assert.equal(d.activeElement, b, label + ': focus returns to the action');
    return st;
  }
  let st = await entry('#top', '.hx-alt a[data-lead="second_opinion"]', 'hero');
  assert.equal(st.source, 'hero'); assert.deepEqual(st.homes, []);
  st = await entry('#top', '#dnExample .btn', 'homepage example');
  assert.equal(st.source, 'home-example'); assert.deepEqual(st.homes, [], 'no fictional home carried in');
  st = await entry('#/decision-note', '#page-view [data-lead="second_opinion"]', 'full note');
  assert.equal(st.source, 'note');
  const L = w.BL.listings, p1 = L[0], p2 = L[1], p3 = L[2];
  st = await entry('#home/' + p1.id, '.acta [data-lead="second_opinion"]', 'property page');
  assert.equal(st.source, 'property'); assert.ok(st.homes.some(h => h.id === p1.id), 'the property carries through');
  w.sessionStorage.removeItem('bl-so-draft');
  st = await entry(`#/compare/${p1.id},${p2.id}`, '#page-view [data-lead="second_opinion"][data-src="compare"]', 'compare');
  assert.deepEqual(st.homes.map(h => h.id), [p1.id, p2.id]); assert.ok(st.concerns.includes('choose'));
  w.sessionStorage.removeItem('bl-so-draft');
  st = await entry('#/true-cost', '#page-view .pstrip [data-lead="second_opinion"]', 'true cost');
  assert.deepEqual(st.concerns, ['price']);
  w.sessionStorage.removeItem('bl-so-draft');
  // Homes menu: the link sits in a menu that closes, so focus goes to the menu's button
  await route('#top');
  $('#ngb-homes').click();
  const ml = $('#ng-homes a[data-lead="second_opinion"]'); ml.focus(); ml.click(); await tick();
  assert.equal(sheet().open, true); assert.equal(heading(), 'What are you unsure about?'); assert.equal(JSON.parse(JSON.stringify(w.BLOpinion.state())).source, 'menu');
  act('close'); await tick();
  assert.ok(d.activeElement === ml || d.activeElement === $('#ngb-homes'), 'focus back on the menu');
  w.sessionStorage.removeItem('bl-so-draft');
  // Direct link: the page
  await route('#/brief/second_opinion'); await tick();
  assert.equal(heading(), 'What are you unsure about?'); assert.equal(step(), 'Step 1 of 3');
  assert.ok($('#page-view .so-page')); assert.equal(sheet().open, false);
  ok('hero, Homes menu, homepage example, full note, property, compare, true cost and a direct link all open step 1 first; focus returns on close; real homes carry through, the fictional example does not');

  /* ---------- 4. Step 1 ---------- */
  submit();
  assert.equal(text($('#so-c-e', flow())), 'Choose at least one.'); assert.equal(heading(), 'What are you unsure about?');
  tickBox('concern', 'other'); assert.equal($('#so-other-w', flow()).hidden, false, 'Something else reveals a field');
  submit(); assert.match(text($('#so-other-e', flow())), /Tell us in a few words/);
  tickBox('concern', 'other', false); assert.equal($('#so-other-w', flow()).hidden, true);
  tickBox('concern', 'location'); tickBox('concern', 'price'); tickBox('concern', 'choose');
  const btns = $$('button, input', form()); assert.equal(btns.indexOf($('.so-go', form())) > btns.indexOf($('input[value="other"]', form())), true, 'Continue comes after the options');
  submit();
  assert.equal(step(), 'Step 2 of 3'); assert.equal(heading(), 'Which home are you considering?');
  ok('step 1 needs one or more concerns, Something else reveals a short field, Continue sits after the options');

  /* ---------- 5. Step 2 ---------- */
  submit(); assert.match(text($('#so-homes-e', flow())), /Add a home, or tick I haven’t shortlisted yet/);
  // the follow-up comes from the first concern in the list's order (price before location)
  assert.equal(text($('#so-follow', flow()).closest('label').querySelector('span')), 'What does your quote leave out? Optional');
  input($('#so-q', flow()), p1.name.slice(0, 4));
  assert.ok($$('#so-res .so-pick', flow()).length >= 1);
  $(`#so-res [data-id="${p1.id}"]`, flow()).click();
  assert.equal($$('.so-home', flow()).length, 1);
  assert.match(text(flow()), /Choosing between homes\? Add the other one here\. You can also continue with one\./, 'a second home is invited, not required');
  input($('#so-q', flow()), 'Lakeside');
  assert.match(text($('#so-res-n', flow())), /No home we list matches/);
  act('out');
  const hn = $('input[name="hname"]', flow()), hl = $('input[name="hloc"]', flow());
  assert.equal(hn.value, 'Lakeside');
  submit(); assert.match(text(flow()), /Add its locality\./);
  input(hn, 'Lakeside Towers'); input(hl, 'Hebbal');
  input($('#so-q', flow()), p2.name.slice(0, 5)); $(`#so-res [data-id="${p2.id}"]`, flow()).click();
  assert.equal($$('.so-home', flow()).length, 3); assert.ok(!$('#so-q', flow()), 'three homes: no more search');
  assert.match(text(flow()), /That’s three homes, the most we compare at once\./);
  act('rm', `[data-i="2"]`); assert.equal($$('.so-home', flow()).length, 2);
  input($('#so-q', flow()), p2.name.slice(0, 5)); $(`#so-res [data-id="${p2.id}"]`, flow()).click();
  input($('#so-follow', flow()), 'Parking and the clubhouse charge');
  submit();
  assert.equal(step(), 'Step 3 of 3'); assert.equal(heading(), 'Where should we send our reply?');
  ok('step 2 searches listed homes, adds an outside project with its locality, holds up to three editable homes, invites a second home without requiring it, and asks one follow-up from the first concern');

  /* ---------- 6. Back, edit and the summary ---------- */
  act('back'); assert.equal(step(), 'Step 2 of 3');
  assert.equal($('input[name="hname"]', flow()).value, 'Lakeside Towers'); assert.equal($('#so-follow', flow()).value, 'Parking and the clubhouse charge');
  act('back'); assert.equal(step(), 'Step 1 of 3'); assert.equal($('input[value="price"]', flow()).checked, true);
  submit(); submit();
  const sum = text($('.so-sum', flow()));
  assert.match(sum, /Unsure about Is the price justified\?; Does the location work for me\?; Which shortlisted home should I choose\?/);
  assert.ok(sum.includes(`${p1.name}, ${p1.loc}`) && sum.includes('Lakeside Towers, Hebbal (not listed by us)'));
  assert.match(sum, /What does your quote leave out Parking and the clubhouse charge/);
  act('edit', '[data-to="1"]'); assert.equal(step(), 'Step 1 of 3'); submit(); submit(); assert.equal(step(), 'Step 3 of 3');
  ok('Back and Edit keep every answer; step 3 shows an editable summary');

  /* ---------- 7. Step 3: what happens next, contact, consent ---------- */
  const f3 = () => form();
  assert.match(text(flow()), /A Brickloop advisor will review your question, explain the trade-offs and flag what still needs checking\./);
  assert.equal($('.so-fee', flow()), null); assert.doesNotMatch(text(flow()), /\bfees?\b|commission/i, 'no fee wording');
  assert.doesNotMatch(text(flow()), /instant opinion|within \d+ (minutes|hours)/i);
  const cons = f3().elements.consent; assert.equal(cons.checked, false, 'consent starts unticked');
  assert.ok($('#so-limits a[href="#/privacy"][target="_blank"]', flow()), 'privacy notice link');
  assert.match(text($('#so-limits', flow())), /does not let us share your details with a developer, send you marketing or register an expression of interest/);
  submit();
  assert.equal(text($('#so-phone-e', flow())), 'Add a mobile number or an email address.');
  assert.equal(text($('#so-consent-e', flow())), 'Tick the box so we can reply to you.');
  assert.equal(sent.length, 0, 'declined consent sends nothing');
  input(f3().elements.email, 'buyer@example.com');
  assert.equal($('.so-reach', flow()).hidden, true); assert.equal($('.so-emailonly', flow()).hidden, false);
  assert.equal(text($('#so-consent-t', flow())), 'I agree that Brickloop may email me about this second-opinion request.');
  input(f3().elements.phone, '98450 12345');
  assert.equal($('.so-reach', flow()).hidden, false);
  assert.deepEqual($$('.so-reach input', flow()).map(x => x.value), ['whatsapp', 'phone', 'email']);
  assert.equal($('.so-reach input:checked', flow()).value, 'whatsapp');
  assert.equal(text($('#so-consent-t', flow())), 'I agree that Brickloop may reply to this second-opinion request on WhatsApp.');
  f3().elements.consent.checked = true;
  tickBox('reach', 'phone');
  assert.equal(f3().elements.consent.checked, false, 'a new reply choice asks for consent again');
  assert.equal(text($('#so-consent-t', flow())), 'I agree that Brickloop may call me about this second-opinion request.');
  tickBox('reach', 'whatsapp');
  const share = text($('#so-share', flow()));
  assert.match(share, /Name Not given/); assert.match(share, /Mobile 98450 12345/); assert.match(share, /Email buyer@example.com/); assert.match(share, /Reply by WhatsApp/);
  assert.ok(!/@|98450/.test(w.location.href), 'no personal data in the address');
  ok('step 3 explains what happens next with no fee wording, takes a mobile or an email (name optional), offers WhatsApp or a chosen call, shows exactly what is shared, and needs an unticked consent that follows the chosen reply');

  /* ---------- 8. Failure, retry, duplicate taps ---------- */
  f3().elements.consent.checked = true;
  failNext = 1; submit(); await tick(20);
  assert.equal(sent.length, 0); assert.match(text($('#so-msg', flow())), /We could not send that just now\. Your answers are still here\./);
  assert.equal(step(), 'Step 3 of 3'); assert.equal(f3().elements.phone.value, '98450 12345');
  let release; slow = new Promise(r => { release = r; });
  submit(); submit(); submit(); // three taps while sending
  release(); slow = null; await tick(20);
  assert.equal(sent.length, 1, 'one request for three taps');
  const a = sent[0];
  assert.equal(a.intent, 'second_opinion'); assert.equal(a.full_name, ''); assert.equal(a.phone, '98450 12345');
  assert.equal(a.consent, true); assert.equal(a.consent_wording, 'I agree that Brickloop may reply to this second-opinion request on WhatsApp.');
  assert.deepEqual(a.details.concerns, ['price', 'location', 'choose']);
  assert.deepEqual(a.details.homes, [{ project_id: p1.id }, { name: 'Lakeside Towers', locality: 'Hebbal' }, { project_id: p2.id }]);
  assert.equal(a.details.followup_q, 'quote_excludes'); assert.equal(a.details.followup, 'Parking and the clubhouse charge');
  assert.equal(a.details.contact_channel, 'whatsapp'); assert.equal(a.details.call_opt_in, false); assert.equal(a.details.email, 'buyer@example.com');
  assert.equal(a.details.source, 'direct'); assert.equal(a.page, '#/brief/second_opinion'); assert.match(a.details.consent_at, /^\d{4}-\d\d-\d\dT/); assert.match(a.details.request_id, /^[0-9a-f-]{36}$/);
  assert.equal(a.details.consent_version, '2026-12-24-so'); assert.equal(a.project, p1.id);
  assert.ok(!FICTION.test(JSON.stringify(a)), 'no fictional example data in the request');
  assert.ok(!('eoi' in a.details) && !/developer|marketing/.test(Object.keys(a.details).join()), 'no EOI or sharing flags');
  assert.equal(step(), 'Sent'); assert.match(text(flow()), /Your reference is BL-TEST0001\./); assert.match(text(flow()), /We’ll reply on WhatsApp at 98450 12345\./);
  assert.equal(draft(), null, 'the draft is cleared once sent');
  ok('a failed save keeps every answer and allows a retry; three taps send one request; it carries source, concerns, homes, follow-up, reply choice and consent time, and nothing fictional; confirmation shows the reference only after the save');

  /* ---------- 9. No shortlist, Something else, email only, close keeps a draft, discard ---------- */
  act('close'); await tick();
  await route('#top');
  $('.hx-alt a[data-lead="second_opinion"]').click(); await tick();
  assert.equal(step(), 'Step 1 of 3'); assert.equal($$('input[name="concern"]:checked', flow()).length, 0, 'a new request starts empty');
  tickBox('concern', 'wait'); tickBox('concern', 'other'); input(form().elements.other, 'Is resale easy here?');
  submit();
  tickBox('none');
  assert.equal($('.so-homes', flow()).hidden, true);
  assert.equal(text($('#so-follow', flow()).closest('label').querySelector('span')), 'When do you need to decide? Optional');
  act('close'); await tick();
  assert.ok(draft(), 'Close keeps the draft in this tab');
  $('.hx-alt a[data-lead="second_opinion"]').click(); await tick();
  assert.equal(step(), 'Step 1 of 3', 'a resumed draft still starts with the question');
  assert.equal($('input[value="wait"]', flow()).checked, true); assert.equal(form().elements.other.value, 'Is resale easy here?');
  submit(); assert.equal($('input[name="none"]', flow()).checked, true);
  submit();
  input(form().elements.email, 'only@example.com');
  assert.match(text(flow()), /We’ll reply by email\./);
  form().elements.consent.checked = true; submit(); await tick(20);
  const b2 = sent[1];
  assert.equal(b2.phone, ''); assert.equal(b2.details.contact_channel, 'email'); assert.equal(b2.details.no_shortlist, true); assert.deepEqual(b2.details.homes, []);
  assert.equal(b2.details.concern_other, 'Is resale easy here?'); assert.equal(b2.project, null); assert.equal(b2.details.source, 'hero');
  assert.match(text(flow()), /We’ll reply by email at only@example.com\./);
  act('close'); await tick();
  $('.hx-alt a[data-lead="second_opinion"]').click(); await tick();
  tickBox('concern', 'developer');
  assert.ok(draft());
  act('discard'); assert.equal(draft(), null); assert.equal($$('input[name="concern"]:checked', flow()).length, 0, 'discard clears the answers');
  act('close'); await tick();
  ok('not shortlisted, Something else and email only work; Close keeps the draft in this tab, Discard clears it, and a sent request starts fresh');

  /* ---------- 10. YES Test answers are offered, unticked, and sent only when ticked ---------- */
  sent.length = 0;
  await route('#/yes-test/' + p3.id); await tick();
  $('[data-start=quick]').click();
  for (const x of ['yes', 'no', 'ns']) $(`[data-yt=${x}]`).click();
  $('#yt [data-lead="second_opinion"]').click(); await tick();
  assert.equal(JSON.parse(JSON.stringify(w.BLOpinion.state())).source, 'yes-test'); assert.ok(JSON.parse(JSON.stringify(w.BLOpinion.state())).homes.some(h => h.id === p3.id));
  tickBox('concern', 'developer'); submit();
  const useYes = form().elements.useYes; assert.ok(useYes, 'the YES Test answers are offered'); assert.equal(useYes.checked, false, 'only with permission');
  submit(); input(form().elements.phone, '98450 12346'); form().elements.consent.checked = true; submit(); await tick(20);
  assert.ok(!('open_items' in sent[0].details), 'not ticked, not sent');
  act('close'); await tick();
  $('#yt [data-lead="second_opinion"]').click(); await tick();
  tickBox('concern', 'developer'); submit(); tickBox('useYes'); submit();
  assert.match(text($('.so-share', flow()) || flow()), /YES Test/);
  input(form().elements.phone, '98450 12346'); form().elements.consent.checked = true; submit(); await tick(20);
  assert.match(sent[1].details.open_items, /^YES Test · /);
  act('close'); await tick();
  ok('YES Test open questions are offered unticked and sent only when the buyer ticks them');

  /* ---------- 11. Signed in: a masked account contact to confirm or change ---------- */
  sent.length = 0;
  w.BLDB = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'member@example.com' }, access_token: 't' } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'Test Member', phone: '+919845098765' } }) }) }) }) };
  d.dispatchEvent(new w.CustomEvent('bl-session')); await tick(30);
  await route('#top');
  $('.hx-alt a[data-lead="second_opinion"]').click(); await tick(30);
  tickBox('concern', 'price'); submit(); tickBox('none'); submit(); await tick(30);
  const acct = text($('.so-acct', flow()));
  assert.match(acct, /Mobile •••••• 8765/); assert.match(acct, /Email m•••@example.com/);
  assert.ok(!/9845098765|member@example\.com/.test(acct), 'the account contact is masked');
  assert.equal(form().elements.name.value, 'Test Member');
  form().elements.consent.checked = true; submit(); await tick(20);
  assert.equal(sent[0].phone, '+919845098765'); assert.equal(sent[0].details.email, 'member@example.com');
  act('close'); await tick();
  $('.hx-alt a[data-lead="second_opinion"]').click(); await tick(30);
  tickBox('concern', 'price'); submit(); tickBox('none'); submit(); await tick(30);
  act('change');
  assert.ok(form().elements.phone && form().elements.phone.value === '', 'Change opens empty fields');
  input(form().elements.email, 'other@example.com'); form().elements.consent.checked = true; submit(); await tick(20);
  assert.equal(sent[1].phone, ''); assert.equal(sent[1].details.email, 'other@example.com'); assert.equal(sent[1].details.contact_channel, 'email');
  act('close'); await tick();
  ok('signed in, the buyer confirms a masked account mobile and email, or changes them');

  /* ---------- 12. Other enquiries are unchanged ---------- */
  await route('#top');
  const before = sent.length;
  $('#abar .go') && $('#abar .go').click();
  const cb = $('[data-lead="callback"]'); cb.click(); await tick();
  assert.equal($('dialog.lsheet:not(.sosheet)').open, true, 'a call back still opens its own form');
  assert.ok($('dialog.lsheet:not(.sosheet) form.lead input[name="name"]'));
  $('dialog.lsheet:not(.sosheet) .lsx').click();
  assert.equal(sent.length, before);
  ok('call back and the other enquiry forms are unchanged');

  console.log(`Second opinion UI: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
