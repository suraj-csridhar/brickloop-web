# BL-024 Requirement-based lead capture

Audited against the BL-024 list on 20 Dec 2026 (live database read only). The site already had one requirement form, the
"Get a shortlist" form (`lead.js`, intent `shortlist`), so BL-024 extends that form instead of adding a second one.
It is reached from the homepage form (BL-023 "Tell us what you need"), Homes ("Ask us to look for you" when filters match
nothing, and the page's "Get a shortlist"), neighbourhood pages, Work with us and the Life Profile hand-over.

| BL-024 item | Before | Now |
|---|---|---|
| Name, mobile | Required, checked in the page and in `submit_lead` | Unchanged |
| Optional email | Not asked | Optional box, checked in the page and in `submit_lead`, stored lower case |
| Purpose: self-use or investment | Not asked | "Buying for": To live in / As an investment (optional) |
| Preferred locations | One area | Any of the five zones or Anywhere, plus specific localities (up to 8 kept) |
| Property type and configuration | One mixed list (2 BHK, Villa, Plot...) | Property type and Configuration as two lists (under "Add more detail") |
| Budget range | Budget buckets | Unchanged |
| Purchase timeline | "Move in by" (possession) | "When do you plan to buy?" (wishes on possession go in "Anything else") |
| Additional requirements | Free text | Unchanged |
| No account needed | Yes | Unchanged |
| Explicit consent | One unticked box, wording and version stored | Unchanged |
| Validation, spam | Honeypot, 3 per mobile per 10 min, 60 per 5 min | Plus email check and duplicate handling (below) |
| Duplicates | Second identical request saved again (CRM outbox marked it duplicate) | Same request from the same mobile within 24 h returns the first reference and saves nothing; the same request twice in one visit is not sent at all |
| Stored securely in Supabase | `briefs` via `submit_lead`, RLS | Unchanged tables and access |
| Admin Console access | Enquiries tab, raw field names | Named "Requirements", answers in plain words, "Where this enquiry came from", email in search and CSV, Campaign in CSV |
| Confirmation without promising availability | "An advisor sends homes that fit" | "We look beyond our current selection, so finding the right home can take some time." |
| Mobile, minimal friction | Phone layout | Only name, mobile and consent are required; type, size, localities and notes are folded away |
| Source and campaign attribution | Page only | UTM tags, Google and Meta ad click ids, referring site (no query string) and first page, kept for the visit and sent with any request |
| CRM preparation (BL-025) | Notes text only | Outbox entry gains `email`, `requirement` {purpose, locations, area, property_type, configuration, home, budget, timeline} and `attribution`; notes gain a one-line summary. Confidential briefs still send no detail |

Who sees a requirement: Super Admin sees every enquiry; Sales sees only enquiries assigned to them (his rule of 19 Dec), so a new
requirement waits for a Super Admin to assign it. Content Manager and members see none.

## Database
`supabase/migrations/20261220180000_requirement_capture.sql` replaces `submit_lead` (same arguments, so open pages keep working),
`enqueue_crm_lead` (two optional arguments) and `briefs_enqueue`. No new table or column. Rollback:
`supabase/rollback/20261220180000_requirement_capture.sql`. Not applied to the live project until Suraj says yes; until then the
new answers are dropped by the live function and requests still save as before.

## Tests
- `node tests/requirement-capture-db.cjs` (PGlite, live definitions in `supabase/tests/leads_baseline.sql`): 12 checks
- `node tests/requirement-console.cjs` (jsdom): console labels, source list, CSV, Sales view
- `tests/browser/bl024.mjs` at 360, 390, 430, 768, 1024 and 1440 px: 81 checks, axe WCAG 2 A/AA on the filled form at 390 and 1440
- Not tested: the live database, real phones, the live site (github.io is not reachable from the build session)
