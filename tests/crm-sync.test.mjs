// BL-025: the CRM field mapping, the reading of CRM replies and the sync run, against mocked CRM and database replies.
// Usage: node --test tests/crm-sync.test.mjs   (no packages needed; nothing here reaches the real CRM or Supabase)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLead, classify, basicAuth, ist, CRM_URL, NOTES_MAX } from '../supabase/functions/crm-sync/map.js';
import { runSync } from '../supabase/functions/crm-sync/sync.js';

const CONSENT = { version: '2026-12-17-v2', recorded_at: '2026-12-21T03:00:00Z', record: 'enquiry BL-AAAA1111' };
const entry = (payload, id = 1) => ({ id, attempts: 1, payload });
const base = o => ({ lead_name: 'Test Buyer', phone: '+919845012345', email: '', preferred_contact: 'whatsapp', project: '', lead_source: 'Brickloop Website', ...o });
const LIMITS = { lead_name: [1, 200], phone: [5, 30], email: [1, 200], lead_source: [1, 100], lead_status: [1, 100], budget: [0, 200],
  preferred_location: [0, 200], property_interest: [0, 200], notes: [0, 5000] };
const fits = lead => {
  for (const [k, v] of Object.entries(lead)) {
    assert.ok(k in LIMITS, `unexpected field ${k}`);
    assert.equal(typeof v, 'string', `${k} is a string`);
    assert.ok(v.length >= LIMITS[k][0] && v.length <= LIMITS[k][1], `${k} length ${v.length}`);
  }
  assert.ok(lead.lead_name && lead.phone, 'required fields');
};

// One outbox entry per website channel, shaped as the BL-025 database triggers write them
const CHANNELS = {
  property_enquiry: base({ property_interest: 'price', project: 'p1', requirement: { budget: '₹1 to 2 Cr' },
    context: { ref: 'BL-PRICE001', intent: 'price', kind: 'general_enquiry', project_id: 'p1', project_name: 'Test Home One', unit: '3 BHK East',
      submitted_at: '2026-12-21T03:00:00Z', confidential: false, consent: CONSENT, message: 'Please send the price details.', call_opt_in: true } }),
  requirement: base({ email: 'test.buyer@example.com', property_interest: 'shortlist',
    requirement: { purpose: 'investment', locations: ['North Bengaluru', 'Hebbal'], area: 'hebbal', property_type: 'Apartment, Villa',
      configuration: '3 BHK', budget: '₹2 to 4 Cr', timeline: 'Within 6 months' },
    attribution: { utm_source: 'instagram', utm_medium: 'paid_social', utm_campaign: 'dec-north', gclid: 'abc', landing_page: '/#/homes', referrer: 'https://www.instagram.com/' },
    context: { ref: 'BL-REQ00001', intent: 'shortlist', kind: 'general_enquiry', submitted_at: '2026-12-21T03:00:00Z', confidential: false,
      consent: CONSENT, message: 'Near a good school, east facing.', call_opt_in: true } }),
  site_visit: base({ preferred_contact: 'phone', property_interest: 'site_visit', project: 'p2',
    context: { ref: 'BL-VISIT001', intent: 'site_visit', project_id: 'p2', project_name: 'Test Home Two', preferred_time: 'Saturday morning',
      visit_day: 'Sat 27 Dec', submitted_at: '2026-12-21T03:00:00Z', confidential: false, consent: CONSENT, message: 'Please arrange a site visit.', call_opt_in: true } }),
  second_opinion: base({ property_interest: 'second_opinion', project: 'p1',
    context: { ref: 'BL-SECOND01', intent: 'second_opinion', project_id: 'p1', project_name: 'Test Home One', open_items: 'YES Test · R2, C1',
      submitted_at: '2026-12-21T03:00:00Z', confidential: false, consent: CONSENT, message: 'Please look at this home with me.' } }),
  eoi: base({ preferred_contact: 'whatsapp', property_interest: 'eoi', project: 'p3', email: 'member@example.com',
    context: { ref: 'EOI-ABCD1234', kind: 'eoi', intent: 'eoi', eoi_type: 'Online, non-paid', project_id: 'p3', project_name: 'Test Launch',
      submitted_at: '2026-12-21T03:00:00Z', consent: { version: '2026-12-17-v2', recorded_at: '2026-12-21T02:59:00Z', record: 'consent #7 and consent #6' } } }),
  general_advisory: base({ preferred_contact: 'phone', property_interest: 'callback',
    context: { ref: 'BL-CALL0001', intent: 'callback', submitted_at: '2026-12-21T03:00:00Z', confidential: false, consent: CONSENT,
      message: 'Please call me back.', call_opt_in: true } }),
  advisory_tool: base({ property_interest: 'shortlist', requirement: { home: 'Test Home One, Test Home Two' },
    context: { ref: 'BL-TOOL0001', intent: 'shortlist', submitted_at: '2026-12-21T03:00:00Z', confidential: false, consent: CONSENT,
      message: 'Please review my home options.\nLife Profile shared by buyer — Family, near work' } }),
  signed_in_confidential: base({ property_interest: 'landowner', notes: 'Brickloop ref BL-LAND0001 (confidential brief, open in the Brickloop console)',
    context: { ref: 'BL-LAND0001', kind: 'landowner', submitted_at: '2026-12-21T03:00:00Z', confidential: true,
      consent: { version: '2026-12-17-v2', recorded_at: '2026-12-21T02:59:00Z', record: 'consent #9' } } }),
};

