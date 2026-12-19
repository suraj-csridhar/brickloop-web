// Acceptance tests for Different lives. Different homes. (BL-005 + BL-006). Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const S = require('../stories-core.js');
const K = require('../discovery-core.js');
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
globalThis.window = {};
new Function(read('data.js'))();
const L = window.BL.listings;
const html = read('index.html'), ui = read('stories.js'), disc = read('discovery.js');

/* ---------- Stories ---------- */
test('AT-01 five stories, in order, with the brief’s labels, headlines and calls to action', () => {
  assert.deepEqual(S.STORIES.map(s => s.label), ['Time', 'Space', 'Family', 'Quiet', 'Freedom']);
  assert.deepEqual(S.STORIES.map(s => s.headline), ['Home before bedtime.', 'A room of her own.', 'Closer to the people who matter.', 'A little less noise.', 'A home without putting life on hold.']);
  assert.deepEqual(S.STORIES.map(s => s.cta), ['See what a shorter commute could give you', 'Explore homes with more space', 'Explore homes with everyday convenience', 'Explore quieter, greener homes', 'Explore homes within your comfort zone']);
  assert.deepEqual(S.STORIES.map(s => s.priorities), [['time'], ['space'], ['convenience'], ['privacy', 'greenery'], ['financial']]);
  for (const s of S.STORIES) for (const p of s.priorities) assert.ok(K.PRIORITIES.some(x => x.id === p), p);
});
test('Each story keeps its supporting copy under 30 words and has its own drawing', () => {
  for (const s of S.STORIES) assert.ok(S.words(s) < 30, `${s.id}: ${S.words(s)} words`);
  assert.equal(new Set(S.STORIES.map(s => s.art)).size, 5);
  for (const s of S.STORIES) assert.ok(read(s.art).startsWith('<svg'), s.art);
});
test('AT-20 / AT-21 one homepage section, separate from the reserved testimonials slot', () => {
  assert.equal((html.match(/id="life-stories"/g) || []).length, 1);
  assert.match(html, /<section id="stories" hidden aria-hidden="true"><\/section>/);
  assert.ok(html.indexOf('id="life-profile"') < html.indexOf('id="life-stories"') && html.indexOf('id="life-stories"') < html.indexOf('id="intelligence"'));
  assert.ok(!/testimonial|customer/i.test(S.STORIES.map(s => s.copy.join(' ')).join(' ')));
  assert.match(html, /Different lives\.<\/span> <span class="ln">Different homes/);
  assert.match(html, /The right home depends on what you want an ordinary day to look like\./);
  assert.match(html, /Life after the move/);
});
test('Homepage keeps to seven visible sections between the navigation and the footer', () => {
  const main = html.slice(html.indexOf('<main id="home-view">'), html.indexOf('</main>'));
  const secs = (main.match(/<section [^>]*>/g) || []).filter(t => !/\shidden[\s>]/.test(t));
  assert.equal(secs.length, 6);
  assert.equal((main.match(/<section /g) || []).length, 7); // including the optional client stories
});
test('AT-02 / AT-04 one story at a time, and nothing rotates by itself', () => {
  assert.match(ui, /prev\.hidden = true; next\.hidden = false;/);
  assert.ok(!/setInterval\(\s*\(\)\s*=>\s*go\(/.test(ui) && !/autoplay/i.test(ui));
  assert.match(ui, /role="tablist"/); assert.match(ui, /ArrowRight/); assert.match(ui, /touchend/);
});

/* ---------- Calculator ---------- */
const v = (current, potential, days = 5, weeks = 48) => ({ current, potential, days, weeks });
test('AT-06 120 vs 60 minutes, 5 days, 48 weeks is exactly 240 hours', () => {
  const r = S.calc(v(120, 60));
  assert.equal(r.daily, 60); assert.equal(r.weekly, 300); assert.equal(r.hours, 240);
  const d = S.describe(v(120, 60));
  assert.equal(d.big, '240 hours'); assert.equal(d.small, 'back in your year.');
  assert.equal(d.line, 'That’s an hour back on every commuting day.');
  assert.equal(d.weekly, '5 hours a week.');
  assert.deepEqual(S.defaults(), v(120, 60));
});
test('AT-07 52 working weeks gives 260 hours', () => assert.equal(S.calc(v(120, 60, 5, 52)).hours, 260));
test('AT-08 identical commutes save nothing and say so plainly', () => {
  const d = S.describe(v(75, 75));
  assert.equal(d.hours, 0); assert.equal(d.direction, 'same'); assert.equal(d.big, 'No change');
  assert.deepEqual(d.moments, []);
  assert.equal(S.describe(v(120, 60, 0)).direction, 'same');
});
test('AT-09 a longer commute shows the extra time honestly', () => {
  const d = S.describe(v(60, 90));
  assert.equal(d.direction, 'more'); assert.equal(d.hours, -120);
  assert.match(d.line, /^This move could mean 120 more hours on the road each year\./);
  assert.equal(d.big, '120 more hours'); assert.deepEqual(d.moments, []);
});
test('AT-10 every input changes the result', () => {
  const base = S.calc(v(120, 60)).hours;
  for (const alt of [v(130, 60), v(120, 50), v(120, 60, 4), v(120, 60, 5, 40)]) assert.notEqual(S.calc(alt).hours, base);
  assert.match(ui, /root\.addEventListener\('input'/);
});
test('AT-11 invalid, negative and unreasonable inputs are refused with a reason', () => {
  for (const [k, raw] of [['current', ''], ['current', 'abc'], ['current', '-5'], ['current', '9999'], ['days', '8'], ['weeks', '0'], ['weeks', '53'], ['potential', '1e3'], ['days', 'NaN']]) {
    const r = S.read(k, raw);
    assert.ok(r.error && r.value === undefined, `${k}=${raw}`);
  }
  assert.deepEqual(S.read('current', '47.6'), { value: 48 });
  assert.deepEqual(S.read('days', 0), { value: 0 });
});
test('Odd values stay exact and readable', () => {
  assert.equal(S.calc(v(47, 40)).hours, 28);
  assert.equal(S.describe(v(47, 40)).big, '28 hours');
  assert.equal(S.describe(v(50, 40, 3, 47)).big, '23.5 hours');
  assert.equal(S.duration(90), '1 hour 30 minutes');
  assert.equal(S.duration(25), '25 minutes');
});
test('Everyday moments are per day and never promise holidays', () => {
  const all = S.MOMENTS.map(m => m.text).join(' ');
  assert.ok(!/holiday|weekend|vacation|days off|trip/i.test(all));
  assert.deepEqual(S.describe(v(120, 60)).moments, ['An extra hour with your family.', 'Breakfast together before school.', 'Time for an evening walk.']);
  assert.deepEqual(S.describe(v(70, 60)).moments, []);
  assert.match(S.describe(v(120, 60)).basis, /60 minutes a day × 5 days a week × 48 weeks a year ÷ 60\./);
});
test('Starting values are labelled as assumptions and no travel time is claimed', () => {
  assert.match(ui, /illustrative assumptions\. Brickloop has not checked any travel times/);
  assert.match(ui, /never quote travel times we have not checked/);
});

/* ---------- Hand-over to the Life Profile and matching ---------- */
test('AT-12 a saved profile is never overwritten without the buyer choosing', () => {
  const saved = { priorities: ['space', 'time'], context: 'office', budget: '1.5-2', firm: true, refine: { kinds: ['apartment'] } };
  const h = S.handoff(saved, 'family');
  assert.equal(h.kind, 'conflict');
  assert.deepEqual(h.next.priorities, ['space', 'time']); assert.equal(h.next.context, 'office');
  assert.deepEqual(h.use.priorities, ['convenience', 'space']); assert.equal(h.use.context, '');
  for (const x of [h.next, h.use]) { assert.equal(x.budget, '1.5-2'); assert.equal(x.firm, true); assert.deepEqual(x.refine, { kinds: ['apartment'] }); }
  assert.equal(S.handoff(saved, 'space').kind, 'same');
  assert.equal(S.handoff({ priorities: ['greenery', 'privacy'] }, 'quiet').kind, 'same');
  assert.deepEqual(S.handoff({ priorities: [] }, 'quiet').next.priorities, ['privacy', 'greenery']);
  // Navigating stories alone touches nothing
  assert.ok(!/BLDiscovery\(\)\.fromStory|Dx\(\)\.fromStory/.test(ui.slice(ui.indexOf('function go('), ui.indexOf('const viewed'))));
});
test('Story 01 offers commute matching through the existing Work commute answer', () => {
  const h = S.handoff({ priorities: [] }, 'time', { context: 'commute' });
  assert.equal(h.kind, 'fresh'); assert.deepEqual(h.next.priorities, ['time']); assert.equal(h.next.context, 'commute');
  const r = K.suggest(L, h.next, '2026-12-19');
  assert.deepEqual(r.map(o => o.l.id), ['p01']); // only the home an advisor tagged for the work commute
  assert.match(r[0].reasons[0], /^Work commute — /);
});
test('AT-13 a firm budget still applies after a story hand-over', () => {
  const h = S.handoff({ priorities: ['space'], budget: '1.5-2', firm: true }, 'space');
  const ids = K.suggest(L, h.next, '2026-12-19').map(o => o.l.id);
  assert.ok(!ids.includes('p03') && !ids.includes('p08'));   // ₹2.52 Cr and ₹3.3 Cr are over a firm ₹2 Cr
  assert.ok(ids.includes('p01'));
});
test('AT-14 story matches come only from advisor-assigned tags', () => {
  const next = S.handoff({ priorities: [] }, 'family').next;
  const r = K.suggest(L, next, '2026-12-19');
  for (const o of r) assert.ok(o.l.life.tags.convenience, o.l.id);
  const bare = L.map(l => ({ ...l, life: { unit: l.life.unit, bhk: l.life.bhk, total: l.life.total, until: l.life.until, tags: {} } }));
  assert.equal(K.suggest(bare, next, '2026-12-19').length, 0); // type, bedrooms or price alone never qualify
});
test('AT-15 no matches lead to personal sourcing in the same journey', () => {
  const next = S.handoff({ priorities: [] }, 'freedom').next;
  assert.equal(K.suggest(L.filter(l => !l.life.tags.financial), next, '2026-12-19').length, 0);
  assert.match(disc, /Your home might be beyond our current selection\./);
  assert.match(disc, /Tell us what matters to you\. A Brickloop advisor can personally explore other options across Bengaluru\./);
  assert.match(disc, /'Find a home for me'/);
});
test('AT-16 nothing is sent to the CRM until the buyer submits an enquiry', () => {
  for (const src of [ui, read('stories-core.js')]) {
    assert.ok(!/submit_lead|rpc\/|\/rest\/v1\//.test(src));
    assert.ok(!/\bfetch\(/.test(src));
  }
});

/* ---------- Analytics ---------- */
test('AT-22 story analytics carry no personal or calculator data', () => {
  const row = K.eventRow('sid', 'calculator_adjusted', { story: 'time', current: 120, potential: 60, days: 5, weeks: 48, workplace: 'Manyata', phone: '9999999999' });
  assert.deepEqual(Object.keys(row).sort(), ['event', 'session_id', 'story']);
  assert.equal(K.eventRow('sid', 'story_viewed', { story: 'Manyata Tech Park' }).story, undefined);
  for (const e of ['lifestyle_viewed', 'story_viewed', 'story_navigated', 'story_cta_selected', 'calculator_opened', 'calculator_adjusted', 'calculator_completed', 'story_matches_viewed', 'sourcing_initiated', 'enquiry_initiated'])
    assert.ok(K.EVENTS.includes(e), e);
  // The page passes only a story name to track()
  for (const m of ui.matchAll(/track\('([a-z_]+)', \{([^}]*)\}/g)) assert.match(m[2].trim(), /^story: [^,]+$/, m[0]);
});

test('Minute inputs stay in sync and small changes never round to zero hours', () => {
  assert.equal(S.FIELDS.current.step, 1);
  assert.equal(S.FIELDS.potential.step, 1);
  assert.equal(S.describe(v(61,60,1,1)).big, '1 minute');
  assert.equal(S.describe(v(60,61,1,1)).big, '1 more minute');
});
