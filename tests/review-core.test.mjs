// Sections 7 to 10: the rules behind the review journey, the compact form, saved homes and partner rows.
// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const R = require('../review-core.js');

// The 32 checks as the site has them (assess.js), read without a browser
const src = readFileSync(new URL('../assess.js', import.meta.url), 'utf8');
const CHECKS = JSON.parse('[' + src.slice(src.indexOf('const CHECKS = [') + 16, src.indexOf('];', src.indexOf('const CHECKS = ['))).trim().replace(/,$/, '') + ']');

test('the 32 checks are read, and the three quick checks are registration, the full price and the commute', () => {
  assert.equal(CHECKS.length, 32);
  assert.deepEqual(R.QUICK.map(n => CHECKS[n - 1].s), ['Promoter, phase, K-RERA', 'All-in cost', 'Access and commute today']);
});

test('"What are you deciding today?" offers three decisions, each tied to the moments in the checks', () => {
  assert.deepEqual(R.DECISIONS.map(d => d[0]), ['visit', 'negotiate', 'pay']);
  assert.deepEqual(R.decisionOf('pay')[2], ['visit', 'negotiate', 'pay']);
});

test('visit readiness and payment readiness are worked out apart, and say they are self-reported', () => {
  const answers = Object.fromEntries(CHECKS.filter(c => c.when === 'visit').map(c => [c.n, 'yes']));
  const r = R.readiness(CHECKS, answers);
  assert.equal(r.visit.state, 'clear');
  assert.equal(r.payment.state, 'unchecked');
  assert.equal(r.visit.selfReported, true);
  assert.match(R.READY_SAYS.visit.clear, /on your answers/);
});

test('a serious Red: a gate check answered No stops payment however strong everything else is', () => {
  const all = Object.fromEntries(CHECKS.map(c => [c.n, 'yes']));
  all[1] = 'no'; // Khata, a gate check
  const r = R.readiness(CHECKS, all);
  assert.equal(r.payment.state, 'stop');
  assert.deepEqual(r.payment.stops, [1]);
  const lead = R.leadItem(CHECKS, all, 'visit'); // even when deciding only whether to visit, it comes first
  assert.equal(lead.check.n, 1); assert.equal(lead.serious, true); assert.match(lead.next, /Pay nothing until this is fixed/);
});

test('incomplete evidence: Not sure and unanswered questions never read as done', () => {
  const a = { 6: 'yes', 19: 'ns' };
  const r = R.readiness(CHECKS, a);
  assert.equal(r.payment.state, 'open');
  const lead = R.leadItem(CHECKS, a, 'negotiate');
  assert.equal(lead.check.n, 19); assert.equal(lead.answer, 'ns');
  const none = R.leadItem(CHECKS, {}, 'visit');
  assert.equal(none.answer, null); assert.equal(none.check.when, 'visit');
});

test('an outside project: the share summary carries the typed name and only the answers given', () => {
  const s = R.shareSummary(CHECKS, { homeName: 'Lakeview Towers (outside our selection)', decision: 'pay', answers: { 1: 'no', 6: 'yes' } });
  assert.equal(s.home, 'Lakeview Towers (outside our selection)');
  assert.deepEqual(s.lines, ['Khata: No', 'Promoter, phase, K-RERA: Yes']);
  assert.equal(s.decision, 'Whether to pay an EOI or booking amount');
});

test('a revised quote reopens a Decision Note; an old note is marked stale', () => {
  const now = new Date('2026-12-23T10:00:00Z');
  assert.deepEqual(R.noteStatus({ sharedAt: '2026-12-01', homes: [{ attached: 'v1', latest: 'v1' }], now }), { reopened: false, stale: false, reasons: [] });
  const re = R.noteStatus({ sharedAt: '2026-12-01', homes: [{ attached: 'v1', latest: 'v2' }], now });
  assert.equal(re.reopened, true); assert.equal(re.stale, true); assert.match(re.reasons[0], /revised assessment/);
  assert.equal(R.noteStatus({ sharedAt: '2026-08-01', homes: [], now }).stale, true);
  assert.equal(R.noteStatus({ sharedAt: '2026-12-01', homes: [{ quotesUntil: ['2026-12-10'] }], now }).stale, true);
});

test('one contact field: a mobile offers WhatsApp or a phone call, an email goes by email; the consent names the channel', () => {
  assert.equal(R.contactKind('98450 12345'), 'mobile'); assert.equal(R.contactKind('+44 7700 900123'), 'mobile');
  assert.equal(R.contactKind('a@b.co'), 'email'); assert.equal(R.contactKind('12345'), 'invalid'); assert.equal(R.contactKind(''), 'empty');
  assert.deepEqual(R.channelsFor('mobile'), ['whatsapp', 'phone']); assert.deepEqual(R.channelsFor('email'), ['email']);
  assert.equal(R.consentText('my home search', 'whatsapp'), 'I agree that Brickloop may contact me by WhatsApp about my home search.');
  assert.match(R.consentText('my request', 'phone'), /by a phone call about my request/);
});

test('a signed-in contact is masked', () => {
  assert.equal(R.mask('+919900011122'), '+91••••••1122');
  assert.equal(R.mask('member@example.com'), 'me••••@example.com');
  assert.doesNotMatch(R.mask('+919900011122'), /99000/);
});

test('merging device saves into an account: ask first, keep account saves, skip duplicates, keep withdrawn ones on the device', () => {
  const plan = R.mergePlan(['a', 'b', 'gone', 'b', '../x'], ['b', 'c'], ['a', 'b', 'c']);
  assert.deepEqual(plan.add, ['a']); assert.deepEqual(plan.already, ['b']); assert.deepEqual(plan.keep, ['gone']);
  assert.deepEqual(plan.clearAfter, ['a', 'b']);
  assert.deepEqual(R.cleanIds(['ok-1', 'BAD ID', 5, 'ok-1']), ['ok-1']);
  assert.equal(R.MAX_COMPARE, 3);
});

test('partner rows: land shows up to six, retail only its three, confidential and empty rows are left out', () => {
  const mk = (name, groups) => ({ name, groups });
  const list = [mk('A', { land: 0 }), mk('B', { land: 1, residential: 0 }), mk('C', { residential: 1 }), ...'DEFGH'.split('').map((x, i) => mk(x, { land: i + 2 })), mk('Jio-BP', { retail: 0 })];
  const land = R.partnerRow('land', list, { B: { confidential: true } });
  assert.deepEqual(land.map(p => p.name), ['A', 'D', 'E', 'F', 'G', 'H']);
  assert.ok(!land.some(p => p.name === 'C'), 'a channel-partner tie alone does not qualify for land');
  assert.deepEqual(R.partnerRow('retail', list).map(p => p.name), ['Jio-BP']);
  assert.deepEqual(R.partnerRow('retail', [mk('X', { land: 0 })]), []);
  assert.equal(R.partnerRow('land', list, { A: { logo: 'img/partners/a.svg', mono: true } })[0].logo, 'img/partners/a.svg');
});