test('every website channel maps to a CRM request that meets the contract', () => {
  for (const [name, p] of Object.entries(CHANNELS)) {
    const { lead, error } = buildLead(entry(p));
    assert.equal(error, undefined, name);
    fits(lead);
    assert.equal(lead.lead_source, 'Brickloop Website'); assert.equal(lead.lead_status, 'New');
    assert.match(lead.notes, new RegExp('Website reference: ' + p.context.ref), name);
    assert.match(lead.notes, /Consent: version 2026-12-17-v2, given 2026-12-21 08:2\d IST|Consent: version 2026-12-17-v2, given 2026-12-21 08:30 IST/, name);
    assert.match(lead.notes, /Submitted: 2026-12-21 08:30 IST/, name);
  }
});

test('field mapping per channel', () => {
  let l = buildLead(entry(CHANNELS.property_enquiry)).lead;
  assert.equal(l.property_interest, 'Test Home One · 3 BHK East'); assert.equal(l.budget, '₹1 to 2 Cr'); assert.equal(l.email, undefined);
  assert.match(l.notes, /Enquiry type: Price sheet request/); assert.match(l.notes, /Project: Test Home One \(ref p1\)/);
  assert.match(l.notes, /Preferred contact: WhatsApp, calls allowed/);
  l = buildLead(entry(CHANNELS.requirement)).lead;
  assert.equal(l.email, 'test.buyer@example.com'); assert.equal(l.budget, '₹2 to 4 Cr');
  assert.equal(l.preferred_location, 'North Bengaluru, Hebbal'); // the area repeats a locality, so it is listed once
  assert.equal(l.property_interest, '3 BHK · Apartment, Villa');
  for (const re of [/Buying for: As an investment/, /Purchase timeline: Within 6 months/, /Property type: Apartment, Villa/,
    /Campaign: utm_source=instagram, utm_medium=paid_social, utm_campaign=dec-north, gclid=abc/, /Landing page: \/#\/homes/,
    /Referred by: https:\/\/www.instagram.com\//, /Message:\nNear a good school, east facing\.$/]) assert.match(l.notes, re);
  l = buildLead(entry(CHANNELS.site_visit)).lead;
  assert.match(l.notes, /Enquiry type: Site visit request/); assert.match(l.notes, /Preferred time: Saturday morning/); assert.match(l.notes, /Visit day: Sat 27 Dec/);
  assert.match(l.notes, /Preferred contact: Phone call, calls allowed/);
  l = buildLead(entry(CHANNELS.second_opinion)).lead;
  assert.match(l.notes, /Enquiry type: Second opinion request/); assert.match(l.notes, /Open items: YES Test · R2, C1/);
  l = buildLead(entry(CHANNELS.eoi)).lead;
  assert.equal(l.property_interest, 'Test Launch'); assert.match(l.notes, /Enquiry type: Expression of interest \(EOI\)/);
  assert.match(l.notes, /EOI type: Online, non-paid/); assert.match(l.notes, /record consent #7 and consent #6/);
  l = buildLead(entry(CHANNELS.general_advisory)).lead;
  assert.equal(l.property_interest, 'Call back request');
  l = buildLead(entry(CHANNELS.advisory_tool)).lead;
  assert.equal(l.property_interest, 'Test Home One, Test Home Two'); assert.match(l.notes, /Life Profile shared by buyer/);
  l = buildLead(entry(CHANNELS.signed_in_confidential)).lead;
  assert.match(l.notes, /confidential brief/); assert.equal(l.budget, undefined); assert.doesNotMatch(l.notes, /Message:/);
});

test('lead source and status are always set here, whatever the entry says', () => {
  const l = buildLead(entry(base({ lead_source: 'Somewhere else', lead_status: 'Won', context: { ref: 'BL-X', consent: CONSENT } }))).lead;
  assert.equal(l.lead_source, 'Brickloop Website'); assert.equal(l.lead_status, 'New');
});

test('required fields, email and consent', () => {
  assert.deepEqual(buildLead(entry(base({ lead_name: '  ', context: { consent: CONSENT } }))).error, ['lead_name']);
  assert.deepEqual(buildLead(entry(base({ phone: '1234', context: { consent: CONSENT } }))).error, ['phone']);
  assert.deepEqual(buildLead(entry(base({ phone: '+' + '9'.repeat(30), context: { consent: CONSENT } }))).error, ['phone']);
  assert.deepEqual(buildLead(entry(base({ context: { ref: 'BL-NOCONSENT' } }))).error, ['consent']);
  for (const bad of ['', 'not-an-email', 'a@b', 'x'.repeat(195) + '@ex.com']) {
    const l = buildLead(entry(base({ email: bad, context: { consent: CONSENT } }))).lead;
    assert.equal('email' in l, false, `"${bad}" is left out, never sent empty`);
  }
  assert.equal(buildLead(entry(base({ email: ' A@Example.COM ', context: { consent: CONSENT } }))).lead.email, 'a@example.com');
  // Nullable fields are left out rather than sent empty
  const l = buildLead(entry(base({ context: { consent: CONSENT } }))).lead;
  for (const k of ['budget', 'preferred_location', 'email']) assert.equal(k in l, false);
  // A very long name is cut to 200
  assert.equal(buildLead(entry(base({ lead_name: 'N'.repeat(300), context: { consent: CONSENT } }))).lead.lead_name.length, 200);
});

test('entries queued before BL-025 still send, with their old notes', () => {
  const l = buildLead(entry(base({ property_interest: 'callback', notes: 'Brickloop ref BL-OLD00001: Please call me back.' }))).lead;
  fits(l); assert.match(l.notes, /Website notes: Brickloop ref BL-OLD00001/); assert.equal(l.property_interest, 'Call back request');
});

test('notes stay within 5,000 characters and keep the structured part', () => {
  const p = structuredClone(CHANNELS.requirement);
  p.context.message = 'x'.repeat(9000);
  const l = buildLead(entry(p)).lead;
  assert.ok(l.notes.length <= NOTES_MAX); assert.match(l.notes, /Website reference: BL-REQ00001/); assert.match(l.notes, /Consent:/);
  assert.match(l.notes, /trimmed to fit the CRM; the full enquiry is in the Brickloop console\)$/);
});

test('reading CRM replies', () => {
  assert.deepEqual(classify({ status: 201, body: '{"ok":true,"id":"6f1c0b7e-1111-4222-8333-944445555666"}' }),
    { outcome: 'delivered', crmId: '6f1c0b7e-1111-4222-8333-944445555666' });
  assert.equal(classify({ status: 201, body: '{"ok":true}' }).outcome, 'uncertain');
  assert.equal(classify({ status: 200, body: 'not json' }).outcome, 'uncertain');
  let r = classify({ status: 400, body: '{"error":"Invalid JSON body"}' });
  assert.equal(r.outcome, 'failed'); assert.match(r.reason, /invalid JSON/);
  r = classify({ status: 400, body: '{"error":"Validation failed","details":{"email":["Invalid email"],"<script>":"x"}}' });
  assert.equal(r.outcome, 'failed'); assert.match(r.reason, /validation failed on email\)/); assert.doesNotMatch(r.reason, /script|Invalid email/);
  r = classify({ status: 401, body: '{"error":"Unauthorized"}' });
  assert.equal(r.outcome, 'failed'); assert.match(r.reason, /credentials/);
  assert.equal(classify({ status: 500, body: '{"error":"API not configured"}' }).outcome, 'retry');
  assert.equal(classify({ status: 500, body: '{"error":"Could not save"}' }).outcome, 'retry');
  assert.equal(classify({ status: 500, body: '<html>' }).outcome, 'retry');
  assert.equal(classify({ status: 502, body: '' }).outcome, 'retry');
  assert.equal(classify({ status: 503, body: '' }).outcome, 'retry');
  assert.equal(classify({ status: 429, body: '' }).outcome, 'retry');
  assert.equal(classify({ status: 504, body: '' }).outcome, 'uncertain');
  assert.equal(classify({ status: 404, body: '' }).outcome, 'failed');
  const abort = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
  assert.equal(classify({ error: abort }).outcome, 'uncertain');
  assert.equal(classify({ error: new TypeError('error sending request: dns error: failed to lookup address') }).outcome, 'retry');
  assert.equal(classify({ error: new TypeError('connection reset by peer') }).outcome, 'uncertain');
});

test('helpers', () => {
  assert.equal(basicAuth('user', 'pässword'), 'Basic ' + Buffer.from('user:pässword').toString('base64'));
  assert.equal(ist('2026-12-21T18:45:00Z'), '2026-12-22 00:15 IST');
  assert.equal(ist('nonsense'), '');
});

/* ---------- The sync run, with a mocked database and CRM ---------- */
function harness(items, crm) {
  const calls = { claim: 0, finish: [], crm: [] };
  let queue = items.slice();
  const fetch = async (url, init) => {
    if (url.startsWith('https://db.test/rest/v1/rpc/')) {
      assert.equal(init.headers.apikey, 'service-key'); assert.equal(init.headers.Authorization, 'Bearer service-key');
      const name = url.split('/').pop(), args = JSON.parse(init.body);
      if (name === 'claim_outbox') { calls.claim++; const out = queue.slice(0, args.batch); queue = queue.slice(args.batch); return new Response(JSON.stringify(out)); }
      if (name === 'finish_outbox') { calls.finish.push(args); return new Response(''); }
      return new Response('', { status: 404 });
    }
    assert.equal(url, CRM_URL);
    calls.crm.push({ headers: init.headers, body: JSON.parse(init.body) });
    return crm(calls.crm.length, init);
  };
  return { calls, fetch };
}
const ENV = { LEADS_API_USER: 'crm-user', LEADS_API_PASSWORD: 'crm-pass', SUPABASE_URL: 'https://db.test/', SUPABASE_SERVICE_ROLE_KEY: 'service-key' };

test('without the CRM secrets nothing is claimed or sent', async () => {
  const h = harness([entry(CHANNELS.requirement)], () => { throw new Error('must not call'); });
  const r = await runSync({ env: { ...ENV, LEADS_API_PASSWORD: '' }, fetch: h.fetch });
  assert.equal(r.configured, false); assert.equal(h.calls.claim, 0); assert.equal(h.calls.crm.length, 0);
});

test('a run sends each entry once and records each outcome', async () => {
  const items = Object.values(CHANNELS).map((p, i) => entry(p, i + 1));
  items.push(entry(base({ lead_name: '', context: { consent: CONSENT } }), 99)); // cannot meet the contract: not sent
  const replies = [
    () => new Response('{"ok":true,"id":"lead-1"}', { status: 201 }),
    () => new Response('{"error":"Validation failed","details":{"phone":["too short"]}}', { status: 400 }),
    () => new Response('', { status: 429 }), // BL-027: a refused login now stops the run; it has its own test below
    () => new Response('{"error":"API not configured"}', { status: 500 }),
    () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); },
    () => new Response('{"ok":true,"id":"lead-6"}', { status: 201 }),
    () => new Response('', { status: 504 }),
    () => new Response('{"ok":true,"id":"lead-8"}', { status: 201 }),
  ];
  const logs = [];
  const h = harness(items, n => replies[n - 1]());
  const r = await runSync({ env: ENV, fetch: h.fetch, batch: 4, log: m => logs.push(m) });
  assert.equal(r.configured, true);
  assert.equal(h.calls.crm.length, 8, 'the invalid entry is never sent');
  assert.deepEqual(h.calls.finish.map(f => [f.item, f.outcome, f.crm_id]), [
    [1, 'delivered', 'lead-1'], [2, 'failed', null], [3, 'retry', null], [4, 'retry', null],
    [5, 'uncertain', null], [6, 'delivered', 'lead-6'], [7, 'uncertain', null], [8, 'delivered', 'lead-8'], [99, 'failed', null]]);
  assert.match(h.calls.finish[8].err, /missing or has an invalid lead_name/);
  assert.deepEqual(r.counts, { delivered: 3, retry: 2, failed: 2, uncertain: 2 });
  for (const c of h.calls.crm) {
    assert.equal(c.headers.Authorization, 'Basic ' + Buffer.from('crm-user:crm-pass').toString('base64'));
    assert.equal(c.headers['Content-Type'], 'application/json');
    fits(c.body);
  }
  // Logs carry item ids and outcomes only, and only for what went wrong (29 Dec 2026: no line for a delivered entry)
  const all = logs.join('\n');
  assert.deepEqual(logs.filter(l => l.startsWith('outbox')), ['outbox 2: failed', 'outbox 3: retry', 'outbox 4: retry', 'outbox 5: uncertain', 'outbox 7: uncertain', 'outbox 99: failed']);
  for (const secret of ['crm-pass', 'crm-user', 'service-key', 'Test Buyer', '+919845012345', 'test.buyer@example.com']) assert.ok(!all.includes(secret), secret);
  // Stored failure reasons never repeat the CRM's own words or the credentials
  for (const f of h.calls.finish) assert.ok(!String(f.err).includes('crm-pass') && !String(f.err).includes('too short'));
});

