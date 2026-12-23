// Section 6: CRM queue entries written by the database tests (tests/service-enquiries-db.sh) go through the crm-sync
// mapping, and each Land Acquisition or Retail Leasing lead must name its service, role and answers within the CRM's limits.
// Usage: node tests/service-crm-map.mjs <file with a JSON array of outbox payloads>. Nothing is sent anywhere.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { buildLead } from '../supabase/functions/crm-sync/map.js';

const entries = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const LIMITS = { lead_name: 200, phone: 30, email: 200, lead_source: 100, lead_status: 100, budget: 200, preferred_location: 200, property_interest: 200, notes: 5000 };
let services = 0;
for (const payload of entries) {
  const { lead, error } = buildLead({ payload });
  assert.ok(lead, `not sendable: ${error} ${JSON.stringify(payload)}`);
  for (const [k, v] of Object.entries(lead)) { assert.ok(k in LIMITS, k); assert.equal(typeof v, 'string'); assert.ok(v.length <= LIMITS[k], k); }
  const r = payload.requirement || {};
  if (!r.service) { assert.ok(!/Service:/.test(lead.notes), 'a Homes lead gained service lines'); continue; }
  services++;
  const svc = r.service === 'land_acquisition' ? 'Land Acquisition' : 'Retail Leasing';
  assert.ok(lead.property_interest.startsWith(svc + ' · '), lead.property_interest);
  assert.match(lead.notes, new RegExp(`Service: ${svc}`));
  assert.match(lead.notes, /Role: (Landowner offering land|Developer looking for land|Occupier looking for a location|Owner offering a property)/);
  assert.equal(lead.preferred_location, r.location);
  assert.match(lead.notes, /Sent from page: #\//);
  assert.match(lead.notes, /Consent: version /);
  assert.ok(!('budget' in lead), 'no budget on a service lead');
  if (r.service === 'land_acquisition') {
    assert.match(lead.notes, new RegExp(`Extent: ${r.extent} ${r.extent_unit}`));
    assert.match(lead.notes, new RegExp(`Preferred structure: ${r.structure.replace(/[()]/g, '\\$&')}`));
  } else {
    assert.match(lead.notes, new RegExp(`Area: ${r.area_sqft} sq ft`));
    assert.match(lead.notes, /Lease type: /);
    assert.match(lead.notes, /Timeline: /);
    assert.ok(!/Purchase timeline/.test(lead.notes));
  }
}
assert.ok(services >= 4, `expected at least 4 service leads, found ${services}`);
console.log(`  ok ${services} Land Acquisition and Retail Leasing queue entries map to CRM leads with service, role, answers, source page and consent (${entries.length - services} Homes entries unchanged)`);
