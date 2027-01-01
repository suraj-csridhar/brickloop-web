// BL-020: property detail pages, with stand-in listings and a stand-in database (jsdom). Nothing here touches Supabase.
// Covers: a complete real listing (gallery, facts, amenities and specifications, map, brochure, advisory tools,
// enquiry, WhatsApp and visit, share and search details), a real listing with almost nothing filled in
// (no placeholders, no invented layout), a sample listing, a home not taking enquiries, unlisted homes,
// the true cost start price, and the console fields with their checks.
const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const tick = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));
let n = 0;
const ok = msg => { n++; console.log('  ok ' + msg); };

const { window: w } = new JSDOM(file('index.html'), { url: 'https://example.org/brickloop-web/', pretendToBeVisual: true, runScripts: 'outside-only' });
w.matchMedia = () => ({ matches: true, addEventListener() {} });
w.ResizeObserver = class { observe() {} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
w.HTMLDialogElement.prototype.close = function () { this.open = false; };
w.BL_CONFIG = { previewOnly: true, analytics: false, url: 'https://db.example', key: 'public' };
w.eval(file('data.js'));

// Listings in the shape boot.js gives them after reading the database
const base = { tags: [], scene: 'apartment', size: 'm', sample: false, live: true, stage: 'under_construction', eoi: false, enquiries: true, featured: false };
const media = [
  { kind: 'photo', path: 'full/a.webp', thumb_path: 'full/a-s.webp', caption: 'Tower from the park', position: 0, width: 1600, height: 1067, review_state: 'approved' },
  { kind: 'render', path: 'full/b.webp', thumb_path: 'full/b-s.webp', caption: 'Clubhouse', position: 1, review_state: 'approved' },
  { kind: 'photo', path: 'full/c.webp', thumb_path: 'full/c-s.webp', caption: 'Lobby', position: 2, review_state: 'pending' },
  { kind: 'floor_plan', path: 'full/p.webp', thumb_path: 'full/p-s.webp', caption: '3 BHK, 1,650 sq ft', position: 3, review_state: 'approved' },
  { kind: 'brochure', path: 'full/b.pdf', file_name: 'Full Home brochure.pdf', bytes: 2400000, position: 0, review_state: 'approved' },
];
w.BL.listings = [
  { ...base, id: 'full', name: 'Full Home', dev: 'Real Developer', loc: 'Hebbal', mm: 'North Bengaluru', type: 'apartment', cfg: '3 BHK', price: '₹1.6 Cr',
    priceFrom: 16000000, priceKnown: true, status: 'Under construction', statusKnown: true, poss: 'Possession Dec 2028', rera: 'PRM/KA/RERA/1251/309/PR/000000/000000',
    checked: '2026-12-18', media, amenities: ['Clubhouse', 'Swimming pool <b>'], specs: ['Flooring: Vitrified tiles', 'Earthquake resistant RCC frame'], pin: [13.035542, 77.597022] },
  { ...base, id: 'bare', name: 'Bare Home', dev: 'Real Developer', loc: 'Whitefield', mm: 'East Bengaluru', type: 'villa', cfg: '', price: 'Price on request',
    priceKnown: false, status: 'Status to be confirmed', statusKnown: false, poss: '', rera: null, media: [], amenities: [], specs: [], pin: null, stage: 'ready_to_move' },
  { ...base, id: 'shut', name: 'Shut Home', dev: 'Real Developer', loc: 'Yelahanka', mm: 'North Bengaluru', type: 'apartment', cfg: '2 BHK', price: '₹90 L',
    priceKnown: true, status: 'Ready to move', statusKnown: true, poss: 'Occupancy certificate received', enquiries: false, media: [], amenities: [], specs: [], pin: null },
  { ...w.BL.listings[0], amenities: [], specs: [], pin: null },
];
for (const x of ['plates', 'possession', 'stories-core', 'lead', 'opinion', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery', 'clients']) w.eval(file(x + '.js'));
const $ = (s, r = w.document) => r.querySelector(s), $$ = (s, r = w.document) => [...r.querySelectorAll(s)];
const go = async h => { w.location.hash = '#top'; await tick(); w.location.hash = h; await tick(); await tick(); };
const meta = k => (w.document.head.querySelector(`meta[name="${k}"],meta[property="${k}"]`) || {}).content;

(async () => {
  await tick(60);

  /* ---------- A real listing with everything filled in ---------- */
  await go('#home/full');
  const v = $('#prop-view');
  assert.equal(v.hidden, false);
  assert.equal($('#p-h', v).textContent, 'Full Home');
  assert.match($('.xp-l', v).textContent, /Hebbal, North Bengaluru · By Real Developer/);
  assert.match($('.xp-price', v).textContent, /From₹1.6 CrIndicative starting price/);
  // 30 Dec 2026 listing simplification: six sections; the facts row keeps the same four facts
  assert.deepEqual($$('.lnav nav button', v).map(x => x.dataset.to), ['p-over', 'p-why', 'p-dev', 'p-homes', 'p-loc', 'p-docs']);
  assert.deepEqual($$('.xp-facts dt', v).map(x => x.textContent), ['Configurations', 'Expected possession', 'Status', 'K-RERA']);
  assert.match($('#p-over', v).textContent, /Prices are indicative and not all-inclusive/);
  assert.equal($('.xp-facts', v).style.getPropertyValue('--n'), '4');
  assert.match($('.xp-facts', v).textContent, /Expected possessionDecember 2028.*Under construction.*PRM\/KA\/RERA/);
  ok('a real listing shows name, developer, location, configuration, price, possession, status and K-RERA');

  assert.equal($$('.xg [data-ph]:not(.xg-all)', v).length, 2, 'approved photo and render only; the pending photo stays off');
  assert.equal($$('.xg .mtag', v).length, 1, 'the render is labelled');
  assert.match($('.xg-big img', v).getAttribute('srcset'), /a-s\.webp 640w, .*a\.webp 1600w/);
  assert.equal($('.xg-big img', v).getAttribute('fetchpriority'), 'high');
  $('.xg-all', v).click(); await tick();
  assert.equal($('.lbox').open, true);
  assert.equal($('.lbox .lbn').textContent, '1 of 2');
  $('.lbox [data-lb="1"]').click();
  assert.match($('.lbox figcaption').textContent, /^Developer render: Clubhouse/);
  $('.lbox [data-lb="0"]').click();
  ok('the gallery shows approved media only, labels renders, uses thumbnails and opens full screen');

  assert.equal($$('.xplans [data-fp]', v).length, 1);
  assert.ok(!$('#cfg', v) && !$('.cfg-tabs', v), 'no invented room layout on a real listing');
  assert.match($('#p-homes .xdev', v).textContent, /Configurations3 BHK/);
  assert.ok($('#p-homes [data-lead="price"][data-project="full"]', v), 'price sheet request for this home');
  // 30 Dec 2026: no brochure or floor plan download; the brochure is requested by email
  assert.ok(!$('.xp-doc', v) && !$('a[download]', v) && !/listing-brochures/.test(v.innerHTML), 'no brochure download');
  assert.ok($('#p-docs [data-lead="brochure"][data-project="full"]', v), 'brochure and floor plans by email');
  ok("floor plan previews show, the brochure is offered by email only, and there is no schematic layout on a real listing");

  const feat = $('#p-dev', v);
  assert.equal($('#p-dev-h', v).textContent, 'The development');
  assert.ok($('details.xspecs', feat), 'specifications open on request');
  assert.deepEqual($$('.xam li', feat).map(x => x.textContent), ['Clubhouse', 'Swimming pool <b>'], 'text is escaped');
  assert.deepEqual($$('.xspec dt', feat).map(x => x.textContent), ['Flooring']);
  assert.deepEqual($$('.xspec dd', feat).map(x => x.textContent), ['Vitrified tiles', 'Earthquake resistant RCC frame']);
  assert.match($('.xp-proof', v).textContent, /checked these details on 18 Dec 2026/);
  ok('amenities and specifications show as listed, with the date they were checked');

  const frame = $('.mapreal iframe', v);
  assert.match(frame.src, /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=77\.585022%2C13\.023542%2C77\.609022%2C13\.047542&layer=mapnik&marker=13\.035542%2C77\.597022$/);
  assert.equal(frame.getAttribute('loading'), 'lazy');
  assert.match($('.mapopen a', v).href, /google\.com\/maps\/search\/\?api=1&query=13\.035542%2C77\.597022/);
  assert.ok(!$('svg.map', v), 'no schematic map when there is a real one');
  assert.ok(!$('#p-assess-body', v) && !/Brickloop Score/.test(v.textContent), '30 Dec: the Brickloop Score waits for Phase 2');
  assert.ok($('#p-docs [data-lead="second_opinion"]', v), 'second opinion in Documents and enquiry');
  ok('a listing with a map pin shows a real map and a link to open it; the score is off the page and the second opinion stays');

  const tools = $$('.xtools a:not(.wa)', v).map(a => a.getAttribute('href'));
  assert.deepEqual(tools, ['#/yes-test/full', '#/true-cost/full']); // 30 Dec: Compare is off the customer site
  assert.ok(!$('a[href^="#/compare"]', v), 'no Compare link on the property page');
  // 1 Jan 2027: the page leads with the brochure and layouts by email, then Speak to an advisor; a site visit stays a link.
  assert.ok($('#p-ask form[data-intent="brochure"]', v), 'the brochure request form beside the page');
  assert.ok($('.lnav [data-lead="brochure"][data-project="full"]', v), 'Request brochure & layouts in the bar');
  assert.ok($('#p-ask [data-lead="callback"][data-project="full"]', v) && $('#p-ask [data-lead="site_visit"][data-project="full"]', v), 'Speak to an advisor and Book a site visit beside it');
  const wa = $('#p-docs a.wa', v);
  assert.equal(wa.href, 'https://wa.me/916362880197?text=' + encodeURIComponent('Hi Brickloop, I would like to know more about Full Home.'));
  assert.match($('#p-ask .lalt', v).textContent, /WhatsApp us/);
  assert.equal($('#abWa').href, wa.href, 'the phone bar WhatsApp names the home too');
  ok('YES Test and True Cost links, the brochure form, Speak to an advisor, a site visit and WhatsApp are all on the page');

  assert.equal(w.document.title, 'Full Home · Brickloop');
  assert.match(meta('description'), /^Full Home by Real Developer in Hebbal, North Bengaluru\. 3 BHK\. From ₹1\.6 Cr\. Under construction\. K-RERA PRM/);
  assert.equal(meta('og:url'), 'https://example.org/brickloop-web/#home/full');
  assert.equal(meta('og:image'), 'https://db.example/storage/v1/object/public/listing-images/full/a.webp');
  const ld = JSON.parse($('#bl-ld').textContent);
  assert.equal(ld['@type'], 'Residence');
  assert.deepEqual(ld.geo, { '@type': 'GeoCoordinates', latitude: 13.035542, longitude: 77.597022 });
  assert.equal(ld.address.addressLocality, 'Hebbal');
  assert.ok($('meta[name="robots"][content*="noindex"]', w.document.head), 'the site stays out of search while under review');
  ok('each home has its own address, title, description, preview image and structured data');

  /* ---------- A real listing with almost nothing filled in ---------- */
  await go('#home/bare');
  assert.ok(!$('.xg', v), 'no drawing in place of photos');
  assert.equal($('.xp-price', v).textContent, 'Price on request');
  // 30 Dec 2026: what the listing does not state reads "Not yet confirmed", so it is never mistaken for a checked fact
  // 1 Jan 2027 (BL-03): the stage is a confirmed Ready to move, so possession says so; everything else is unconfirmed
  assert.deepEqual($$('.xp-facts dd', v).map(x => x.textContent), ['Not yet confirmed', 'Ready to move', 'Not yet confirmed', 'Not yet confirmed']);
  assert.match($('.xp-proof', v).textContent, /has not yet checked these details/);
  assert.doesNotMatch(v.textContent, /To be checked|Status to be confirmed|Not applicable|Bedroom 1|schematic until/);
  assert.ok(!$('#p-dev .xam', v) && /not yet confirmed/.test($('#p-dev', v).textContent), 'no empty amenities list; says what is not confirmed');
  assert.match($('#p-why', v).textContent, /not yet published its reasons/);
  assert.ok(!$('.xp-doc', v) && !$('.xplans', v));
  assert.ok($('svg.map', v) && /Schematic, not to scale/.test($('.mapbox', v).textContent), 'schematic map, labelled');
  assert.ok($('#p-homes [data-lead="price"]', v), 'price sheet request still offered');
  assert.equal($('#bl-ld').textContent.includes('Bare Home'), true);
  assert.doesNotMatch(meta('description'), /request|confirmed/);
  assert.ok(!w.document.head.querySelector('meta[property="og:image"]'), 'no preview image when there is no photo');
  ok('missing details read Not yet confirmed: no invented layout, empty lists or stand-in pictures');

  /* ---------- A home not taking enquiries ---------- */
  await go('#home/shut');
  assert.match($('#p-ask-h', v).textContent, /Not taking enquiries/);
  assert.ok(!$('[data-lead="site_visit"]', v) && !$('[data-lead="price"]', v) && !$('[data-lead="brochure"]', v) && !$('a.wa', v));
  assert.ok($('.lnav [data-lead="callback"]', v), 'asks about similar homes instead');
  ok('a home not taking enquiries offers a call about similar homes and no visit, price or WhatsApp button');

  /* ---------- A sample listing keeps its labelled sample treatment ---------- */
  await go('#home/p01');
  assert.match($('.eyebrow', v).textContent, /Sample listing/);
  assert.ok($('.xg .etch', v) && $('#cfg svg.plan', v), 'sample drawing and schematic layout stay as before');
  assert.equal(w.document.title, 'Raintree Court, sample listing · Brickloop');
  assert.ok(!$('#bl-ld'), 'no structured data for a sample');
  assert.match(meta('description'), /^Sample listing\. /);
  ok('a sample listing is still labelled and keeps its drawings');

  /* ---------- Unlisted homes and other pages ---------- */
  await go('#home/not-published-or-delisted');
  assert.equal(v.hidden, true);
  assert.match($('#page-view').textContent, /no longer listed/);
  assert.ok(!$('#bl-ld'));
  assert.equal(meta('description'), 'Brickloop Advisors helps you find, assess and buy a home in Bengaluru.');
  // BL-026: other pages go back to the site's own share card from index.html; no listing photo stays behind.
  const ogi = w.document.head.querySelector('meta[property="og:image"]');
  assert.ok(!ogi || /\/og-image\.jpg$/.test(ogi.content), 'no listing photo left as the preview image');
  ok('a home that is not published (or was delisted) is never shown, and its search details are cleared');

  /* ---------- True cost and compare from the page ---------- */
  await go('#/true-cost/full');
  assert.equal($('#tc-base').value, '16000000');
  assert.equal($('#tcready').checked, false);
  assert.match($('.tcfor').textContent, /For Full Home\. Starts from its indicative price/);
  assert.match($('#tcout').textContent, /All-in cost/);
  await go('#/true-cost/bare');
  assert.equal($('#tc-base').value, '');
  assert.equal($('#tcready').checked, true, 'ready to move: no GST');
  assert.match($('#tcout').textContent, /Enter a quoted price/);
  await go('#/compare/full');
  assert.equal(w.location.hash, '#/homes', '30 Dec: an old Compare link opens all homes');
  assert.ok(!$('.ctable') && !$('[data-cmp]'), 'no Compare table or Compare buttons');
  ok('True Cost starts from the home\'s stated price (or asks for the quote), and an old Compare link opens all homes');

  /* ---------- Console: the property page fields ---------- */
  let role = 'listings_editor';
  const rows = [{ id: 'full', name: 'Full Home', developer: 'Real Developer', locality: 'Hebbal', micro_market: 'North Bengaluru', home_type: 'apartment',
    sales_stage: 'under_construction', listing_state: 'draft', is_sample: false, accepts_enquiries: true, sources: ['https://rera.karnataka.gov.in'],
    checked_on: '2026-12-18', updated_at: 1, amenities: ['Clubhouse'], specifications: [], map_lat: 13.035542, map_lng: 77.597022 }];
  const saved = [];
  const sb = {
    auth: { onAuthStateChange() {}, getSession: async () => ({ data: { session: { user: { id: 'fixture' } } } }) },
    from(name) {
      const f = {};
      const q = {
        select() { return q; }, gte() { return q; }, lte() { return q; }, not() { return q; }, is() { return q; }, order() { return q; }, limit() { return q; }, eq(k, x) { f[k] = x; return q; }, in() { return q; }, or() { return q; },
        insert(row) { saved.push(row); return Promise.resolve({}); },
        update(row) { f.row = row; return q; },
        maybeSingle() { const r = rows.find(x => x.id === f.id && x.updated_at === f.updated_at); if (r) { Object.assign(r, f.row, { updated_at: r.updated_at + 1 }); saved.push(f.row); } return Promise.resolve({ data: r }); },
        // QA 23 Dec: these checks predate the builder master, so the stand-in has no builders table (the old free-text Developer field).
        then(res, rej) { return Promise.resolve(name === 'user_roles' ? { data: [{ role }] } : name === 'projects' ? { data: structuredClone(rows) } : name === 'builders' ? { data: null, error: { message: 'relation "public.builders" does not exist' } } : { data: [] }).then(res, rej); },
      };
      return q;
    },
    async rpc() { return { data: null }; },
  };
  w.BLHooks = w.BLHooks || {};
  w.supabase = { createClient: () => sb };
  w.confirm = () => true;
  w.eval(file('account.js')); await tick();
  w.location.hash = '#/console/listings'; await tick(60);
  $('[data-edit]').click(); await tick();
  assert.equal($('#lf-amenities').value, 'Clubhouse');
  assert.equal($('#lf-pin').value, '13.035542, 77.597022');
  $('#lf-amenities').value = 'Clubhouse\n\n  Swimming pool  ';
  $('#lf-specifications').value = 'Flooring: Vitrified tiles';
  $('#lf-pin').value = '77.597022, 13.035542';
  $('.lform button[type=submit]').click(); await tick();
  assert.match($('.lform .done').textContent, /inside Karnataka/);
  assert.equal(saved.length, 0, 'a swapped pin is not sent');
  $('#lf-amenities').value = 'x'.repeat(121);
  $('#lf-pin').value = '';
  $('.lform button[type=submit]').click(); await tick();
  assert.match($('.lform .done').textContent, /120 characters/);
  $('#lf-amenities').value = 'Clubhouse\n\n  Swimming pool  ';
  $('#lf-pin').value = '13.0355421, 77.5970229';
  $('.lform button[type=submit]').click(); await tick(40);
  assert.deepEqual([...saved[0].amenities], ['Clubhouse', 'Swimming pool']);
  assert.deepEqual([...saved[0].specifications], ['Flooring: Vitrified tiles']);
  assert.equal(saved[0].map_lat, 13.035542); assert.equal(saved[0].map_lng, 77.597023);
  $('[data-edit]').click(); await tick();
  $('#lf-pin').value = '';
  $('.lform button[type=submit]').click(); await tick(40);
  assert.equal(saved[1].map_lat, null); assert.equal(saved[1].map_lng, null);
  ok('the console edits amenities, specifications and the map pin, and refuses a swapped pin or an overlong line');

  // An older database without the columns: no fields shown and none sent
  rows.forEach(r => { delete r.amenities; delete r.specifications; delete r.map_lat; delete r.map_lng; });
  w.location.hash = '#/homes'; await tick(); w.location.hash = '#/console/listings'; await tick(60);
  $('[data-edit]').click(); await tick();
  assert.ok(!$('#lf-detail'));
  $('.lform button[type=submit]').click(); await tick(40);
  assert.ok(!('amenities' in saved[saved.length - 1]) && !('map_lat' in saved[saved.length - 1]));
  ok('before the database change, the console shows no property page fields and sends none');

  console.log(`Property detail tests passed (${n})`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => w.close());
