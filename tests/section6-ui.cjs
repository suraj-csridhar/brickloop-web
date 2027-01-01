// Section 6 (23 Dec 2026): the new menu, Land Acquisition and Retail Leasing pages, enquiry routing and Our Partners,
// in jsdom with the bundled sample listings. Enquiries go to a stand-in (BLDemoLead); nothing reaches Supabase or the CRM.
// Usage: node tests/section6-ui.cjs   (needs jsdom; NODE_PATH may point at it)
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = name => fs.readFileSync(name, 'utf8');

const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
let wide = true;
w.matchMedia = q => ({ matches: /min-width: 901px/.test(q) ? wide : /max-width/.test(q) ? !wide : false, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.requestAnimationFrame = f => setTimeout(f, 0);
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
w.BL_CONFIG = { previewOnly: true, analytics: false };
const sent = [];
let failNext = 0;
w.BLDemoLead = async a => { if (failNext) { failNext--; throw new Error('status 503'); } sent.push(JSON.parse(JSON.stringify(a))); return 'BL-TEST' + String(sent.length).padStart(4, '0'); };
for (const x of ['nav', 'data', 'plates', 'stories-core', 'lead', 'opinion', 'app', 'collections', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));

const d = w.document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
const key = (el, k) => el.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const route = hash => new Promise(res => { if (w.location.hash === hash) return res(); w.addEventListener('hashchange', () => setTimeout(res, 5), { once: true }); w.location.hash = hash; });
const tick = () => new Promise(r => setTimeout(r, 5));
const submit = fm => fm.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const change = el => el.dispatchEvent(new w.Event('change', { bubbles: true }));
let n = 0; const ok = m => { n++; console.log('  ok ' + m); };

(async () => {
  /* ---------- 1. Navigation (1 Jan 2027: Homes, YES Test, True Cost, Retail Leasing, About, Speak to us) ---------- */
  const nav = $('#mainnav');
  const top = [...nav.children].map(el => el.matches('.ng') ? $('.ngb', el).textContent.trim() + ' ▾' : el.textContent.trim());
  assert.deepEqual(top, ['Home', 'Homes', 'YES Test', 'True Cost', 'Retail Leasing', 'About ▾', 'Speak to us']);
  assert.equal($('.gnav .cta').textContent.trim(), 'Speak to us');
  assert.equal($('.gnav .logo').getAttribute('href'), '#top');
  const acct = $('#acctLink');
  assert.ok(acct && acct.closest('.gnav') && !acct.closest('#mainnav') && $('svg', acct) && acct.textContent.trim() === 'Sign in');
  const items = id => $$(`#${id} a`).map(a => [a.textContent.trim(), a.getAttribute('href')]);
  // Land Advisory keeps its page and its name, under About (and in the footer); no Compare, Decision Note or Life Profile item
  assert.deepEqual(items('ng-about'), [['About', '#/about'], ['Land Advisory', '#/land-acquisition'], ['Our Partners', '#/partners'], ['Credentials', '#/about/credentials']]);
  assert.ok(!/Compare|Decision Note|Life Profile|Land Acquisition/.test(nav.textContent));
  assert.equal($('a[href="#discover"]', nav).textContent, 'Homes');
  ok('the header reads Logo · Homes · YES Test · True Cost · Retail Leasing · About ▾ · Speak to us · account icon; Land Advisory is under About');

  const ab = $('#ngb-about'), al = $('#ng-about');
  assert.equal(ab.getAttribute('aria-expanded'), 'false'); assert.equal(al.hidden, true);
  ab.click();
  assert.equal(ab.getAttribute('aria-expanded'), 'true'); assert.equal(al.hidden, false);
  d.body.click();
  assert.equal(al.hidden, true, 'a click elsewhere closes the menu');
  ab.focus(); key(ab, 'ArrowDown');
  assert.equal(al.hidden, false); assert.equal(d.activeElement.textContent, 'About');
  key(d.activeElement, 'ArrowDown'); assert.equal(d.activeElement.textContent, 'Land Advisory');
  key(d.activeElement, 'End'); assert.equal(d.activeElement.textContent, 'Credentials');
  key(d.activeElement, 'ArrowDown'); assert.equal(d.activeElement.textContent, 'About', 'wraps round');
  key(d.activeElement, 'Escape');
  assert.equal(al.hidden, true); assert.equal(d.activeElement, ab, 'Escape returns focus to About');
  ab.focus(); key(ab, 'ArrowUp'); assert.equal(d.activeElement.textContent, 'Credentials');
  key(d.activeElement, 'Escape'); assert.equal(d.activeElement, ab);
  ok('About opens and closes by click, Down, Up, Home, End and Escape, with focus back on the button');

  // Speak to us opens a call-back form that goes to the CRM (Suraj, 1 Jan 2027)
  $('.gnav .cta').click();
  assert.equal($('dialog.lsheet form.lead').dataset.intent, 'callback'); assert.equal($('#lsh-h').textContent, 'Speak to us');
  $('dialog.lsheet .lsx').click();
  ok('Speak to us opens the call-back form');

  // Phones: the groups fold open inside the Menu panel; Escape closes the open group first, then the panel
  wide = false;
  $('.menu').click();
  assert.ok(nav.classList.contains('open'));
  ab.click(); assert.equal(al.hidden, false);
  $('a', al).focus(); ab.focus(); // moving focus does not close it on a phone
  assert.equal(al.hidden, false);
  key($('a', al), 'Escape');
  assert.equal(al.hidden, true); assert.ok(nav.classList.contains('open'), 'first Escape closes only the group');
  key(ab, 'Escape');
  assert.ok(!nav.classList.contains('open'), 'second Escape closes the panel');
  assert.ok($('.mcta', nav), 'Speak to us is inside the phone menu');
  wide = true;
  ok('on phones the groups fold open inside the Menu panel, keep focus, and Escape closes the group, then the panel');

  /* ---------- 2. Service pages and deep links ---------- */
  await route('#/land-acquisition');
  const pv = $('#page-view');
  assert.equal(pv.hidden, false); assert.match(d.title, /^Land Advisory/);
  const landActs = $$('[data-lead="land_acquisition"]', pv).map(b => [b.textContent, b.dataset.role]);
  assert.deepEqual(landActs, [['Offer land', 'landowner'], ['Share a land requirement', 'developer']]);
  for (const t of ['Land sourcing', 'Outright purchases', 'Aggregation', 'Joint development', 'Feasibility review', 'Negotiation', 'Transaction coordination'])
    assert.ok(pv.textContent.includes(t), t);
  assert.equal($('[data-speak]').getAttribute('href'), '#/contact?service=land');
  assert.equal($('[data-speak]').dataset.msg, 'Please call me about Land Advisory.', 'the call back says which service');
  assert.ok(!$('select[name="budget"], [data-filter], .hfilters', pv), 'no listing filters');
  await route('#/retail-leasing');
  assert.deepEqual($$('[data-lead="retail_leasing"]', pv).map(b => [b.textContent, b.dataset.role]), [['Find a location', 'occupier'], ['Offer a property', 'owner']]);
  for (const t of ['Site selection', 'Tenant sourcing', 'Build-to-suit (BTS)', 'Long leases']) assert.ok(pv.textContent.includes(t), t);
  assert.equal($('[data-speak]').getAttribute('href'), '#/contact?service=retail');
  await route('#/about/credentials');
  assert.ok($('#credentials', pv) && $('#credentials', pv).textContent.includes('PRM/KA/RERA/1251/446/AG/250514/005771'));
  await tick();
  assert.equal(d.activeElement, $('#credentials', pv), 'Credentials is focused');
  assert.ok($('#ngb-about').classList.contains('on'), 'About is marked as the current group');
  assert.equal($('[data-speak]').getAttribute('href'), '#/contact');
  for (const h of ['#/homes', '#/how-we-assess', '#/yes-test', '#/decision-note', '#/about', '#/compare', '#/true-cost', '#/journal', '#/privacy']) {
    await route(h); assert.ok(!/not found/i.test(d.title), h + ' still opens');
  }
  ok('#/land-acquisition and #/retail-leasing explain the services with two actions each; Credentials opens the registration; existing deep links still open');

  /* ---------- 3. Our Partners ---------- */
  await route('#/partners');
  const groups = $$('.pt-group', pv).map(g => [$('h2', g).textContent, $$('li', g).map(li => li.textContent)]);
  assert.deepEqual(groups.map(g => g[0]), ['Residential channel partners', 'Land advisory relationships', 'Retail leasing, build-to-suit (BTS) and long lease']);
  assert.deepEqual(groups.map(g => g[1].length), [20, 20, 3]);
  groups.forEach(([t, names]) => assert.equal(new Set(names).size, names.length, 'no duplicate in ' + t));
  assert.ok(groups[0][1].includes('Capstone') && groups[1][1].includes('Capstone'));
  assert.equal($$('img', pv).filter(i => i.closest('.pt-grid')).length, 0, 'no logos approved, so names are text');
  const P = w.BLPages.partners.list;
  assert.equal(P.length, 34); assert.equal(new Set(P.map(p => p.name)).size, 34);
  assert.deepEqual(Object.keys(P.find(p => p.name === 'Capstone').groups).sort(), ['land', 'residential']);
  assert.ok(!/exclusive partner|endorsed by|deals closed|transactions closed/i.test(pv.textContent));
  await route('#top');
  assert.equal($('#ptLogos').hidden, true); assert.equal($('#partnersRow a').getAttribute('href'), '#/partners');
  ok('Our Partners shows 20 residential, 20 land and 3 retail names (34 companies, Capstone in two groups), text in place of unapproved logos; the homepage row is the link alone');

  /* ---------- 4. Enquiries ---------- */
  await route('#/land-acquisition');
  const actions = [['land_acquisition', 'landowner', 'land'], ['land_acquisition', 'developer', 'land'], ['retail_leasing', 'occupier', 'retail'], ['retail_leasing', 'owner', 'retail']];
  for (const [intent, role, svc] of actions) {
    await route(intent === 'land_acquisition' ? '#/land-acquisition' : '#/retail-leasing');
    $(`[data-lead="${intent}"][data-role="${role}"]`).click();
    const dlg = $('.lsheet'); assert.ok(dlg.open);
    assert.equal($('input[data-svc]:checked', dlg).value, svc);
    const fm = $('form.lead', dlg), f = fm.elements;
    assert.equal($('input[name="role"]:checked', fm).value, role);
    f.name.value = 'Test ' + role; f.phone.value = '98450' + String(10000 + sent.length).slice(-5); f.location.value = 'Hoskote';
    if (intent === 'land_acquisition') { f.extent.value = '2.5'; f.extent_unit.value = 'Acres'; f.structure.value = 'Joint development'; }
    else { f.area_sqft.value = '2500'; f.lease_type.value = 'Long lease'; f.timeline.value = 'Flexible'; }
    f.consent.checked = true;
    const before = sent.length;
    submit(fm); await tick();
    assert.equal(sent.length, before + 1, 'sent ' + role);
    const a = sent[sent.length - 1];
    assert.equal(a.intent, intent); assert.equal(a.details.service, intent); assert.equal(a.details.role, role);
    assert.equal(a.details.location, 'Hoskote'); assert.equal(a.consent, true); assert.ok(a.consent_wording.length > 20);
    assert.ok(a.details.consent_version && a.details.contact_channel); assert.match(a.page, /^#\//);
    if (intent === 'land_acquisition') assert.deepEqual([a.details.extent, a.details.extent_unit, a.details.structure], ['2.5', 'Acres', 'Joint development']);
    else assert.deepEqual([a.details.area_sqft, a.details.lease_type, a.details.timeline], ['2500', 'Long lease', 'Flexible']);
    assert.ok(!('budget' in a.details) && !('area' in a.details));
    assert.ok($('.lok', dlg), 'confirmation shown');
    dlg.close();
  }
  ok('all four service actions open the form with the service and role chosen, and send service, role, answers, page and consent');

  // Role changes the labels; switching service clears the other service's answers and keeps the contact details
  await route('#/land-acquisition');
  $('[data-role="landowner"]').click();
  let dlg = $('.lsheet'), fm = $('form.lead', dlg);
  assert.match($('[data-by-role]', fm).textContent, /Where is the land/);
  const dev = $('input[name="role"][value="developer"]', fm); dev.checked = true; change(dev);
  assert.match($('[data-by-role]', fm).textContent, /Where do you need land/);
  fm.elements.name.value = 'Switch Person'; fm.elements.email.value = 'switch@example.com'; fm.elements.location.value = 'Old answer';
  const retail = $('input[data-svc][value="retail"]', dlg); retail.checked = true; change(retail);
  fm = $('form.lead', dlg);
  assert.equal(fm.dataset.intent, 'retail_leasing'); assert.equal(fm.elements.location.value, '', 'location cleared');
  assert.equal(fm.elements.name.value, 'Switch Person'); assert.equal(fm.elements.email.value, 'switch@example.com');
  assert.ok(!fm.elements.consent.checked, 'consent is ticked again for the new request');
  assert.equal($('#lsh-h', dlg).textContent, 'Retail Leasing');
  const homes = $('input[data-svc][value="homes"]', dlg); homes.checked = true; change(homes);
  fm = $('form.lead', dlg);
  assert.equal(fm.dataset.intent, 'callback'); assert.ok(fm.elements.budget && !fm.elements.role, 'Homes is the call back form');
  dlg.close();
  ok('the role changes the questions’ wording; switching service clears unrelated answers, keeps name, mobile and email, and asks for consent again');

  // Missing answers, no way to reach them, failure and retry, and one request sent once
  await route('#/contact?service=land');
  const cf = () => $('#page-view form.lead');
  assert.equal($('#page-view input[data-svc]:checked').value, 'land');
  // The visit remembers the last mobile and email (lead.js); clear them to check the missing-contact message.
  let f = cf().elements; f.name.value = 'Check Person'; f.phone.value = ''; f.email.value = ''; f.consent.checked = true;
  const count = sent.length;
  submit(cf()); await tick();
  assert.equal(sent.length, count);
  for (const k of ['role', 'location', 'extent', 'extent_unit', 'structure', 'phone']) assert.ok($(`#${cf().dataset.fid}-${k}-e`).textContent, k + ' error shown');
  f.email.value = 'only.email@example.com'; $('input[name="role"][value="landowner"]', cf()).checked = true;
  f.location.value = 'Sarjapur'; f.extent.value = '0'; f.extent_unit.value = 'Guntas'; f.structure.value = 'Land aggregation';
  submit(cf()); await tick();
  assert.equal(sent.length, count); assert.match($(`#${cf().dataset.fid}-extent-e`).textContent, /number/);
  f.extent.value = '12';
  failNext = 1;
  submit(cf()); await tick();
  assert.equal(sent.length, count, 'the failed try sent nothing');
  assert.match($('.done', cf()).textContent, /could not send/i);
  assert.equal(f.location.value, 'Sarjapur'); assert.equal(f.email.value, 'only.email@example.com'); assert.equal($('button[type=submit]', cf()).disabled, false);
  submit(cf()); await tick();
  assert.equal(sent.length, count + 1, 'the retry sent it');
  const em = sent[sent.length - 1];
  assert.equal(em.phone, ''); assert.equal(em.details.email, 'only.email@example.com'); assert.equal(em.details.contact_channel, 'email');
  await route('#/contact?service=land'); await route('#/about'); await route('#/contact?service=land');
  f = cf().elements; f.name.value = 'Check Person'; f.phone.value = ''; f.email.value = 'only.email@example.com'; $('input[name="role"][value="landowner"]', cf()).checked = true;
  f.location.value = 'Sarjapur'; f.extent.value = '12'; f.extent_unit.value = 'Guntas'; f.structure.value = 'Land aggregation'; f.consent.checked = true;
  submit(cf()); await tick();
  assert.equal(sent.length, count + 1, 'the same request is not sent twice'); assert.match($('#page-view .lok').textContent, /not sent it twice/);
  ok('missing answers and a missing mobile or email are shown beside the fields; a failure keeps every answer and a retry sends once; a repeat is not sent again');

  // Signed in: the account's details are used and the visitor only ticks consent
  w.BLDB = { auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'u1', email: 'acct@example.com' } } } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'Account Holder', phone: '+919900011122' } }) }) }) }) };
  d.dispatchEvent(new w.Event('bl-session')); await tick();
  await route('#/about'); await route('#/contact?service=retail');
  assert.equal($('#page-view input[data-svc]:checked').value, 'retail');
  let sf = cf();
  assert.equal(sf.dataset.acct, '1'); assert.equal($('.lme', sf).hidden, true); assert.match($('.lwho-t', sf).textContent, /Account Holder/);
  const own = $('input[name="role"][value="owner"]', sf); own.checked = true; change(own);
  sf.elements.location.value = 'HSR Layout'; sf.elements.area_sqft.value = '3000'; sf.elements.lease_type.value = 'Standard lease'; sf.elements.timeline.value = '6 to 12 months';
  sf.elements.consent.checked = true;
  submit(sf); await tick();
  const sa = sent[sent.length - 1];
  // As before Section 6: the account fills the name and mobile; an email typed earlier in this visit is kept over the account's.
  assert.equal(sa.full_name, 'Account Holder'); assert.equal(sa.phone, '+919900011122'); assert.equal(sa.details.email, 'only.email@example.com');
  assert.equal(sa.details.role, 'owner');
  // Switching service keeps the signed-in form folded
  await route('#/about'); await route('#/contact?service=retail');
  const lnd = $('#page-view input[data-svc][value="land"]'); lnd.checked = true; change(lnd);
  assert.equal(cf().dataset.acct, '1'); assert.equal($('.lme', cf()).hidden, true);
  ok('signed in, the account’s name, mobile and email are used and folded away, also after switching service');

  // The contact page still offers Homes, Land Advisory or Retail Leasing (Homes first)
  await route('#/about'); await route('#/contact');
  assert.deepEqual($$('#page-view input[data-svc]').map(i => i.value), ['homes', 'land', 'retail']);
  assert.equal($('#page-view input[data-svc]:checked').value, 'homes'); assert.equal(cf().dataset.intent, 'callback');
  ok('the contact page offers a choice of Homes, Land Advisory or Retail Leasing (Homes first, the existing form)');

  // Homes flow unchanged: with no home matching, "Tell us your requirements" (1 Jan 2027) gives the same shortlist form
  await route('#top');
  assert.ok(!$('#homeLead'), 'no inline form on the homepage');
  $('#c-first_look [data-lead="launch_alert"]').click(); $('dialog.lsheet .lsx').click();
  const bud = $('[data-df="budget"]'); bud.value = '0-100'; change(bud);
  const typ = $('[data-df="type"]'); typ.value = 'farm'; change(typ);
  $('.cl-none [data-lead="shortlist"]').click();
  const hf = $('dialog.lsheet form.lead');
  assert.equal(hf.dataset.intent, 'shortlist');
  console.log(`Section 6 UI: ${n} checks passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
