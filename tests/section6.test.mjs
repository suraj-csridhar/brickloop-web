// Section 6 (23 Dec 2026): checks that need no packages: the header in index.html, the partner lists, the 404 redirects
// and the CRM mapping of Land Acquisition and Retail Leasing leads. Usage: node --test tests/section6.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLead } from '../supabase/functions/crm-sync/map.js';

const html = fs.readFileSync('index.html', 'utf8'), pages = fs.readFileSync('pages.js', 'utf8');
const header = html.slice(html.indexOf('<header class="gnav">'), html.indexOf('</header>'));

// 1 Jan 2027 (Residential Discovery revamp, section 3; Homes renamed Explore 2 Jan): Explore, YES Test, True Cost, Retail Leasing, About, Speak to us.
// Land Advisory keeps its page and name, under About and in the footer.
test('header order: logo, Explore, YES Test, True Cost, Retail Leasing, About menu (with Land Advisory), Speak to us, account icon', () => {
  const at = s => { const i = header.indexOf(s); assert.ok(i > -1, s); return i; };
  const order = ['class="logo" href="#top"', 'href="#discover" data-to="discover">Explore<', 'href="#/yes-test">YES Test<', 'href="#/true-cost">True Cost<', 'href="#/retail-leasing"', 'id="ngb-about"', 'href="#/land-acquisition">Land Advisory<', 'class="cta btn" href="#/contact"', 'id="acctLink"'];
  order.reduce((prev, s) => { const i = at(s); assert.ok(i > prev, s + ' in order'); return i; }, -1);
  assert.match(header, /aria-controls="ng-about"[^>]*>About</);
  assert.ok(!/Contact us|Land Acquisition|Compare|Decision Note/.test(header));
  assert.match(header, /class="cta btn" href="#\/contact" data-speak data-lead="callback"/);
});
test('the homepage partners row sits inside the homepage, after the second opinion and tools (1 Jan 2027)', () => {
  const main = html.slice(html.indexOf('<main id="home-view">'), html.indexOf('</main>'));
  assert.ok(main.indexOf('id="partnersRow"') > main.indexOf('id="tools"') && main.indexOf('id="partnersRow"') > main.indexOf('id="close"'));
});
test('partner lists: 20 residential, 20 land, 3 retail, no repeats within a group, Capstone in residential and land', () => {
  const src = pages.slice(pages.indexOf('const PARTNER_LISTS = {') + 'const PARTNER_LISTS = '.length, pages.indexOf('};', pages.indexOf('const PARTNER_LISTS')) + 1);
  const L = Function(`return (${src})`)();
  assert.deepEqual([L.residential.length, L.land.length, L.retail.length], [20, 20, 3]);
  for (const g of Object.values(L)) assert.equal(new Set(g).size, g.length);
  assert.ok(L.residential.includes('Capstone') && L.land.includes('Capstone'));
  assert.equal(new Set([...L.residential, ...L.land, ...L.retail]).size, 34);
});
test('typed addresses for the new pages open inside the site', () => {
  const nf = fs.readFileSync('404.html', 'utf8');
  for (const k of ["'land-acquisition': 1", "'retail-leasing': 1", 'partners: 1']) assert.ok(nf.includes(k), k);
});
const CONSENT = { version: '2026-12-23-v3', recorded_at: '2026-12-23T04:30:00Z', record: 'enquiry BL-S6000001' };
const lead = (requirement, ctx = {}) => buildLead({ payload: { lead_name: 'Test Person', phone: '+919845012345', email: '', preferred_contact: 'whatsapp',
  project: '', property_interest: requirement.service, requirement,
  context: { ref: 'BL-S6000001', intent: requirement.service, kind: 'landowner', submitted_at: '2026-12-23T04:30:00Z', confidential: false,
    consent: CONSENT, page: '#/land-acquisition', call_opt_in: true, ...ctx } } }).lead;
test('a land lead names the service, role, location, extent, structure, source page and consent', () => {
  const l = lead({ service: 'land_acquisition', role: 'developer', location: 'Hoskote', extent: '5', extent_unit: 'Acres', structure: 'Land aggregation' });
  assert.equal(l.property_interest, 'Land Acquisition · Developer looking for land · Land aggregation');
  assert.equal(l.preferred_location, 'Hoskote'); assert.ok(!('budget' in l));
  for (const s of ['Service: Land Acquisition', 'Role: Developer looking for land', 'Extent: 5 Acres', 'Preferred structure: Land aggregation', 'Sent from page: #/land-acquisition', 'Consent: version 2026-12-23-v3'])
    assert.ok(l.notes.includes(s), s);
});
test('a retail lead names area in sq ft, lease type and timeline (not a purchase timeline)', () => {
  const l = lead({ service: 'retail_leasing', role: 'occupier', location: 'Indiranagar', area_sqft: '2500', lease_type: 'Build-to-suit (BTS)', timeline: '3 to 6 months' }, { page: '#/retail-leasing' });
  assert.equal(l.property_interest, 'Retail Leasing · Occupier looking for a location · Build-to-suit (BTS)');
  for (const s of ['Area: 2500 sq ft', 'Lease type: Build-to-suit (BTS)', 'Timeline: 3 to 6 months']) assert.ok(l.notes.includes(s), s);
  assert.ok(!l.notes.includes('Purchase timeline'));
});
test('Homes leads are mapped as before', () => {
  const l = buildLead({ payload: { lead_name: 'Home Buyer', phone: '+919845012345', email: '', preferred_contact: 'whatsapp', project: '', property_interest: 'shortlist',
    requirement: { budget: '₹2 to 4 Cr', locations: ['Hebbal'], timeline: 'Within 6 months' },
    context: { ref: 'BL-H1', intent: 'shortlist', submitted_at: '2026-12-23T04:30:00Z', consent: CONSENT } } }).lead;
  assert.equal(l.budget, '₹2 to 4 Cr'); assert.equal(l.property_interest, 'Requirement (shortlist)');
  assert.ok(l.notes.includes('Purchase timeline: Within 6 months') && !l.notes.includes('Service:'));
});
