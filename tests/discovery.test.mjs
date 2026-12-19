// Acceptance tests for the Life Profile rules (BL-003 revision). Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const K = require('../discovery-core.js');
const src = readFileSync(new URL('../discovery.js', import.meta.url), 'utf8');

// The bundled sample listings, as the site shapes them
globalThis.window = {};
new Function(readFileSync(new URL('../data.js', import.meta.url), 'utf8'))();
const L = window.BL.listings;

test('Step 1 offers the six priorities in the spec wording', () => {
  assert.deepEqual(K.PRIORITIES.map(p => p.label),
    ['More time', 'More space', 'More privacy', 'More greenery', 'More convenience', 'More financial freedom']);
});

test('Step 2 asks one question per first priority, in the spec wording', () => {
  const want = {
    time: ['Where does most of your time go?', ['Work commute', 'School runs', 'Everyday errands']],
    space: ['What are you missing today?', ['Extra bedroom', 'Home office', 'Larger living area', 'Outdoors']],
    privacy: ['What does privacy mean to you?', ['Fewer neighbours', 'Quiet surroundings', 'Independent living']],
    greenery: ['Where would you spend a Sunday morning?', ['Private garden', 'Walking trail', 'Nearby park']],
    convenience: ['What should be closer?', ['Work', 'Schools', 'Metro', 'Everyday essentials']],
    financial: ['What would put you at ease?', ['Lower EMI', 'Lower maintenance', 'Lower purchase price']],
  };
  for (const [k, [q, o]] of Object.entries(want)) {
    assert.equal(K.CONTEXT[k].q, q);
    assert.deepEqual(K.CONTEXT[k].options.map(x => x[1]), o);
  }
});

