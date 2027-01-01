/* BL-025: turn one CRM outbox entry into the request body the Brickloop CRM expects, and read the CRM's reply.
   Plain JavaScript with no imports, so the Edge Function (Deno) and the Node tests load the same file.
   Contract: POST https://crm.brickloop.co.in/api/public/leads, Basic Auth, JSON.
   lead_name 1-200, phone 5-30, email valid <= 200 (never ""), lead_source and lead_status 1-100,
   QA 23 Dec (BL-QA-002): a lead needs a phone or an email, not both. The phone is left out when the visitor gave none.
   budget, preferred_location, property_interest <= 200, notes <= 5000. All values are strings. */

export const CRM_URL = 'https://crm.brickloop.co.in/api/public/leads';
export const LEAD_SOURCE = 'Brickloop Website';
export const LEAD_STATUS = 'New';
export const NOTES_MAX = 5000;
export const TIMEOUT_MS = 10000;
export const EMAIL_MAX = 200; // the CRM's email field
export const EMAIL_MAX_SITE = 254; // what the website and database accept

const TYPE = {
  site_visit: 'Site visit request', callback: 'Call back request', price: 'Price sheet request',
  shortlist: 'Requirement (shortlist)', second_opinion: 'Second opinion request', eoi: 'Expression of interest (EOI)',
  general_enquiry: 'General enquiry', requirements: 'Requirement', hni_bulk: 'Bulk purchase enquiry', landowner: 'Landowner enquiry',
  developer_mandate: 'Developer mandate enquiry', broker_referral: 'Broker referral', commercial_owner: 'Commercial owner enquiry',
  tenant_requirement: 'Tenant requirement', virtual_tour: 'Virtual tour request', interior_advisory: 'Interior advisory enquiry',
  land_acquisition: 'Land Acquisition enquiry', retail_leasing: 'Retail Leasing enquiry',
};
// Section 6: the two business services and who is asking. The CRM has no fields for these, so they go into
// property_interest (service, role and structure or lease type) and the notes.
const SERVICE = { land_acquisition: 'Land Acquisition', retail_leasing: 'Retail Leasing' };
const ROLE = { landowner: 'Landowner offering land', developer: 'Developer looking for land',
  occupier: 'Occupier looking for a location', owner: 'Owner offering a property' };
// 24 Dec review, section 10: what a second-opinion buyer is unsure about, and the one follow-up asked
const CONCERN = { price: 'Is the price justified?', developer: 'Can I rely on the developer?', location: 'Does the location work for me?',
  wait: 'Should I wait?', choose: 'Which shortlisted home should I choose?', other: 'Something else' };
const FOLLOW = { quote_excludes: 'What the quote leaves out', daily_journey: 'Daily journey that matters', decide_by: 'Needs to decide' };
const SOURCE = { hero: 'Homepage hero', menu: 'Homes menu', 'home-example': 'Homepage Decision Note example', note: 'Full Decision Note',
  property: 'Property page', compare: 'Compare page', 'yes-test': 'YES Test', 'true-cost': 'True cost page', journal: 'Journal', direct: 'Direct link' };
const PURPOSE = { self_use: 'To live in', investment: 'As an investment' };
const CHANNEL = { whatsapp: 'WhatsApp', phone: 'Phone call', email: 'Email' };
const ATTR = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function typeLabel(c, p) {
  const k = str(c.intent) || str(c.kind) || str(p.property_interest);
  return TYPE[k] || (k ? k.replace(/_/g, ' ') : 'Website enquiry');
}