test('a CRM that never replies is cut off and marked for reconciliation, not retried', async () => {
  const h = harness([entry(CHANNELS.site_visit, 5)], (n, init) => new Promise((_, rej) => {
    init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }));
  await runSync({ env: ENV, fetch: h.fetch, timeoutMs: 50 });
  assert.equal(h.calls.finish[0].outcome, 'uncertain'); assert.match(h.calls.finish[0].err, /may have been created/);
});

test('a database error stops the run', async () => {
  const fetch = async () => new Response('nope', { status: 500 });
  await assert.rejects(runSync({ env: ENV, fetch }), /claim_outbox failed \(500\)/);
});

/* ---------- Static checks on what the browser can see ---------- */
test('no credential or CRM address in browser code, and the nudge carries no data', () => {
  const root = new URL('..', import.meta.url).pathname;
  const pageFiles = fs.readdirSync(root).filter(f => /\.(js|html)$/.test(f));
  for (const f of pageFiles) {
    const t = fs.readFileSync(root + f, 'utf8');
    assert.ok(!/LEADS_API|crm\.brickloop\.co\.in\/api|service_role|sb_secret_/i.test(t), f);
  }
  const lead = fs.readFileSync(root + 'lead.js', 'utf8');
  const kick = lead.slice(lead.indexOf('function crmKick'), lead.indexOf('function crmKick') + 400);
  assert.match(kick, /method: 'POST', mode: 'no-cors', keepalive: true \}/);
  assert.doesNotMatch(kick, /body:/);
  const fn = fs.readFileSync(root + 'supabase/functions/crm-sync/index.ts', 'utf8') + fs.readFileSync(root + 'supabase/functions/crm-sync/sync.js', 'utf8');
  assert.doesNotMatch(fn, /req\.json\(|req\.text\(|searchParams/, 'the function reads nothing from the request');
});

/* ---------- BL-027 ---------- */
const LONG = 'a'.repeat(190) + '@example.com'; // 202 characters: valid on the website (254), too long for the CRM (200)

test('BL-027: an email longer than the CRM field never goes in the email field and is never lost', () => {
  assert.equal(LONG.length, 202);
  // With a mobile: sent with the mobile, the address kept in the notes
  const withPhone = buildLead(entry(base({ email: LONG, context: { ref: 'BL-LONG0001', consent: CONSENT } })));
  assert.ok(withPhone.lead, 'sent');
  assert.equal('email' in withPhone.lead, false);
  assert.equal(withPhone.lead.phone, '+919845012345');
  assert.ok(withPhone.lead.notes.includes(`Email (too long for the CRM email field): ${LONG}`));
  fits(withPhone.lead);
  // As the only contact: not sent, with a reason that says what to do
  const only = buildLead(entry(base({ phone: '', email: LONG, context: { ref: 'BL-LONG0002', consent: CONSENT } })));
  assert.deepEqual(only.error, ['email']);
  assert.match(only.reason, /longer than the CRM accepts \(200 characters\).*by hand.*Found in CRM/);
  // 200 exactly still goes in the field
  const e200 = 'b'.repeat(188) + '@example.com';
  assert.equal(e200.length, 200);
  assert.equal(buildLead(entry(base({ phone: '', email: e200, context: { consent: CONSENT } }))).lead.email, e200);
  // Over 254 or malformed: not an address at all, so not in the notes either
  const l = buildLead(entry(base({ email: 'c'.repeat(250) + '@example.com', context: { consent: CONSENT } }))).lead;
  assert.ok(!l.notes.includes('too long for the CRM'));
});

test('BL-027: email only, mobile only and both meet the contract', () => {
  const em = buildLead(entry(base({ phone: '', email: 'qa.email@example.com', preferred_contact: 'email', context: { ref: 'BL-EM', consent: CONSENT } }))).lead;
  assert.equal(em.email, 'qa.email@example.com'); assert.equal('phone' in em, false);
  const ph = buildLead(entry(base({ context: { ref: 'BL-PH', consent: CONSENT } }))).lead;
  assert.equal(ph.phone, '+919845012345'); assert.equal('email' in ph, false);
  const both = buildLead(entry(base({ email: 'qa.both@example.com', context: { ref: 'BL-BOTH', consent: CONSENT } }))).lead;
  assert.equal(both.phone, '+919845012345'); assert.equal(both.email, 'qa.both@example.com');
  for (const x of [em, ph, both]) {
    for (const k of Object.keys(x)) assert.ok(LIMITS[k], k);
    assert.equal(x.lead_source, 'Brickloop Website'); assert.equal(x.lead_status, 'New');
  }
  // Neither: never sent
  assert.deepEqual(buildLead(entry(base({ phone: '', email: '', context: { consent: CONSENT } }))).error, ['phone or email']);
});

test('BL-027: a refused login stops the run and hands the rest back untouched', async () => {
  for (const status of [401, 403]) {
    const items = [1, 2, 3, 4, 5, 6, 7].map(i => entry(CHANNELS.site_visit, i));
    const logs = [];
    const h = harness(items, () => new Response('{"error":"Unauthorized"}', { status }));
    const r = await runSync({ env: ENV, fetch: h.fetch, batch: 5, log: m => logs.push(m) });
    assert.equal(h.calls.crm.length, 1, 'one request, then stop');
    assert.equal(h.calls.claim, 1, 'no further batch is claimed');
    assert.deepEqual(h.calls.finish.map(f => [f.item, f.outcome]), [[1, 'failed'], [2, 'release'], [3, 'release'], [4, 'release'], [5, 'release']]);
    assert.match(h.calls.finish[0].err, /did not accept the API credentials/);
    assert.equal(r.counts.auth_failed, 1); assert.equal(r.counts.released, 4);
    assert.ok(!logs.join('\n').includes('crm-pass'));
  }
});

test('BL-027: a run stops claiming at its time budget, so it ends inside the Edge Function limit', async () => {
  const items = Array.from({ length: 30 }, (_, i) => entry(CHANNELS.site_visit, i + 1));
  let clock = 0;
  const h = harness(items, n => { clock += 9000; return new Response(`{"ok":true,"id":"lead-${n}"}`, { status: 201 }); });
  const r = await runSync({ env: ENV, fetch: h.fetch, now: () => clock });
  // 5 per batch at 9 s each: batches start at 0 s and 45 s; the third would start at 90 s, past the 60 s budget
  assert.equal(h.calls.claim, 2);
  assert.equal(r.counts.delivered, 10);
  assert.ok(clock <= 60000 + 5 * 10000, 'worst case stays within budget plus one batch of timeouts');
  assert.ok(h.calls.finish.every(f => f.outcome === 'delivered'));
});

test('BL-027: a 2xx without a lead id, or with ok false, is never treated as a lead', () => {
  for (const [status, body] of [[201, '{"ok":true}'], [201, '{"ok":false,"id":"x"}'], [200, '{"ok":true,"id":"x"}'], [201, '{"ok":true,"id":"  "}'], [201, 'not json'], [204, '']])
    assert.equal(classify({ status, body }).outcome, 'uncertain', `${status} ${body}`);
});

/* ---------- BL-027: replies as the CRM's own code (brickloop-deal-flow src/routes/api/public/leads.ts) writes them ---------- */
test('BL-027: the CRM\'s real reply shapes', () => {
  // 400 from zod flatten(): field names are read from fieldErrors, the CRM's words are never stored
  const v = classify({ status: 400, body: JSON.stringify({ error: 'Validation failed', details: { formErrors: [], fieldErrors: { phone: ['Required'], email: ['Invalid email'] } } }) });
  assert.equal(v.outcome, 'failed');
  assert.match(v.reason, /validation failed on phone, email\)/);
  assert.ok(!v.reason.includes('Required') && !v.reason.includes('Invalid email'));
  // 409: one lead per name and mobile in the CRM; never resent
  const d = classify({ status: 409, body: JSON.stringify({ ok: false, code: 'LEAD_ALREADY_EXISTS', error: 'A lead with this name and phone number already exists. No new lead was created.' }) });
  assert.equal(d.outcome, 'failed');
  assert.match(d.reason, /already has a lead with this name and mobile \(409\).*Found in CRM/);
  // 401 with WWW-Authenticate, as the CRM sends it
  const a = classify({ status: 401, body: '{"error":"Unauthorized"}' });
  assert.equal(a.outcome, 'failed'); assert.equal(a.stop, true);
  // 500 API not configured (CRM secrets missing on its side): retried
  assert.equal(classify({ status: 500, body: '{"error":"API not configured"}' }).outcome, 'retry');
  // 201 ok:true with a uuid id
  assert.deepEqual(classify({ status: 201, body: '{"ok":true,"id":"0b6d7a3e-4c55-4f4b-8d2b-7c4b2a1e9f10"}' }), { outcome: 'delivered', crmId: '0b6d7a3e-4c55-4f4b-8d2b-7c4b2a1e9f10' });
});

