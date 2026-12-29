# Super Admin delete and log space (29 Dec 2026)

Suraj's ask: "let us have an option to Delete as well on each tabs in Admin Console. Only Super Admins can see the option, once they delete its removed for good - including Brochures, Images etc to free up DB space."

## Where Delete is
Only a Super Admin sees it, and the database checks the role again (`admin_delete`), so a hidden button is not the only protection.

| Tab | What a Delete removes | Refused while |
|---|---|---|
| Enquiries | the enquiry or EOI, its timeline, its second opinion, its CRM queue entries | |
| Second opinions | the second opinion (the enquiry stays) | |
| Listings (More actions) | the listing, photos, floor plans, brochure, leftover uploads, assessments, proposed changes, saves; testimonials stay without the link | enquiries, EOIs or second opinions name it |
| Listings, Builders | an unused builder | listings use it |
| Assessments | the assessment and every version | |
| Corridors | the corridor, its market figures and links; homes and metro lines stay | an assessment check uses its figures |
| Testimonials | the testimonial and its photograph | |
| CRM queue | the website's queue entry (the enquiry stays) | it is being sent right now |
| People and roles | the account, roles, saved homes, consents, their enquiries and EOIs; work they did stays, unassigned | it is your own account or a Super Admin's |

Leads already sent to the CRM stay in the CRM; the confirmation says so. Life Profile visits and the Audit log have no Delete yet: they wait for the decision on logs below.

Stored files: Supabase does not let the database delete files, so `admin_delete` lists them in `file_deletions` and the console removes them through Storage straight after. Any that fail are retried on the next delete or when a Super Admin opens the Overview. A file another record still uses is never listed.

## Log space, measured on the live project, 29 Dec 2026 06:40 UTC

- Database 18 MB of the free plan's 500 MB; most of it is Postgres and Supabase's own baseline. Storage: no files yet (1 GB allowed).
- `audit_log` 1.2 MB, 1,837 lines since 15 Dec, about 290 a day (190 KB a day). About 288 of those a day are the CRM sync's 5-minute "last run" note being recorded as a settings change.
- `cron.job_run_details` 0.7 MB, about 290 lines a day (100 KB a day): the history of the 5-minute CRM job, which nothing clears.
- `net._http_response` 0.26 MB; clears itself after 6 hours. `discovery_events` 107 visits, about 10 KB.
- Together about 0.3 MB a day, roughly 110 MB a year at today's rate: no risk of filling 500 MB soon, but about nine tenths of it is the CRM sync's routine noise.

Nothing has been purged. The options are in the pull request for Suraj to pick.

## Decision, 29 Dec 2026
Suraj: "Add logs only when there is an error or warning, not for every success." Done in `supabase/migrations/20261229120000_quiet_logs.sql` and `supabase/functions/crm-sync/sync.js`:
- The CRM sync's last-run note is still updated every 5 minutes (the CRM queue tab uses it), but the audit log records it only when that run had a problem. Changes by people are recorded as before.
- A tidy job removes successful scheduled-job runs an hour after they ran, from the moment the change is applied; failed runs and earlier history stay.
- The crm-sync function writes no log line for a delivered entry.
