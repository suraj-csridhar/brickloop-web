// BL-022: published testimonials on the public site (jsdom, stand-in database). Nothing here touches Supabase.
// Covers the property page slot (linked testimonials only, order, photo or none, no property name repeated, escaping,
// empty and error states, an older database, a late answer from the previous home, a direct link that draws the
// page before clients.js arrives) and changes reaching the homepage and property page when the visitor comes back.
// tests/testimonials-console.cjs covers the homepage query and card; tests/public-testimonials-db.cjs the row rules.
// Usage: NODE_PATH=<folder with jsdom> node tests/public-testimonials.cjs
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
w.BL_CONFIG = { analytics: false, url: 'https://db.example', key: 'public' };
w.eval(file('data.js'));

const base = { tags: [], scene: 'apartment', size: 'm', sample: false, live: true, stage: 'under_construction', eoi: false, enquiries: true, featured: false,
  dev: 'Real Developer', mm: 'North Bengaluru', type: 'apartment', cfg: '3 BHK', price: '₹1.6 Cr', priceKnown: true, status: 'Under construction',
  statusKnown: true, poss: '', media: [], amenities: [], specs: [], pin: null };
w.BL.listings = [{ ...base, id: 'full', name: 'Full Home', loc: 'Hebbal' }, { ...base, id: 'bare', name: 'Bare Home', loc: 'Whitefield' }];

// Stand-in for the public REST endpoint: what the row rules let a visitor read.
const PHOTO = 'testimonials/11111111-2222-4333-8444-555555555555.webp';
let stories = [
  { id: 'a', byline: 'Featured Client, Hebbal', quote: 'They checked the <b>khata</b> first.', state: 'published', featured: true, position: 2, project_id: 'full', photo_path: PHOTO, service: 'home_search', given_on: '2026-11-04', project: { name: 'Full Home' } },
  { id: 'b', byline: 'Second Client', quote: 'No pressure at all.', state: 'published', featured: false, position: 1, project_id: 'full', photo_path: null, service: null, given_on: null, project: { name: 'Full Home' } },
  { id: 'c', byline: 'Elsewhere', quote: 'Another home.', state: 'published', featured: false, position: 1, project_id: 'bare', project: { name: 'Bare Home' } },
];
const asked = [];
let mode = 'ok', hold = null;
w.fetch = async url => {
  url = String(url);
  if (!/client_stories/.test(url)) return { ok: false, status: 404, json: async () => ({}) };
  asked.push(url);
  if (mode === 'down') throw new Error('offline');
  if (mode === 'older' && /project_id|featured/.test(url)) return { ok: false, status: 400, json: async () => ({}) };
  if (hold && url.includes(hold.id)) await hold.wait;
  const p = new URL(url).searchParams, only = (p.get('project_id') || '').replace(/^eq\./, '');
  let rows = stories.filter(r => r.state === 'published' && (!only || r.project_id === only));
  if (mode === 'leaky') rows = stories; // a misbehaving answer: the page must still drop what does not belong
  rows = [...rows].sort((x, y) => (y.featured - x.featured) || (x.position - y.position) || x.id.localeCompare(y.id)).slice(0, 3);
  return { ok: true, status: 200, json: async () => rows.map(r => ({ ...r })) };
};

const $ = (s, r = w.document) => r.querySelector(s), $$ = (s, r = w.document) => [...r.querySelectorAll(s)];
const go = async h => { w.location.hash = h; await tick(); await tick(); };
const slot = () => $('#p-said');
const back = async () => { w.document.dispatchEvent(new w.Event('visibilitychange')); await tick(); await tick(); };

