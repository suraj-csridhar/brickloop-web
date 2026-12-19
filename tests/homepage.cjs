// BL-016R regression tests: the simplified homepage, navigation, retired routes, lead capture and the
// empty and populated selection. Run: node tests/homepage.cjs (needs jsdom). Nothing is sent anywhere:
// BLDemoLead stands in for the database and the real listings below are test fixtures only.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const html = file('index.html');
// The scripts boot.js loads, in its order (discovery-core.js is admin-only and comes with account.js)
const SCRIPTS = ['data', 'plates', 'lead', 'app', 'assess', 'pages', 'eoi', 'v5', 'clients'];

function site(listings) {
  const { window: w } = new JSDOM(html, { url: 'https://example.org/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const sent = [], errors = [];
  w.addEventListener('error', e => errors.push(e.message));
  w.matchMedia = () => ({ matches: true, addEventListener() {} });
  w.ResizeObserver = class { observe() {} };
  w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.HTMLDialogElement.prototype.close = function () { this.open = false; };
  w.fetch = async () => ({ ok: true, json: async () => [] }); // no published client stories
  w.BL_CONFIG = { url: 'https://invalid.example', key: 'x', analytics: false };
  w.BLDemoLead = async a => { sent.push(a); return 'QA123'; };
  w.eval(file('data.js'));
  // What boot.js leaves behind after the database answers
  w.BL.listings = listings;
  w.BL.source = 'live';
  for (const x of SCRIPTS.slice(1)) w.eval(file(x + '.js'));
  const $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)];
  const route = hash => new Promise(resolve => { w.addEventListener('hashchange', resolve, { once: true }); w.location.hash = hash; });
  return { w, $, $$, sent, errors, route };
}
const real = i => ({
  id: 'r0' + i, name: 'Test Residency ' + i, dev: 'Test Developer', loc: 'Hebbal', mm: 'North Bengaluru', type: 'apartment',
  cfg: '3 BHK', price: '₹1.5 Cr onwards', status: 'Under construction', poss: 'Possession Dec 2028', tags: ['uc'],
  sample: false, live: true, enquiries: true, media: i === 7 ? [{ kind: 'photo', path: 'r07/cover.jpg', position: 0 }] : [],
});
const tick = () => new Promise(r => setTimeout(r, 20));
const ok = name => console.log('  ok ' + name);

