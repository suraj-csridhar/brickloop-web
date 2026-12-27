# BL-027 Website to CRM integration: activation

Goal: every eligible website enquiry ends as one confirmed lead in the Brickloop CRM, traceable by website reference and CRM lead id,
with no duplicates and no lost enquiry data. Builds on BL-025 (`docs/BL-025-crm-integration.md`); no redesign, no second mechanism,
listings untouched. Started 25 Dec 2026 from main at 17105d1.

## 1. Baseline checked (25 Dec 2026, read only)
| Item | Found |
|---|---|
| `crm-sync` Edge Function | Active, version 4, JWT verification off. Deployed files are identical to the repo (`index.ts`, `sync.js`, `map.js`) |
| CRM login secrets | Not set: every run notes `configured: false` (last run 04:50 UTC) |
| 5-minute schedule | `brickloop-crm-sync` cron job active; 288 successful runs in the last 24 hours |
| `crm_delivery` setting | `held` |
| Queue | One entry: BL-B9BB3660 (call back, test enquiry from 21 Dec), `held`, 0 attempts. Has a mobile and an email |
| Migrations | Applied up to `20261224185025_second_opinion_request` |

## 2. Gaps found and fixed in this change
| # | Gap | Fix |
|---|---|---|
| G1 | `claim_outbox` ignored the `crm_delivery` setting. An entry sent again from the console while sending was held became Pending, and would have gone to the CRM the moment the login secrets were set | `claim_outbox` hands out nothing unless sending is on. `retry_delivery` refuses while held with "Sending to the CRM is held. Turn sending on first." The console hides Send now and Send again while held |
| G2 | Holding again after sending was on left Pending entries Pending | `set_crm_delivery('held')` moves Pending entries back to Held. Synced, Failed, Reconciliation and Processing entries are left as they are; history is kept |
| G3 | Email length: the website and database accept up to 254 characters, the CRM email field 200. A longer address was silently left out, and an entry whose only contact it was failed with a vague reason | Forms now cap typed emails at 200, with a clear message. The database keeps 254 (an account email may be longer, and no enquiry is refused for it). `crm-sync`: with a mobile, the long address goes in the notes; as the only contact, the entry fails with "Not sent: the only contact is an email address longer than the CRM accepts (200 characters). Add the lead in the CRM by hand with the website reference, then mark it Found in CRM." |
| G4 | A refused login (401 or 403) marked every entry in the run Failed, one by one | The first refused entry is marked Failed with the reason; the run stops and hands the rest back to Pending untouched. The run note records `auth_failed`, and the console says "The CRM refused the login in that run, so it stopped." |
| G5 | Time limit: a run could take 3 × 10 entries × 10 s = 300 s, past the Edge Function's 150 s limit on the Free plan. Entries claimed by a run that is cut off sit in Processing and, 10 minutes later, show as Reconciliation required although they were never sent | Batches of 5; no new batch after 60 s; worst case 60 + 5 × 10 = 110 s. A new `release` outcome hands a claimed but unsent entry back without counting a try |
| G6 | Signed in with a different mobile typed: the CRM got the account's mobile, not the one typed (the email already used the typed one) | `enqueue_crm_lead` takes the mobile saved with the enquiry first, then the account's. The name stays the account's name, as the brief asks |

Unchanged and verified by tests: one queue entry per enquiry written in the same transaction (trigger); idempotency key per enquiry;
identical resubmits return the first reference; `FOR UPDATE SKIP LOCKED` claims; 6 bounded retries with backoff for 429, 500,
502, 503 and unreachable; timeout, broken connection, 504 and any 2xx without `ok: true` and an id go to Reconciliation required and are
never resent by themselves; 400 is Failed with the field names only; lead source "Brickloop Website" and status "New" set in the
function; logs carry entry ids and outcomes only; no credential in the repo or the browser code.

Files: `supabase/migrations/20261225050716_crm_activation.sql` (+ rollback), `supabase/functions/crm-sync/map.js`, `sync.js`,
`account.js`, `lead.js`, `opinion.js`, tests below.

## 3. Setting the CRM login (Suraj)
Only you do this. Never paste the password in chat, a file, a commit or a screenshot.

1. Open the Supabase dashboard and the project **brickloop** (ref `ddgjrgcjdhcnwpkpmsrf`).
2. In the left menu open **Edge Functions**, then the **Secrets** tab.
3. Add a secret named exactly `LEADS_API_USER` with the CRM API user name as its value.
4. Add a secret named exactly `LEADS_API_PASSWORD` with the new CRM API password as its value.
5. Press **Save**. No redeploy is needed: the function reads the secrets on its next run.
6. If either name already exists, edit its value instead of adding a second one.

Nothing is sent when the secrets are saved: sending stays **held**. Within 5 minutes the next scheduled run records
`configured: true`, and the console's CRM tab stops saying "The CRM login is not set". Claude checks that note; it never reads the values.

## 4. Activation steps (each needs Suraj's yes)
1. Merge this PR (the site updates on GitHub Pages).
2. Apply the migration to Supabase.
3. Redeploy `crm-sync` (becomes version 5) from `supabase/functions/crm-sync/`.
4. Suraj sets the two secrets; Claude confirms `configured: true`.
5. Decide what happens to BL-B9BB3660 (send it as a test, or mark it Found in CRM / leave it held).
6. Contract smoke tests, sent one at a time with sending turned on only for them, then held again: email only, mobile only, both,
   using contact details Suraj approves, each named "QA TEST — DO NOT CONTACT". Confirm in the CRM who the leads are assigned to.