test('Step 3 budgets and the button use the spec wording', () => {
  assert.deepEqual(K.BUDGETS.map(b => b.label), ['Under ₹1 Cr', '₹1–1.5 Cr', '₹1.5–2 Cr', '₹2–3 Cr', '₹3–5 Cr', '₹5 Cr+', "I'm still exploring"]);
  assert.match(src, />Show me homes</);
  assert.match(src, /What's your comfortable budget\?/);
  assert.match(src, /What would you like more of\?/);
  assert.match(src, /Refine my choices/);
  assert.match(src, /Want to see how long your commute could take\?/);
});

test('The three example headlines match the spec, in either order', () => {
  assert.equal(K.headline(['time', 'space']), 'A little more time. A little more room.');
  assert.equal(K.headline(['space', 'time']), 'A little more time. A little more room.');
  assert.equal(K.headline(['privacy', 'greenery']), 'A quieter corner of Bengaluru.');
  assert.equal(K.headline(['space', 'financial']), 'Room to grow, within your comfort zone.');
});

test('Every one- or two-priority choice has a headline', () => {
  const ids = K.PRIORITIES.map(p => p.id);
  for (const a of ids) {
    assert.ok(K.headline([a]));
    for (const b of ids) if (a !== b) assert.ok(K.headline([a, b]), `${a}+${b}`);
  }
});

test('Prices and bedrooms are read only from what the listing states', () => {
  assert.equal(K.priceCr('₹1.6 Cr'), 1.6);
  assert.equal(K.priceCr('₹68 L'), 0.68);
  assert.equal(K.priceCr('Price on request'), null);
  assert.equal(K.maxBhk('2, 3 and 4 BHK'), 4);
  assert.equal(K.maxBhk('1,200 to 2,400 sq ft plots'), null);
});

const run = (p, listings = L) => K.suggest(listings, p, '2026-12-19');
const profile = { priorities: ['space'], context: 'office', budget: 'u1', firm: true };
const quote = (total, until = '2027-01-01') => ({ ...L[0], life: { ...L[0].life, total, until } });

test('Firm under ₹1 Cr excludes the boundary, expired and missing quotes from matches', () => {
  const rows = run(profile, [quote(10000000), quote(9999999), quote(8000000, '2026-12-18'), quote(null), quote(11000000)]);
  assert.deepEqual(rows.map(o => o.group), ['full', 'check', 'check']);
  assert.equal(rows[0].price, 0.9999999);
  assert.ok(rows.slice(1).every(o => o.price === null));
  assert.equal(run({ ...profile, budget: '1.5-2' }, [quote(20000000)])[0].group, 'full');
  assert.equal(run({ ...profile, budget: '1.5-2' }, [quote(20000001)]).length, 0);
});

test('Flexible budget keeps alternatives separate and caps stretch at 15%', () => {
  const rows = run({ ...profile, firm: false }, [quote(11500000), quote(11500001), quote(9500000)]);
  assert.deepEqual(rows.map(o => o.group), ['full', 'stretch']);
});

test('Changing the answer changes the homes, without inferring benefits from type or BHK', () => {
  for (const [id, context, expected] of [['time','commute','p01'], ['privacy','quiet','p05'],
    ['greenery','park','p07'], ['convenience','metro','p08'], ['space','office','p01']]) {
    assert.deepEqual(run({ priorities: [id], context }).map(o => o.l.id), [expected]);
  }
  assert.equal(run({ priorities: ['financial'], context: 'maintenance' }).length, 0);
  assert.equal(run(profile, [{ ...quote(100), life: null }, { ...quote(100), listing_state: 'delisted' }]).length, 0);
});

test('Full matches precede partial ones. Primary wins partial ties and missing facts are named', () => {
  const p = { priorities: ['greenery', 'privacy'], context: 'garden' };
  const rows = run(p);
  assert.deepEqual(rows.map(o => o.group), ['full','full','partial']);
  assert.match(rows.at(-1).reasons.join(' '), /Still to check.*Private garden/);
  const pair = ['privacy','space'];
  assert.equal(run({ priorities: pair })[0].l.id, 'p02');
  assert.equal(run({ priorities: pair.reverse() })[0].l.id, 'p01');
});

test('Refinements apply to the quoted configuration and never borrow bedrooms from another unit', () => {
  const refine = { kinds: ['apartment'], bhk: 3, zones: ['North Bengaluru'] };
  assert.equal(run({ priorities: ['space'], refine }).length, 1);
  assert.equal(run({ priorities: ['space'], refine: { ...refine, bhk: 4 } }).length, 0);
  assert.equal(run({ priorities: ['space'], refine: { ...refine, stages: ['ready'] } }).length, 0);
});

test('Lower price sorts only homes tagged for that answer by current all-in cost', () => {
  const listings = [L[3], { ...L[3], life: { ...L[3].life, total: 6000000 } }, L[0]];
  assert.deepEqual(run({ priorities: ['financial'], context: 'price' }, listings).map(o => o.price), [0.6, 0.78]);
});

test('An EMI is worked out only from terms the buyer gives', () => {
  assert.equal(K.emi(0, 9, 20), null);
  assert.equal(Math.round(K.emi(10000000, 9, 20)), 89973);
});

test('Analytics rows carry only the allowed fields, never answers', () => {
  const row = K.eventRow('sid', 'budget_selected', { step: 3, elapsed_ms: 5000, budget: '2-3', priorities: ['time'], context: 'commute', place: 'Manyata', phone: '9999999999' });
  assert.deepEqual(Object.keys(row).sort(), ['elapsed_ms', 'event', 'session_id', 'step']);
  for (const k of Object.keys(row)) assert.ok(K.FIELDS.includes(k));
  assert.equal(K.eventRow('sid', 'my_budget_is_2cr'), null);
  assert.deepEqual(K.EVENTS.slice(0, 11), ['life_profile_viewed', 'discovery_started', 'priority_completed', 'context_completed', 'budget_selected',
    'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined', 'enquiry_initiated']);
  // BL-005 stories: only the new events may carry a story, so the existing events keep working before the database change
  assert.equal(K.eventRow('sid', 'results_viewed', { story: 'time' }).story, undefined);
  // The page sends events only through eventRow
  assert.equal((src.match(/discovery_events/g) || []).length, 1);
  assert.match(src, /K\.eventRow\(sid, event/);
});

test('The database accepts the same events the page sends', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261218182655_discovery_events.sql', import.meta.url), 'utf8');
  for (const e of K.EVENTS.slice(0, 11)) assert.match(sql, new RegExp(`'${e}'`));
  const bl5 = readFileSync(new URL('../supabase/migrations/20261219090000_lifestyle_stories.sql', import.meta.url), 'utf8');
  for (const e of K.EVENTS) assert.match(bl5, new RegExp(`'${e}'`));
});
