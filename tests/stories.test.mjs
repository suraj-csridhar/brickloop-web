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
// The stories now sit inside the Life Profile (homepage, 23 Dec): discovery.js draws the story and the calculator.
const html = read('index.html'), disc = read('discovery.js'), ui = disc;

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
test('Stories live inside the Life Profile: no separate section, and old links lead there', () => {
  assert.equal((html.match(/id="life-stories"/g) || []).length, 0);
  assert.ok(!/href="#life-stories"/.test(html));
  assert.ok(!/stories\.js/.test(html.replace(/stories-core\.js/g, '')));
  assert.match(html, /<section id="stories" hidden aria-hidden="true"><\/section>/);
  assert.ok(!/testimonial|customer/i.test(S.STORIES.map(s => s.copy.join(' ')).join(' ')));
  assert.match(disc, /Life after the move/);
  assert.match(read('app.js'), /MOVED = \{ 'life-stories': 'life-profile' \}/);
});
test('Homepage keeps the 30 Dec order: hero, Selection, difference, tools, call to action (Our businesses removed 31 Dec)', () => {
  const main = html.slice(html.indexOf('<main id="home-view">'), html.indexOf('</main>'));
  const secs = (main.match(/<section [^>]*>/g) || []).filter(t => !/\shidden[\s>]/.test(t));
  assert.deepEqual(secs.map(t => /id="([^"]+)"/.exec(t)[1]), ['top', 'discover', 'intelligence', 'tools', 'advisor']);
  assert.equal((main.match(/<section /g) || []).length, 6); // including the optional client stories
  assert.ok(!/id="life-profile"/.test(main) && !/id="homeLead"/.test(main), 'no Life Profile or enquiry form on the homepage');
});
test('The story follows the first priority, with the calculator for More time and no tool for More space', () => {
  assert.equal(S.forPriority('time').headline, 'Home before bedtime.');
  assert.equal(S.toolFor('time'), 'calculator');
  assert.equal(S.forPriority('space').id, 'space');
  assert.equal(S.toolFor('space'), null); // no space comparison tool exists yet
  assert.equal(S.forPriority('privacy').id, 'quiet'); assert.equal(S.forPriority('greenery').id, 'quiet');
  assert.equal(S.forPriority('convenience').id, 'family'); assert.equal(S.forPriority('financial').id, 'freedom');
  assert.equal(S.forPriority('nothing'), null);
  for (const p of K.PRIORITIES) assert.ok(S.forPriority(p.id), p.id);
  assert.match(disc, /S\.priorities\[0\] \? k\.forPriority\(S\.priorities\[0\]\)/);
  assert.ok(!/setInterval/.test(disc) && !/autoplay/i.test(disc));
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
  for (const src of [read('stories-core.js')]) {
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
  for (const m of ui.matchAll(/track\('((?:story_viewed|calculator_[a-z]+))', \{([^}]*)\}/g)) assert.match(m[2].trim(), /^story: [^,]+$/, m[0]);
});

test('Minute inputs stay in sync and small changes never round to zero hours', () => {
  assert.equal(S.FIELDS.current.step, 1);
  assert.equal(S.FIELDS.potential.step, 1);
  assert.equal(S.describe(v(61,60,1,1)).big, '1 minute');
  assert.equal(S.describe(v(60,61,1,1)).big, '1 more minute');
});