test('BL-027: the Basic Auth header decodes, as the CRM decodes it, to exactly user:password', () => {
  for (const [u, p] of [['brickloop-web', 'S3cret:with:colons'], ['user', 'pa ss'], ['user', 'p@ss!#%']]) {
    const h = basicAuth(u, p);
    assert.ok(h.startsWith('Basic '));
    const dec = atob(h.slice(6).trim()), i = dec.indexOf(':');
    assert.equal(dec.slice(0, i), u); assert.equal(dec.slice(i + 1), p);
  }
});

test('1 Jan 2027: the notes carry the homepage collection, launch classification, listing type and lead source', () => {
  const { lead } = buildLead(entry(base({ project: 'brigade-autograph', context: { intent: 'site_visit', ref: 'BL-COLL0001', project_id: 'brigade-autograph',
    project_name: 'Brigade Autograph', homepage_collection: 'First Look', launch_classification: 'Newly launched', listing_type: 'Apartment',
    lead_source: 'website: site_visit', consent: CONSENT } })));
  fits(lead);
  for (const line of ['Homepage collection: First Look', 'Launch classification: Newly launched', 'Listing property type: Apartment', 'Lead source: website: site_visit'])
    assert.ok(lead.notes.includes(line), line);
  const { lead: plain } = buildLead(entry(base({ context: { intent: 'callback', ref: 'BL-COLL0002', consent: CONSENT } })));
  assert.ok(!/Homepage collection|Launch classification/.test(plain.notes), 'nothing added when the enquiry is not about a listed home');
});
