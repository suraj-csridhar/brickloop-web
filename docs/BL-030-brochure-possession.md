# BL-030 · Brochure requests and the possession timeline

Suraj's spec of 25 Dec 2026: brochures go by email on request, floor plans stay public, and possession becomes an explicit status.

## What changes for visitors

- **Floor plans** stay on the property page, free to view and open full screen. No form in front of them.
- **Brochure**: the Download link is gone. When a home has an approved brochure and takes enquiries, the property page shows **Email me the brochure**. The visitor gives an email address and nothing else (it is filled in when signed in). No mobile, no account, no tick box for marketing. The page says the address is used only to send that brochure, and that today's prices and availability come from an advisor.
- The email has a download link that works for **7 days**, a link back to the property page for the floor plans, and the same note about prices and availability. Nothing else: no offers, no other homes.
- Every answer is said as it is. Sent, already sent in the last day, on its way, too many requests, not available, and "nothing was sent" for any failure. The page never says sent unless the email service accepted the email.
- **Possession** reads the same on homepage cards, Homes (grid and list), Compare and the property page: `Expected possession: Dec 2029` (or `Q3 2029`, or `2029` when only the year is confirmed), `Ready to move`, `To be confirmed` or `Not applicable` (plots). Earliest possession sorts ready homes first, then dates, then plots, then homes to be confirmed.

## What changes for the team

- **Team console → Listings → Edit → Possession**: a status (Expected possession, Ready to move, To be confirmed, Not applicable for plots), and for Expected a year with an optional month or quarter. The free-text Possession box is gone; the old text stays in the database for reference.
- **Possession to check**: a panel listing every listing whose old text could not be read safely. They show To be confirmed until someone chooses a status. Choosing any status clears the flag.
- **Propose a change** (published listings): tick "Change the possession" to send the status, year and month or quarter together for approval.
- **Photos and media → Brochure**: the file opens through a link that works for 5 minutes, because the file is no longer public.
- **Enquiries**: each brochure request shows as **Brochure by email**, with the home, the email address, what the visitor agreed to and every send attempt (Sent, Not sent with the reason). Brochure requests are **not sent to the CRM**: the visitor gave no name and asked only for the file.

## How the old possession text is converted

| Old text | Becomes |
| --- | --- |
| `Possession Dec 2028` (the exact form the console wrote) | Expected possession, Dec 2028 |
| Empty, on a plot | Not applicable (what the site already showed) |
| Empty, on any other home | No status, flagged: "No possession was stated" |
| Anything else, for example `Occupancy certificate received` | No status, flagged with the old text |

Nothing becomes Ready to move by itself. On the live database today that means p01, p03, p05, p07 and p08 become expected dates, Gulmohar Plots becomes Not applicable, and Cubbon Row, Tabebuia Heights and the three QA drafts are flagged.

## Database (`supabase/migrations/20261225090000_brochure_requests_possession.sql`)

- `projects`: `possession_status`, `possession_year`, `possession_month`, `possession_quarter`, `possession_review`, with a trigger that checks the rules in plain words.
- `review_project_change`: applies a proposed possession as one group.
- `listing-brochures` bucket becomes private. Staff keep reading it through the existing `listing_brochures_staff_read` rule.
- `briefs_has_person` allows a guest brochure request with an email and no name.
- The `briefs_enqueue` trigger gets a condition so brochure requests skip the CRM queue. The function itself and crm-sync are unchanged.
- `brochure_deliveries`: one row per send attempt. Staff can read it; only the server writes it.
- `brochure_request_start` and `brochure_request_finish`: service role only. Limits: one email per address and home per day; one send at a time; 5 attempts an hour per address; 10 an hour per network (kept as a code that changes daily, never the address); 100 an hour per home; 300 an hour overall.
- Rollback: `supabase/rollback/20261225090000_brochure_requests_possession.sql`.

## Edge Function `brochure-request`

`supabase/functions/brochure-request/` (deploy with JWT verification off; guests use it). It checks the request with the database, makes a 7-day signed link to the private file, sends one email through [Resend](https://resend.com)'s HTTP API and records the result.

Emails go from `Brickloop <info@brickloop.co.in>` (Suraj's choice, 25 Dec 2026), so `brickloop.co.in` itself must be verified in Resend.

Secrets, set in the Supabase dashboard, never in the repository:

- `RESEND_API_KEY`: the Resend API key. The only one needed.
- `BROCHURE_FROM` (optional): a different sender, on a domain verified in Resend.
- `SITE_URL` (optional): the website address used in the email. Defaults to the GitHub Pages copy.

Without the key, every request is recorded as Not sent ("Email sending is not set up yet.") and the visitor is told nothing was sent.

## Going live, in order

1. Create a Resend account, add the domain `brickloop.co.in`, copy the records Resend shows into the domain's DNS, and wait for Verified. Resend's bounce records sit on a `send.brickloop.co.in` subdomain, so the mail records that deliver to info@ are not changed.
2. Create a Resend API key with sending access only, and save it as `RESEND_API_KEY` in Supabase → Edge Functions → Secrets.
3. Apply the migration. The brochure bucket is private from this moment, so existing download links stop working (there are no brochures live today).
4. Deploy `brochure-request` with JWT verification off.
5. Merge the pull request (GitHub Pages publishes it).
6. Choose a status for each listing under Possession to check.
7. Send one test request to an address you own, and check the email, the link and the Enquiries entry.

## Tests

- `PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh tests/brochure-possession-db.sh`: the migration on a scratch PostgreSQL with `supabase/tests/brochure_possession_stub.sql`, then `supabase/tests/brochure_possession_test.sql` (conversion, rules, limits, duplicates, CRM queue, access), a second run and the rollback.
- `node --test tests/brochure-request.test.mjs`: the Edge Function against stand-in database, storage and email replies.
- `node tests/brochure-possession-ui.cjs` (needs jsdom): property page, cards, Homes, Compare, sorting, the brochure form's every answer, and the console.
- Updated: `tests/property-detail.cjs`, `tests/catalog-life.test.mjs`, `tests/listings-console.cjs`.

## Out of scope

Brickloop Score, the recommendation engine, unit inventory and exact all-inclusive pricing.
