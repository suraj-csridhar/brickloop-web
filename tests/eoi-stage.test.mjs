// 31 Dec 2026 (Suraj): an EOI-stage (pre-launch) listing has no K-RERA and only an expected launch price; Brickloop takes the
// buyer's interest and converts it after launch. Usage: node --test tests/eoi-stage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const acct = fs.readFileSync('account.js', 'utf8'), app = fs.readFileSync('app.js', 'utf8'), lead = fs.readFileSync('lead.js', 'utf8');
const slice = (src, a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
// The editor's completeness rule, run as it is in account.js
const gapsOf = Function(`${slice(acct, 'const LF = [', '// Property page detail')}
  ${slice(acct, 'const VERIFY_DAYS', 'const needsCheck')}
  const EDIT_TABS = [['ess'], ['dev'], ['adv'], ['media'], ['rev']];
  ${slice(acct, 'const gapsOf =', 'const EDIT = ')}
  return gapsOf;`)();
const base = { name: 'X', developer: 'D', locality: 'L', micro_market: 'East Bengaluru', home_type: 'apartment', sources: ['https://example.com'],
  checked_on: new Date().toISOString().slice(0, 10) };

test('an EOI-stage listing goes for approval with an expected launch price, without configurations or K-RERA', () => {
  assert.deepEqual(gapsOf({ ...base, sales_stage: 'pre_launch', price_label: '₹1.6 Cr' }, true), []);
});
test('an EOI-stage listing still needs the expected launch price, a source and a recent check', () => {
  const g = gapsOf({ ...base, sales_stage: 'pre_launch', sources: [] }, true).map(x => x[1]);
  assert.ok(g.includes('Fill in Expected launch price'));
  assert.ok(g.some(t => /Source references/.test(t)));
});
test('a launched listing still needs a price and configurations', () => {
  const g = gapsOf({ ...base, sales_stage: 'new_launch' }, true).map(x => x[1]);
  assert.ok(g.includes('Fill in Price range or starting price') && g.includes('Fill in Configurations'));
});
test('moving past the EOI stage needs the K-RERA number and points the team to the interest to follow up', () => {
  assert.match(acct, /Add the K-RERA number: the project is moving past its EOI stage\./);
  assert.match(acct, /registered interest before launch\. Call them to see if they still want it/);
  assert.match(acct, /\['interest', 'Interest before launch'\]/);
});
test('the public page shows the expected launch price and a notify-me form, not a site visit or price sheet', () => {
  assert.match(app, /pre \? 'Expected launch price'/);
  assert.match(app, /<span class="cp-k">Expected<\/span>/);
  // 1 Jan 2027 (defect resolution BL-04): a pre-launch or First Look EOI home awaits official EOIs and offers "Notify me when
  // EOIs open"; an open, approved window offers an EOI request; every other home leads with the brochure by email.
  assert.match(app, /: l\.launch === 'eoi' \|\| l\.stage === 'pre_launch' \? 'eoi_awaiting'/);
  assert.match(app, /interest \? 'eoi_notify' : ls === 'eoi_open' \? 'eoi_request'/);
  assert.match(app, /open && !preLaunch\(l\) \? `<button class="btn" data-lead="price"/);
  assert.match(lead, /interest: \{[\s\S]*?as: 'callback'/);
  assert.match(lead, /if \(d\.intent === 'interest'\) details\.open_items = INTEREST_TAG;/);
  assert.match(lead, /const INTEREST_TAG = 'Interest before launch';/);
  assert.match(acct, /const INTEREST_TAG = 'Interest before launch';/);
});
