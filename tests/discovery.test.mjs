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

test('A firm budget leaves out homes that start above it; a flexible one marks them', () => {
  const firm = K.suggest(L, { priorities: ['time'], budget: '1.5-2', firm: true });
  assert.ok(firm.every(o => o.price <= 2));
  assert.ok(!firm.some(o => o.above));
  const flex = K.suggest(L, { priorities: ['time'], budget: '1.5-2', firm: false });
  assert.ok(flex.every(o => o.price <= 2 * (1 + K.STRETCH)));
  for (const o of flex.filter(o => o.price > 2)) assert.ok(o.above && o.reasons.some(r => /a little above your range/.test(r)));
  // Homes above the range come after homes within it
  const firstAbove = flex.findIndex(o => o.above);
  if (firstAbove >= 0) assert.ok(flex.slice(firstAbove).every(o => o.above));
});

test('Results never claim a commute, an affordable EMI or a need the buyer did not give', () => {
  const all = [];
  for (const p of K.PRIORITIES) for (const [c] of K.CONTEXT[p.id].options) for (const b of K.BUDGETS)
    for (const o of K.suggest(L, { priorities: [p.id], context: c, budget: b.id })) all.push(...o.reasons);
  const text = all.join(' | ');
  assert.doesNotMatch(text, /\b(min|minute|minutes|hour|commute|drive|km)\b/i);
  assert.doesNotMatch(text, /\b(EMI|afford|loan)\b/i);
  assert.doesNotMatch(text, /\b(garden|park|trail|quiet|metro|school|maintenance)\b/i);
  // Each reason is a budget fact, a kind of home, a stated bedroom count, a zone or a missing price
  for (const r of new Set(all)) assert.match(r, /^(Starts at|Price not listed|An? (apartment|villa|row villa|villament|plotted development)|Has \d BHK homes|In )/);
});

test('Lower purchase price sorts by the stated starting price', () => {
  const r = K.suggest(L, { priorities: ['financial'], context: 'price', budget: 'exploring' });
  const prices = r.map(o => o.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
});

test('The first priority outranks the second', () => {
  const r = K.suggest(L, { priorities: ['privacy', 'space'], context: 'independent', budget: 'exploring' });
  assert.ok(['villa', 'plot'].includes(r[0].l.type));
});

test('Refine my choices applies only what the buyer picked', () => {
  const r = K.suggest(L, { priorities: ['space'], budget: 'exploring', refine: { kinds: ['apartment'], bhk: 3, zones: ['North Bengaluru'] } });
  assert.ok(r.length > 0);
  assert.ok(r.every(o => o.l.type === 'apartment' && K.maxBhk(o.l.cfg) >= 3 && o.l.mm === 'North Bengaluru'));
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
  assert.deepEqual(K.EVENTS, ['life_profile_viewed', 'discovery_started', 'priority_completed', 'context_completed', 'budget_selected',
    'discovery_skipped', 'discovery_completed', 'results_viewed', 'property_opened', 'preferences_refined', 'enquiry_initiated']);
  // The page sends events only through eventRow
  assert.equal((src.match(/discovery_events/g) || []).length, 1);
  assert.match(src, /K\.eventRow\(sid, event/);
});

test('The database accepts the same events the page sends', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261218182655_discovery_events.sql', import.meta.url), 'utf8');
  for (const e of K.EVENTS) assert.match(sql, new RegExp(`'${e}'`));
});