(async () => {
  // A shared link to a home: the page is drawn before clients.js arrives (boot.js loads it last).
  w.location.hash = '#home/full';
  for (const x of ['plates', 'stories-core', 'stories', 'review-core', 'lead', 'saved', 'app', 'assess', 'pages', 'eoi', 'v5', 'discovery-core', 'discovery']) w.eval(file(x + '.js'));
  await tick();
  assert.equal($('#prop-view').hidden, false);
  assert.equal(slot().hidden, true, 'the slot starts empty and hidden');
  assert.equal(slot().innerHTML, '');
  w.eval(file('clients.js'));
  await tick(); await tick();
  assert.equal(slot().hidden, false);
  ok('a direct link to a home fills its testimonials once clients.js arrives');

  const q = asked.find(u => /project_id=eq\.full/.test(u));
  assert.ok(q, 'asks for this home only');
  assert.match(q, /state=eq\.published/);
  assert.match(q, /order=featured\.desc,position\.asc,id\.asc&limit=3/);
  assert.ok(!/consent|permission|edited_by|approved_by|updated_at/.test(q), 'never asks for consent or staff fields');
  ok('the property query asks for published entries of this home, featured first then by order, and no private fields');

  const cards = $$('.bl-case', slot());
  assert.equal(cards.length, 2);
  assert.match(cards[0].textContent, /They checked the <b>khata<\/b> first\./, 'quote shown as text, not markup');
  assert.equal($('b', cards[0]), null);
  assert.match(cards[0].textContent, /Featured Client, Hebbal/);
  assert.match(cards[0].textContent, /Finding a home · November 2026/);
  assert.ok(!/Full Home/.test(slot().textContent), 'the property name is not repeated on its own page');
  assert.match($('img.bl-face', cards[0]).src, /storage\/v1\/object\/public\/listing-images\/testimonials\//);
  assert.ok(cards[0].classList.contains('has-pic'));
  assert.equal($('img', cards[1]), null, 'no photograph: no image and no placeholder');
  assert.ok(!cards[1].classList.contains('has-pic'));
  assert.equal($('.bl-about', cards[1]), null, 'no service or date: no empty details line');
  assert.equal($('#p-said-h').textContent, 'In their own words.');
  assert.equal(slot().getAttribute('aria-labelledby'), 'p-said-h');
  ok('cards show name, words, service, month and photo where given; missing photo or details leave nothing behind');

  await go('#home/bare');
  assert.deepEqual($$('.bl-case', slot()).map(c => $('.bl-by', c).firstChild.textContent), ['Elsewhere']);
  stories = stories.filter(r => r.id !== 'c');
  await go('#top'); await go('#home/bare');
  assert.equal(slot().hidden, true);
  assert.equal(slot().innerHTML, '');
  ok('a home with no published testimonials shows no section at all');

  mode = 'leaky';
  stories.push({ id: 'd', byline: 'Draft Client', quote: 'Not yet approved.', state: 'draft', featured: false, position: 1, project_id: 'bare' });
  await go('#top'); await go('#home/bare');
  assert.equal(slot().hidden, true, 'a draft or another home\'s entry is never drawn, even if it comes back');
  mode = 'ok';
  ok('drafts and testimonials of other homes are dropped even from a wrong answer');

  for (const m of ['down', 'older']) {
    mode = m;
    await go('#top'); await go('#home/full');
    assert.equal(slot().hidden, true, m);
    assert.equal(slot().innerHTML, '', m);
  }
  mode = 'ok';
  ok('offline, or a database without BL-021: no section and no stand-in content');

  // A slow answer for the home the visitor already left must not land on the next one.
  let release; hold = { id: 'project_id=eq.full', wait: new Promise(r => { release = r; }) };
  await go('#top'); w.location.hash = '#home/full'; await tick();
  w.location.hash = '#home/bare'; await tick(); await tick();
  release(); hold = null; await tick(); await tick();
  assert.match($('#p-h').textContent, /Bare Home/);
  assert.equal(slot().dataset.project, 'bare');
  assert.equal(slot().hidden, true, 'Full Home testimonials did not land on Bare Home');
  ok('a late answer for the previous home is ignored');

  // Changes in the Team console reach visitors when they come back to the tab.
  await go('#top'); await go('#home/full');
  assert.equal($$('.bl-case', slot()).length, 2);
  stories.find(r => r.id === 'a').state = 'draft'; // Unpublish
  await back();
  assert.equal($$('.bl-case', slot()).length, 1);
  stories.find(r => r.id === 'b').featured = true; stories.find(r => r.id === 'b').position = 5;
  stories.push({ id: 'e', byline: 'New Client', quote: 'Just published.', state: 'published', featured: false, position: 1, project_id: 'full' });
  await back();
  assert.deepEqual($$('.bl-case .bl-by', slot()).map(b => b.firstChild.textContent), ['Second Client', 'New Client'], 'featured first, then order');
  stories.forEach(r => { r.state = 'archived'; });
  await back();
  assert.equal(slot().hidden, true);
  ok('publishing, unpublishing, featuring and archiving show on the property page when the visitor comes back');

  stories.push({ id: 'f', byline: 'Home Client', quote: 'On the homepage.', state: 'published', featured: false, position: 1, project_id: null });
  await go('#top');
  assert.equal($('#stories').hidden, false);
  assert.match($('#stories').textContent, /On the homepage\./);
  stories.find(r => r.id === 'f').state = 'draft';
  await back();
  assert.equal($('#stories').hidden, true);
  assert.equal($('#stories').innerHTML, '');
  ok('the homepage section follows publishing and unpublishing, and hides when nothing is published');

  console.log(`Public testimonial tests passed (${n})`);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
