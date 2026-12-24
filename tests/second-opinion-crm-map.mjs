// 24 Dec 2026 review, section 10: CRM queue entries written by tests/second-opinion-db.sh go through the crm-sync mapping.
// Each second-opinion lead must carry the concerns, homes and consent within the CRM's limits, and a lead without a name
// must still be sendable. Usage: node tests/second-opinion-crm-map.mjs <file with a JSON array of outbox payloads>.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { buildLead } from '../supabase/functions/crm-sync/map.js';

const entries = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const LIMITS = { lead_name: 200, phone: 30, email: 200, lead_source: 100, lead_status: 100, budget: 200, preferred_location: 200, property_interest: 200, notes: 5000 };
let so = 0, nameless = 0;
for (const payload of entries) {
  const { lead, error } = buildLead({ payload });
  assert.ok(lead, `not sendable: ${error} ${JSON.stringify(payload)}`);
  for (const [k, v] of Object.entries(lead)) { assert.ok(k in LIMITS, k); assert.equal(typeof v, 'string'); assert.ok(v.length <= LIMITS[k], k); }
  const r = payload.requirement || {}, c = payload.context || {};
  if (!Array.isArray(r.concerns)) continue;
  so++;
  assert.equal(c.intent, 'second_opinion');
  assert.match(lead.notes, /Enquiry type: Second opinion request/);
  assert.match(lead.notes, /Unsure about: /);
  assert.match(lead.notes, /Homes to review: /);
  assert.match(lead.notes, /Consent: version .*given .*reply to this request only/);
  assert.match(lead.notes, /Started from: /);
  assert.ok(lead.property_interest.startsWith('Second opinion'), lead.property_interest);
  if (!payload.lead_name) { nameless++; assert.equal(lead.lead_name, `Name not given (${c.ref})`); }
  if (r.homes && r.homes.some(h => h.project_id)) assert.match(lead.notes, /\(listed, ref p\d\)/);
  if (r.homes && r.homes.some(h => h.name)) assert.match(lead.notes, /Lakeside Towers, Hebbal \(not listed\)/);
  if (r.no_shortlist) assert.match(lead.notes, /Homes to review: Not shortlisted yet/);
  if (r.followup) assert.match(lead.notes, /(What the quote leaves out|Daily journey that matters|Needs to decide): /);
}
assert.ok(so >= 3, `expected at least 3 second-opinion leads, found ${so}`);
assert.ok(nameless >= 1, 'expected a lead sent without a name');
console.log(`  ok ${so} second-opinion queue entries map to CRM leads with concerns, homes, follow-up, entry point and consent (${nameless} without a name, named by reference)`);
