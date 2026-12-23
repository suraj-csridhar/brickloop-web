# BL-025 Property enquiry and CRM integration

Website → Supabase (enquiry saved, CRM queue entry written in the same transaction) → Edge Function `crm-sync` → Brickloop CRM
`POST https://crm.brickloop.co.in/api/public/leads` (Basic Auth). Built on 21 Dec 2026 from main at 119fc75 (BL-024 merged).

## Audit: what was already there
Read from the live database (read only) and the repo before any change.

| Piece | Found | BL-025 |
|---|---|---|
| Enquiry storage | `briefs` (all no-account forms through `submit_lead`, and signed-in briefs) and `eois`, with RLS | Unchanged |
| Consent | `submit_lead` refuses without consent and stores wording and version; signed-in forms write a `consents` row first; EOIs write two | Consent record copied into the queue entry; an entry with no consent record is never sent |
| CRM queue | `outbox` with states held, pending, sending, delivered, failed, uncertain, duplicate; written by `briefs_enqueue` and `eois_enqueue` triggers; `claim_outbox`, `finish_outbox` (service role only); `retry_delivery`, `set_crm_delivery` (Super Admin); `crm_delivery` setting is **held** | Reused. Adds the CRM lead id, last attempt time, website reference and reconciliation fields |
| Sender | **None.** Nothing ever sent the queue | New Edge Function `crm-sync` |
| Website duplicate rule | `enqueue_crm_lead` marked a second enquiry from the same mobile for the same kind and home within 24 h as `duplicate` and never sent it | **Removed** (section 7: the CRM handles duplicates). BL-024's rule that returns the first reference when the *identical* request is sent twice within 24 h stays: that stops accidental repeat taps, it is not customer matching |
| Console | "CRM queue" tab (Super Admin): state, lead, kind, tries, last error, Send now; sending on/held switch | Rebuilt: statuses, website reference, CRM lead id, last attempt, reason, filter, Send again, Found in CRM |
| Repeat taps | Submit buttons disabled while sending; same request in one visit is not sent again; inputs kept on failure; confirmation shown only after the database insert returns a reference | Unchanged |

### Channels (all reach the queue through the two triggers)
| BL-025 channel | Where on the site | Saved as |
|---|---|---|
| Property-specific enquiry | Property page: price sheet, call back about a home, "Time my commute" | `briefs` via `submit_lead` (intent `price`, `callback`) with the project |
| Requirement-based | Homepage form, Homes, neighbourhoods, Work with us (BL-024) | `submit_lead` intent `shortlist` |
| Site visit | Property page, Compare "See them on one day" | intent `site_visit` |
| Second Opinion | Homepage link, property assessment, YES Test "Request a Decision Note", quote check | intent `second_opinion`, or a signed-in `second_opinion` brief |
| EOI | Property page EOI form (behind `eoiIntakeEnabled`, currently off) and the EOI explainer's "Register my interest" (call back) | `eois`, or intent `callback` |
| General advisory | Contact page, phone bar "Get a call back", Work with us briefs | intent `callback`; signed-in briefs |
| Advisory tools, on request | Life Profile hand-over, YES Test, commute timing | `shortlist`, `second_opinion`, `callback` only when the visitor sends the form |

Browsing, Life Profile answers, the commute calculator and other tools write only `discovery_events`, which never reach the queue.

## Sync statuses
| Console | Outbox state | Meaning |
|---|---|---|
| Held (sending off) | `held` | Sending is switched off in the console. Turning it on releases these |
| Pending | `pending` | Waiting for the next run (or for its retry time) |
| Processing | `sending` | Claimed by a run |
| Synced | `delivered` | CRM replied 201 with an id; the id is stored as `crm_lead_id` |
| Failed | `failed` | The CRM said no (400, 401, other 4xx), the entry cannot meet the contract, or 6 tries failed |
| Reconciliation required | `uncertain` | Timeout, broken connection, 504, or a 2xx without an id: the lead may exist. Never retried by itself |

Retries are automatic only for confirmed non-delivery: 500 (the contract says the lead was not saved), 502, 503, 429, DNS or refused
connection. Waits grow 2, 4, 8 … minutes (6 h at most), then Failed after 6 tries. An entry left in Processing for 10 minutes (a run
that stopped mid-way) moves to Reconciliation required.

Super Admin actions: **Send now** (held or failed), **Send again** (reconciliation required, with a warning to check the CRM first),
**Found in CRM** (marks Synced, optionally with the CRM lead id). Each is in the audit log.

## Field mapping
| CRM field | From |
|---|---|
| lead_name | Name typed, or the account's name (signed in). Cut to 200 |
| phone | Mobile in +91 form, as `submit_lead` stores it |
| email | Email typed with the enquiry, else the account email. Left out when empty or not valid (never sent as "") |
| lead_source | Always `Brickloop Website`, set in the Edge Function |
| lead_status | Always `New`, set in the Edge Function |
| budget | Budget answer |
| preferred_location | Chosen zones and localities, then the area, without repeats. Cut to 200 |
| property_interest | Home name, unit, configuration, property type, homes mentioned; else the enquiry type. Cut to 200 |
| notes | Enquiry type, website reference, submitted time (IST), project name and id, EOI type, unit or configuration, property type, buying for, timeline, budget, areas, preferred contact and calls, preferred time, visit day, campaign tags (utm, gclid, fbclid), landing page, referring site, consent version, time and record, then open items and the customer's message. Trimmed at 5,000 with a note that the full enquiry is in the console |