(async () => {
  /* ---------- Empty selection: nothing real is published (all ten database projects are samples today) ---------- */
  {
    const { w, $, $$, sent, errors, route } = site([]);
    const main = $('#home-view');
    // Sections, in order: hero, selection, requirements, testimonials (hidden without published entries)
    assert.deepEqual($$('#home-view > section').map(s => s.id), ['top', 'discover', 'requirements', 'stories']);
    assert.equal($('#vh-h').textContent.replace(/\s+/g, ' ').trim(), 'Not Every Property Deserves Your YES.');
    assert.match($('.opening .intro').textContent, /^Independent real estate advice\. A considered selection of properties\.$/);
    assert.equal($('#top img'), null, 'no illustration in the hero');
    assert.equal($('.hx-go').textContent.trim().replace(/\s*→$/, ''), 'Explore Our Selection');
    assert.equal($('.hx-sec').textContent.trim(), 'Tell Us What You Need');
    assert.equal($('#sel-h').textContent, 'A Selection Worth Considering.');
    assert.equal($('#req-h').textContent, "Didn't Find What You're Looking For?");
    ok('hero, selection, requirements and testimonials in the specified order and words');

    for (const gone of ['life-profile', 'life-stories', 'intelligence', 'rail', 'lpStage', 'lsBook', 'advisor'])
      assert.equal(w.document.getElementById(gone), null, gone);
    assert.ok(!/YES Test|32 checks|Decision Note|true cost|Compare|Life Profile|Different lives|commute/i.test(main.textContent));
    assert.equal(w.BLStories, undefined); assert.equal(w.BLDiscovery, undefined);
    ok('no Life Profile, stories, calculator, carousel, comparison or assessment promotion on the homepage');

    // Navigation: three public destinations, no sign-in, no duplicates
    assert.deepEqual($$('#mainnav a').map(a => [a.textContent, a.getAttribute('href')]), [['Properties', '#/homes'], ['About', '#/about'], ['Contact', '#/contact']]);
    assert.equal($$('.gnav a.cta, .gnav .btn').length, 0);
    $('.menu').click(); assert.equal($('.menu').getAttribute('aria-expanded'), 'true');
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); assert.equal($('.menu').getAttribute('aria-expanded'), 'false');
    ok('desktop and mobile menu: Properties, About, Contact; Escape closes the menu');

    // Empty state
    const st = $('#catalog-status');
    assert.equal(st.hidden, false);
    assert.match(st.textContent, /Our selection is being updated\./);
    assert.match(st.textContent, /Tell us what you're looking for, and we'll help you find suitable options\./);
    assert.equal($('.sel-ec').textContent.trim(), 'Share Your Requirements');
    assert.equal($('#selection').children.length, 0);
    assert.equal($('#selAll').hidden, true);
    ok('empty selection shows the specified empty state and no sample inventory');

    // CTAs reach working places: the selection heading and the requirements form
    $('.hx-go').click(); assert.equal(w.document.activeElement, $('#sel-h'));
    $('.hx-sec').click(); assert.equal(w.document.activeElement, $('#homeLead input[name="name"]'));
    $('.sel-ec').click(); assert.equal(w.document.activeElement, $('#homeLead input[name="name"]'));
    ok('both hero CTAs and the empty-state CTA lead to working destinations');

    // Footer: essentials only, with the verified business details
    const foot = $('footer').textContent;
    for (const t of ['+91 63628 80197', 'info@brickloop.co.in', 'GSTIN 29KENPS1135D1Z6', 'PRM/KA/RERA/1251/446/AG/250514/005771', 'Privacy notice', 'WhatsApp', 'Properties', 'About', 'Contact'])
      assert.ok(foot.includes(t), t);
    assert.ok(!/Zones|Life Profile|YES Test|Decision Note|true cost|My account|Lifestyle/i.test(foot));
    assert.equal($$('footer a[href="#/homes"]').length, 1);
    ok('footer keeps contact, GST, RERA and privacy, and drops the retired groups');

    // Requirements form: short, consent required, WhatsApp or phone preference kept
    const fm = $('#homeLead form.lead'), f = fm.elements;
    assert.equal(fm.dataset.intent, 'shortlist');
    assert.equal($('#homeLead button[type=submit]').textContent, 'Share your requirements');
    assert.deepEqual([...fm.querySelectorAll('[required]')].map(x => x.name), ['name', 'phone', 'consent']);
    assert.deepEqual([...fm.querySelectorAll('input[name=reach]')].map(x => x.value), ['whatsapp', 'phone']);
    const submit = () => fm.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    f.name.value = 'Test Person'; f.phone.value = '98765'; submit(); await tick();
    assert.equal(sent.length, 0); assert.match($('#homeLead .done').textContent, /2 things to fix/);
    f.phone.value = '9876543210'; submit(); await tick();
    assert.equal(sent.length, 0, 'nothing is sent without consent');
    f.consent.checked = true; f.reach[1].checked = true; submit(); await tick();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].intent, 'shortlist'); assert.equal(sent[0].consent, true); assert.equal(sent[0].details.contact_channel, 'phone');
    ok('requirements form validates, needs consent and keeps the WhatsApp or phone choice (stub, nothing sent)');

    // Retired homepage anchors and public routes
    await route('#life-profile'); assert.equal($('#home-view').hidden, false);
    for (const [hash, title] of [['#/yes-test', 'Page unavailable'], ['#/yes-test/p01', 'Page unavailable'], ['#/decision-note/mine', 'Page unavailable'], ['#/true-cost', 'Page unavailable']]) {
      await route(hash);
      assert.equal($('#page-view').hidden, false, hash);
      assert.match($('#page-view h1').textContent, /no longer available/, hash);
      assert.ok($('#page-view a[href="#/homes"]') && $('#page-view a[href="#/contact"]'), hash);
      assert.match(w.document.title, new RegExp(title));
    }
    await route('#/compare/p01,p02');
    assert.equal(w.location.hash, '#/homes'); assert.match(w.document.title, /Properties/);
    assert.equal($$('[data-cmp], #cmpTray').length, 0);
    await route('#/how-we-assess'); assert.match($('#page-view').textContent, /32/);
    await route('#home/p01'); assert.match($('#page-view').textContent, /Our selection is being updated/, 'a sample listing link gets the empty state');
    await route('#/homes'); assert.match($('#page-view').textContent, /Our selection is being updated[\s\S]*Share Your Requirements/);
    for (const hash of ['#/about', '#/contact', '#/privacy', '#/zones', '#/journal', '#/nothing-here']) {
      await route(hash); assert.ok($('#page-view h1'), hash);
    }
    assert.ok(!/decision-note|yes-test|true-cost/.test(await (async () => { await route('#/about'); return $('#page-view').innerHTML; })()));
    w.history.back(); await tick(); w.history.forward(); await tick();
    assert.deepEqual(errors, []);
    ok('retired routes show a controlled page, compare opens Properties, other routes work, no script errors');
    w.close();
  }

  /* ---------- Populated selection: seven real listings (fixtures) ---------- */
  {
    const { w, $, $$, sent, errors, route } = site([1, 2, 3, 4, 5, 6, 7].map(real));
    const cards = $$('#selection .card');
    assert.equal(cards.length, 6, 'at most six on the homepage');
    assert.match(cards[0].textContent, /Test Residency 7/, 'listings with photographs come first');
    assert.equal($$('#selection .card img.etch').length, 0, 'no illustrations stand in for photographs');
    assert.equal($$('#selection .plate.nophoto').length, 5);
    assert.ok(cards.every(c => /View property/.test(c.textContent) && /Hebbal/.test(c.textContent) && /3 BHK/.test(c.textContent) && /₹1\.5 Cr/.test(c.textContent)));
    assert.ok(!/Sample/.test($('#selection').textContent));
    assert.equal($('#catalog-status').hidden, true);
    assert.equal($('#selAll').hidden, false);
    ok('six featured cards with photo or labelled no-photo panel, location, configuration, price and View property');

    await route('#/homes');
    assert.equal($$('#hres .card, #hres .hrow').length, 7, 'Properties lists every published listing');
    assert.equal($$('[data-cmp]').length, 0);
    await route('#home/r03');
    assert.equal($('#prop-view').hidden, false);
    assert.ok($('#prop-view .xg .plate.nophoto'));
    assert.ok(!/YES Test/.test($('#prop-view').textContent));
    const pf = $('#p-ask form.lead');
    assert.equal(pf.dataset.intent, 'site_visit'); assert.equal(pf.dataset.project, 'r03');
    pf.elements.name.value = 'Test Person'; pf.elements.phone.value = '9876543210'; pf.elements.consent.checked = true;
    pf.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick();
    assert.equal(sent.length, 1); assert.equal(sent[0].project, 'r03'); assert.equal(sent[0].details.contact_channel, 'whatsapp');
    assert.deepEqual(errors, []);
    ok('Properties page, property page and property-specific enquiry still work (stub, nothing sent)');
    w.close();
  }
  console.log('Homepage, navigation, routes and lead capture passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