7. Remaining live acceptance cases, then sending on for real enquiries with Suraj's approval.

## 5. Acceptance matrix status
Numbered in the order of the BL-027 brief. "Isolated" means tested here with a mocked CRM or a local database; nothing reached the CRM.

| Id | Case | Status |
|---|---|---|
| CRM-01 | Guest, email only | Isolated pass; live pending |
| CRM-02 | Guest, mobile only | Isolated pass; live pending |
| CRM-03 | Guest, both | Isolated pass; live pending |
| CRM-04 | No contact | Isolated pass (refused, "Please add a mobile number or an email address.") |
| CRM-05 | Invalid and boundary values | Isolated pass (bad mobile, bad email, 200 and 202-character email, 300-character name, 5,000-character notes) |
| CRM-06 | Missing consent | Isolated pass (refused by the form and the database; a queue entry without consent is never sent) |
| CRM-07 | Signed in, with contact | Isolated pass (account fills the gaps; a typed mobile wins) |
| CRM-08 | Signed in, without contact on file | Form code unchanged (the form opens its fields when the account has no name, mobile or email); the database refuses with no contact. Not separately retested |
| CRM-09 | Homepage shortlist | Isolated pass; live pending |
| CRM-10 | Second opinion | Isolated pass (incl. no name: lead named by reference); live pending |
| CRM-11 | General call back | Isolated pass; live pending (BL-B9BB3660 is one) |
| CRM-12 | Land Acquisition | Isolated pass; live pending |
| CRM-13 | Retail Leasing | Isolated pass; live pending |
| CRM-14 | Property enquiry | Carried forward: no published real listing yet |
| CRM-15 | Rapid repeat | Isolated pass (same reference, one entry) |
| CRM-16 | Transient error | Isolated pass (retry, max 6 tries) |
| CRM-17 | 401 and validation | Isolated pass (Failed with reason; a 401 stops the run) |
| CRM-18 | Timeout or 2xx without id | Isolated pass (Reconciliation required, never resent) |
| CRM-19 | Scheduled processing | Schedule verified live (288 runs a day); two runs at once never claim an entry twice (isolated) |
| CRM-20 | CRM field verification | Live pending (needs a confirmed CRM record) |
| CRM-21 | Delivery held | Isolated pass (nothing claimed, Send now refused) |
| CRM-22 | Confidential enquiry | Isolated pass (no message or answers in the notes, only a pointer to the console) |
| CRM-23 | Browser, network or database failure | Isolated pass for the worker (a database error stops the run; a broken CRM connection goes to Reconciliation). Form behaviour on failure (input kept, retry allowed) unchanged from BL-024; live check pending |
| CRM-24 | Secret protection | Isolated pass (no credential in browser code, logs or stored reasons) |
| CRM-25 | EOI | Not run: needs separate authorisation (EOI intake is off) |

Sign-off needs a confirmed CRM record for at least the three contract cases.

## 6. Tests
- `node --test tests/*.test.mjs` (66 checks, includes BL-027 mapping, login refusal, time budget, 2xx without id)
- `PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/crm-activation-db.sh` (queue fixes on local PostgreSQL, incl. two runs at once)
- Regression: `tests/crm-sync-db.cjs`, `tests/second-opinion-db.sh`, `tests/service-enquiries-db.sh`, `tests/qa-fixes-db.sh`,
  `tests/requirement-capture-db.cjs`, `tests/qa-fixes-console.cjs` (adds the held console check), `tests/second-opinion-ui.cjs`,
  `tests/section6-ui.cjs`, `tests/requirement-console.cjs`, `tests/admin-readiness-console.cjs`

## 7. Live test 1 and root cause (25 to 27 Dec 2026)
Run on 25 Dec 06:47 UTC with Suraj's yes: three QA TEST enquiries (BL-1329A916 email only, BL-54B612C9 mobile only,
BL-F0408781 both). The CRM answered **401** to the first; the run stopped and handed the other two back (fix G4). No lead was
made. Sending went back to held. BL-B9BB3660 was kept out of the CRM with a note. Function logs from 25 Dec are past the
plan's retention; the stored reason is the record.

Read from the CRM's own code (`suraj-csridhar/brickloop-deal-flow`, `src/routes/api/public/leads.ts`, read only):
| Finding | Effect | Fix |
|---|---|---|
| R1. The CRM compares the Basic Auth user and password with its own `LEADS_API_USER` and `LEADS_API_PASSWORD`, exactly (case, spaces, line breaks). Missing values give 500, not 401 | The 401 means the Supabase secrets differ from the CRM's own. The website's header encodes exactly `user:password` (tested) | Suraj makes both pairs identical (CRM hosting secrets and Supabase Edge Function secrets) and publishes the CRM if its host needs it |
| R2. The CRM requires `phone` (API schema `min(5)`, `leads.phone NOT NULL`) | Every email-only enquiry would be refused (400) | Suraj's decision: the CRM accepts email-only leads (change in the CRM), or another rule |
| R3. The CRM keeps one lead per name and mobile (`leads_name_phone_unique`) and answers 409 | A second enquiry from the same person makes no new lead | 409 now reads as a clear Failed reason ("already has a lead … mark it Found in CRM"); never resent |
| R4. 400 replies carry zod's `fieldErrors` | Field names were missing from the stored reason | Reasons now name the fields (phone, email …) without the CRM's words |
| R5. Website leads are saved with no `assigned_to` | They arrive unassigned | Suraj confirms who assigns them in the CRM |