Confidential briefs (signed-in "Work with us" briefs such as landowner or developer mandates) send name, mobile, email, type,
reference and consent only; the notes say to open the brief in the console. This keeps the rule BL-024 kept. The full enquiry and
consent stay in Supabase for every channel.

## Files
- `supabase/functions/crm-sync/index.ts`: the Edge Function (Deno). Takes no input; answers 200, 503 (secrets not set) or 500.
- `supabase/functions/crm-sync/sync.js`: one run: claim up to 3 batches of 10, send, record each result.
- `supabase/functions/crm-sync/map.js`: field mapping, 5,000-character notes, reading CRM replies, Basic Auth header.
- `supabase/migrations/20261221035921_crm_sync.sql` and `supabase/rollback/20261221035921_crm_sync.sql`. Applied to the Brickloop
  project on 21 Dec 2026 as version 20261221035921 (same statements; the applied copy has a shorter header comment).
- `supabase/migrations/20261223100100_crm_sync_schedule.sql`: the 5-minute schedule (pg_cron and pg_net). Was optional; made a migration by the 23 Dec QA fixes (docs/QA-2026-12-23.md).
- `lead.js`, `account.js`: after an enquiry is saved, a request with no data asks `crm-sync` to run. `config.js` `crmSync: true`.
- `account.js`: console CRM tab; Today tile "CRM sync needs a look".

## Deploying (each step waits for Suraj's yes)
Done on 21 Dec 2026 on his "Apply and deploy": steps 1 and 3 (migration live as 20261221035921; `crm-sync` version 1 active,
JWT verification off). Sending is still held. Still to do: 2 (his secrets), 4 (optional), 5 (merge), 6 (live test lead).
1. Apply the migration to the Brickloop project (rename the file to the applied version).
2. Set the two secrets (below).
3. Deploy `crm-sync` with JWT verification **off** (`supabase functions deploy crm-sync --no-verify-jwt`, or the dashboard toggle
   "Enforce JWT verification" off). The function takes nothing from the caller, so a visitor's nudge cannot change what is sent.
4. Apply `supabase/migrations/20261223100100_crm_sync_schedule.sql` (QA 23 Dec; was optional).
5. Merge the PR so the site sends the nudge.
6. End-to-end test with an identifiable test lead (name `BL-025 TEST LEAD`, his own number) with sending switched on, then check it in the CRM.
   Sending stays **held** until a Super Admin turns it on in the console, so nothing reaches the CRM before that.

### Setting the CRM API secrets (Suraj, in the Supabase dashboard)
1. Open supabase.com/dashboard and pick the project **brickloop**.
2. In the left menu open **Edge Functions**, then **Secrets**.
3. Add a secret named `LEADS_API_USER` with the CRM API user as its value. Save.
4. Add a secret named `LEADS_API_PASSWORD` with the CRM API password as its value. Save.
5. Nothing else is needed: the function reads them on its next run. Use the dedicated API credentials, not a CRM login.
Never paste them in chat, a commit, `config.js` or a browser tool. To change them, edit the same two secrets.

## Security
- Credentials live only in Edge Function secrets. Browser code holds no CRM address, key or credential (checked by a test).
- The browser never calls the CRM and never sends lead data to the function; `lead_source` and `lead_status` are fixed server-side.
- `claim_outbox` and `finish_outbox` run only as the service role; `retry_delivery`, `reconcile_delivery` and `set_crm_delivery`
  only for Super Admin; the queue is readable only by Super Admin (existing RLS).
- Function logs hold outbox ids and outcomes only. Stored failure reasons are our own sentences, with CRM field names at most.
- Spam and rate limits stay as they are in `submit_lead` (honeypot, 3 per mobile per 10 minutes, 60 per 5 minutes, consent required).
- No KYC documents or cheque images exist in these flows, and none are sent.

## Tests
- `node --test tests/crm-sync.test.mjs` (no packages): mapping for all 7 channels and confidential briefs, contract limits, email,
  required fields, consent, notes limit, every CRM reply (201, 201 without id, 400 both kinds, 401, 429, 500 both kinds, 502, 503,
  504, 404, timeout, DNS, broken connection), a full mocked run, a hanging CRM, missing secrets, no secrets in logs or browser code.
- `node tests/crm-sync-db.cjs` (needs `@electric-sql/pglite`): the migration on the live definitions, queue context, no duplicate
  marking, consent records, RLS and grants, statuses, backoff, stuck entries, retry and reconcile with audit, rollback.

## Known limitations
- The CRM must be reachable from Supabase's network; checked only with mocks until the live test.
- Without the optional schedule, retries and a backlog go out on the next enquiry or when a Super Admin opens Send now.
- Anyone can start a run (it takes no input). The cost is a Supabase function call; it sends only queued enquiries.
- The console shows the newest 300 entries.