// India Standard Time, written out, so the CRM user does not have to convert UTC.
export function ist(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t + 330 * 60000), z = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())} IST`;
}

/* Returns { lead } with the JSON body, or { error } naming the fields that cannot meet the CRM's rules.
   lead_source and lead_status are always set here, never taken from the entry. */
export function buildLead(item) {
  const p = obj(item && item.payload), c = obj(p.context), r = obj(p.requirement), a = obj(p.attribution);
  const consent = obj(c.consent);
  // A second opinion may come without a name (24 Dec review); the CRM needs one, so it carries the website reference instead.
  const name = cut(str(p.lead_name) || (str(c.intent) === 'second_opinion' && str(c.ref) ? `Name not given (${str(c.ref)})` : ''), 200), phone = str(p.phone);
  const email = str(p.email).toLowerCase(), emailValid = !!email && email.length <= EMAIL_MAX_SITE && EMAIL.test(email);
  // BL-027: the website and database take addresses up to 254 characters; the CRM's email field takes 200.
  // A longer address never goes in the email field. With a mobile it goes in the notes; as the only contact, the entry fails
  // with a reason that says what to do, so it is never dropped without anyone seeing it.
  const emailOk = emailValid && email.length <= EMAIL_MAX, emailLong = emailValid && !emailOk;
  const bad = [];
  if (!name) bad.push('lead_name');
  if (phone && (phone.length < 5 || phone.length > 30)) bad.push('phone');
  if (!phone && emailLong) return { error: ['email'], reason: `Not sent: the only contact is an email address longer than the CRM accepts (${EMAIL_MAX} characters). Add the lead in the CRM by hand with the website reference, then mark it Found in CRM.` };
  if (!phone && !emailOk) bad.push(email ? 'email' : 'phone or email');
  // Consent: the website records it with every enquiry. An entry without it is not sent.
  if (p.context && !str(consent.version) && !str(consent.record)) bad.push('consent');
  if (bad.length) return { error: bad };

  const lead = { lead_name: name, lead_source: LEAD_SOURCE, lead_status: LEAD_STATUS };
  if (phone) lead.phone = phone;
  if (emailOk) lead.email = email;
  const budget = str(r.budget);
  if (budget) lead.budget = cut(budget, 200);
  const locs = [...(Array.isArray(r.locations) ? r.locations.map(str) : []), str(r.area), str(r.location)].filter(Boolean);
  const seen = new Set(), where = locs.filter(x => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
  if (where.length) lead.preferred_location = cut(where.join(', '), 200);
  const proj = str(c.project_name) || str(p.project);
  const svc = SERVICE[str(r.service)];
  const interest = svc ? [svc, ROLE[str(r.role)] || str(r.role), str(r.structure), str(r.lease_type)].filter(Boolean)
    : str(c.intent) === 'second_opinion' && (Array.isArray(r.homes) || r.no_shortlist === true) ? ['Second opinion', str(r.home) || (r.no_shortlist === true ? 'Not shortlisted yet' : '')].filter(Boolean)
    : [proj, str(c.unit), str(r.configuration), str(r.property_type), str(r.home)].filter(Boolean);
  const seenI = new Set(), parts = interest.filter(x => !seenI.has(x.toLowerCase()) && seenI.add(x.toLowerCase()));
  lead.property_interest = cut(parts.length ? parts.join(' · ') : typeLabel(c, p), 200);
  lead.notes = notes(p, c, r, a, consent, emailLong ? email : '');
  return { lead };
}

function notes(p, c, r, a, consent, longEmail) {
  const L = [];
  const add = (k, v) => { v = str(v); if (v) L.push(`${k}: ${v}`); };
  add('Enquiry type', typeLabel(c, p));
  add(`Email (too long for the CRM email field)`, longEmail);
  add('Service', SERVICE[str(r.service)] || '');
  add('Role', ROLE[str(r.role)] || r.role);
  add('Location', r.location);
  add('Extent', [r.extent, r.extent_unit].map(str).filter(Boolean).join(' '));
  add('Preferred structure', r.structure);
  add('Area', str(r.area_sqft) ? `${str(r.area_sqft)} sq ft` : '');
  add('Lease type', r.lease_type);
  if (Array.isArray(r.concerns)) add('Unsure about', r.concerns.map(k => k === 'other' && str(r.concern_other) ? `Something else: ${str(r.concern_other)}` : CONCERN[str(k)] || str(k)).join('; '));
  if (Array.isArray(r.homes)) add('Homes to review', r.homes.map(h => obj(h).project_id ? `${str(obj(h).project_name) || str(obj(h).project_id)} (listed, ref ${str(obj(h).project_id)})`
    : [str(obj(h).name), str(obj(h).locality)].filter(Boolean).join(', ') + ' (not listed)').filter(Boolean).join('; '));
  if (r.no_shortlist === true) add('Homes to review', 'Not shortlisted yet');
  if (str(r.followup)) add(FOLLOW[str(r.followup_q)] || 'Follow-up', r.followup);
  add('Life Profile (shared by buyer)', r.life_profile);
  add('Website reference', c.ref || '');
  add('Submitted', ist(c.submitted_at));
  const pid = str(c.project_id) || str(p.project);
  if (pid) add('Project', str(c.project_name) ? `${str(c.project_name)} (ref ${pid})` : `ref ${pid}`);
  // 1 Jan 2027: where the home sat on the site when the enquiry came in (homepage collection, First Look classification, type).
  add('Homepage collection', c.homepage_collection);
  add('Launch classification', c.launch_classification);
  add('Listing property type', c.listing_type);
  add('EOI type', c.eoi_type);
  add('Unit or configuration', [c.unit, r.configuration].map(str).filter(Boolean).join(', '));
  add('Property type', r.property_type);
  add('Buying for', PURPOSE[str(r.purpose)] || '');
  add(SERVICE[str(r.service)] ? 'Timeline' : 'Purchase timeline', r.timeline);
  add('Budget', r.budget);
  add('Areas', [...(Array.isArray(r.locations) ? r.locations : []), r.area].map(str).filter(Boolean).join(', '));
  add('Homes mentioned', r.home);
  const ch = CHANNEL[str(p.preferred_contact)] || str(p.preferred_contact);
  const calls = c.call_opt_in === true ? 'calls allowed' : c.call_opt_in === false ? (str(p.preferred_contact) === 'email' ? 'no calls' : 'no calls, WhatsApp only') : '';
  add('Preferred contact', [ch, calls].filter(Boolean).join(', '));
  add('Preferred time', c.preferred_time);
  add('Sent from page', c.page);
  add('Lead source', c.lead_source);
  add('Started from', SOURCE[str(c.source)] || c.source);
  add('Visit day', c.visit_day);
  if (c.confidential) L.push('Details: confidential brief, open it in the Brickloop console with the website reference.');
  const msg = typeof c.message === 'string' ? c.message.trim() : '';
  const open = str(c.open_items);
  const camp = ATTR.filter(k => str(a[k])).map(k => `${k}=${str(a[k])}`).join(', ');
  add('Campaign', camp);
  add('Landing page', a.landing_page);
  add('Referred by', a.referrer);
  const cv = str(consent.version), cr = str(consent.record), ca = ist(consent.recorded_at);
  const cg = ist(consent.given_at) || ca;
  if (cv || cr) add('Consent', [cv && `version ${cv}`, cg && `given ${cg}`, cr && `record ${cr}`, str(consent.scope)].filter(Boolean).join(', '));
  if (!p.context) add('Website notes', p.notes); // entries queued before BL-025 carry their summary here
  // The customer's own words go last, so trimming to the limit loses the least structured detail first.
  const head = L.join('\n');
  const tail = [open && `Open items: ${open}`, msg && `Message:\n${msg}`].filter(Boolean).join('\n');
  const full = tail ? head + '\n' + tail : head;
  if (full.length <= NOTES_MAX) return full;
  const more = '\n… (trimmed to fit the CRM; the full enquiry is in the Brickloop console)';
  return full.slice(0, NOTES_MAX - more.length) + more;
}

/* What a reply means for the outbox entry.
   delivered: 201 with an id. failed: the CRM said no and sending again will not help (fix, then retry by hand).
   retry: a confirmed non-delivery that may pass later. uncertain: the lead may exist; an admin checks the CRM first. */
const FIELDS = ['lead_name', 'phone', 'email', 'lead_source', 'lead_status', 'budget', 'preferred_location', 'property_interest', 'notes'];
export function classify({ status, body, error } = {}) {
  if (error) {
    const m = String((error && (error.message || error.name)) || error);
    if (error.name === 'AbortError' || error.name === 'TimeoutError' || /timed? ?out/i.test(m))
      return { outcome: 'uncertain', reason: 'No reply from the CRM within 10 seconds. The lead may have been created: check the CRM before sending again.' };
    if (/dns|lookup|resolve|ENOTFOUND|EAI_AGAIN|refused|ECONNREFUSED|unreachable/i.test(m))
      return { outcome: 'retry', reason: 'Could not reach the CRM. It will be tried again.' };
    return { outcome: 'uncertain', reason: 'The connection broke before the CRM replied. The lead may have been created: check the CRM before sending again.' };
  }
  let j = null;
  try { j = typeof body === 'string' && body ? JSON.parse(body) : (body && typeof body === 'object' ? body : null); } catch { j = null; }
  if (status === 201 && j && j.ok === true && typeof j.id === 'string' && j.id.trim())
    return { outcome: 'delivered', crmId: j.id.trim().slice(0, 100) };
  if (status >= 200 && status < 300)
    return { outcome: 'uncertain', reason: `The CRM replied ${status} without a lead id. Check the CRM before sending again.` };
  if (status === 400) {
    if (j && j.error === 'Invalid JSON body') return { outcome: 'failed', reason: 'The CRM could not read the request (400, invalid JSON).' };
    // BL-027: the CRM sends zod's flatten() output, { formErrors, fieldErrors: { phone: [...] } }; older replies put fields at the top.
    const d = j && j.details && typeof j.details === 'object' ? j.details : {};
    const fe = d.fieldErrors && typeof d.fieldErrors === 'object' ? d.fieldErrors : d;
    const keys = Object.keys(fe).filter(k => FIELDS.includes(k));
    return { outcome: 'failed', reason: `The CRM rejected the lead (400, validation failed${keys.length ? ' on ' + keys.join(', ') : ''}).` };
  }
  // BL-027: a refused login fails every lead the same way, so the run stops here and leaves the rest Pending (stop).
  if (status === 401 || status === 403)
    return { outcome: 'failed', stop: true, reason: `The CRM did not accept the API credentials (${status}). Check the two Edge Function secrets, then send again.` };
  // BL-027: the CRM keeps one lead per name and mobile (leads_name_phone_unique) and answers 409 LEAD_ALREADY_EXISTS.
  // No second lead is made, so sending again never helps: an admin finds the existing lead and marks the enquiry Found in CRM.
  if (status === 409)
    return { outcome: 'failed', reason: 'The CRM already has a lead with this name and mobile (409), so it made no new lead. Find that lead in the CRM, add this enquiry to it, then mark it Found in CRM.' };
  if (status === 429) return { outcome: 'retry', reason: 'The CRM asked us to slow down (429). It will be tried again.' };
  if (status === 500) {
    if (j && j.error === 'API not configured') return { outcome: 'retry', reason: 'The CRM says its API is not configured yet (500). It will be tried again.' };
    return { outcome: 'retry', reason: 'The CRM could not save the lead (500). It will be tried again.' };
  }
  if (status === 502 || status === 503) return { outcome: 'retry', reason: `The CRM was unavailable (${status}). It will be tried again.` };
  if (status >= 500) return { outcome: 'uncertain', reason: `The CRM replied ${status} without saying whether the lead was saved. Check the CRM before sending again.` };
  return { outcome: 'failed', reason: `The CRM refused the request (${status}).` };
}

// Basic Auth header without depending on Buffer (Deno) or btoa's Latin-1 limit.
export function basicAuth(user, pass) {
  const bytes = new TextEncoder().encode(`${user}:${pass}`);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return 'Basic ' + btoa(bin);
}
