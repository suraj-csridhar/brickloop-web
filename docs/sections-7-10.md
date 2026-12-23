# Sections 7 to 10 · Review journey, compact enquiry form, people and saved homes, credibility by service (23 Dec 2026)

Built on main at 89d6a35 (Section 6). Not merged, and the database change is not applied.

framework.md and the "9C work" named in the brief are not in the repository or the project's history. The 32 checks in
`assess.js` and `public.assessment_checks` (How we assess) are used as the assessment specification, and nothing that exists was removed.

## 7 · One review journey
- **The YES Test** (`#/yes-test`, `assess.js`) opens with "What are you deciding today?" (whether to visit, what to ask before negotiating,
  whether to pay an EOI or booking amount), then the three quick checks (registration, the full price, the commute) with all 32 on demand.
  It works for a home outside the selection (the project name is optional) and without an account.
- Results open with the most important open question and its next step (`review-core.js`, `leadItem`): a gate check answered No first,
  then a No in today's decision, then Not sure. Visit readiness and payment readiness are shown apart (`readiness`). A gate check answered
  No stops payment whatever else fits. Every result says it is the buyer's own answer, not checked by Brickloop.
- **Ask for a second opinion** shows exactly what would be shared (home, decision, answers) with an unticked box. Without the box the
  request goes without the answers, which stay in this tab (sessionStorage). The request form opens with the home or outside project
  already filled in, so nothing is typed twice; answers stay in the tab through a sign-in in the same tab.
- **The Decision Note** example (`#/decision-note`) and the buyer's own note (`#/opinion/…`, owner-only through the existing row rules)
  open with the action, the trade-off and what would change it. Evidence, reviewer, fees, scope and review date open on demand; Print or
  save PDF opens them all first. A note is marked **Reopened** when an approved assessment it used has been replaced (for example a revised
  quote) and **out of date** after 90 days. A Red on a gate check is shown before anything else. The example is labelled
  "Fictional example · not a client record".
- The scoring engine is unchanged. The reviewer workflow already exists (advisor prepares, Super Admin shares; nothing is published
  automatically), so no new queue was added.

## 8 · The compact enquiry form (`lead.js`)
One single-column form on the homepage, the contact page, Work with us and every contextual button:
How can we help? (Find a home, Review a shortlisted home, Compare my options, with the originating action chosen; Section 6's role
choices for Land Acquisition and Retail Leasing) → **Mobile number or email** (a signed-in visitor sees a masked value and Change) →
WhatsApp or a phone call for a mobile (WhatsApp first; a call only if chosen), email for an email address → one unticked consent box
naming Brickloop, the request and the channel, re-asked when the channel changes → optional developer-sharing box → privacy notice →
**Add details (optional)**: name, budget, timeline, location and the service's own details → **Send request**.
Inline errors, answers kept on failure, repeated taps send once, the thank-you shows only after the database returns a reference and
names the channel without promising a response time. CRM failures stay in the existing CRM queue for retry.
A second opinion says what the buyer receives and the fee before anything is sent. The fee line reads from `BL_CONFIG.secondOpinionFee`
once Brickloop confirms it; until then it says any fee is given in writing before any commitment and that the developer may pay a commission.

Database (`supabase/migrations/20261223150000_sections_7_10.sql`, not applied): `submit_lead` accepts no name (saved as
"Name not given"), follows the channel picked on every request (a call back is no longer assumed to be a call), keeps `help` and a
separate `developer_share` (false unless ticked), and for Land and Retail needs only the role. `briefs_enqueue` passes help, developer
sharing and a missing name to the CRM queue. `crm-sync/map.js` writes them into the CRM notes (needs a redeploy with the migration).

## 9 · People, evidence and saved homes
- **A and B: Team and cases.** Profiles and customer cases live in `editorial_entries`, written in Team console → Team and cases.
  Drafts are readable only by Content Manager and Super Admin. A Super Admin publishes, and the database refuses until the person has
  approved the wording; a case also needs its dated source note, the channel disclosure and, for any photo, separate image permission.
  Published wording is locked until unpublished. The About page shows published profiles (text-only until a portrait is approved; LinkedIn
  link only to a linkedin.com/in address); the homepage shows "Meet …" only once one is published. One published case shows beside the
  second-opinion request (`#/brief/second_opinion`) as Brickloop's account, never as a quotation. **The draft texts are not in this
  repository**, because it is public; they are kept privately for pasting into the console after the database change.
- **C.** Existing work kept; no duplicate sections.
- **D: Saved homes** (`saved.js`). Save toggles on Homes cards, rows and property pages; Saved homes in the Homes menu (`#/saved`) and the
  account. Guests keep only listing ids on the device, with Undo, Clear saved homes and a note when the browser keeps nothing (tab or visit
  only). Signed in, saves use `shortlist_items` (owner-only, published homes only). On sign-in we ask before adding device saves; duplicates
  are skipped, account saves kept and imported device saves cleared. Sign-out drops the account list. Saved homes reads current prices on
  open; a home no longer published shows only as no longer listed. Compare up to three. Saving sends nothing to Brickloop or a developer.

## 10 · Credibility by service (`pages.js`)
One static row after the service explanation on each business page, then View all relationships. Land Acquisition: up to six names from
the land relationships list (a channel-partner tie alone does not qualify). Retail Leasing: Jio-BP, RoyalOak and Bloom only, with a line that
this does not mean a lease was signed or a deal completed. No logos are approved, so names show as text; `APPROVED_DISPLAY` in `pages.js`
takes approved logos, monochrome permission and confidential flags. Empty rows are not drawn. No second homepage strip.

## Tests
- `node --test tests/*.test.mjs` (includes `tests/review-core.test.mjs`).
- `node tests/sections7-10-ui.cjs` (jsdom): every acceptance case in the brief except real-device layout.
- `PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres sh tests/sections7-10-db.sh` (local PostgreSQL).
- `node tests/browser/sections7-10.mjs <folder>` (puppeteer, with the repo served on port 8765): 320, 390, 768, 1366 and 1920 wide.

## Order of release
Apply the migration before or with the merge and redeploy crm-sync. Until the migration is applied, an enquiry with no name, or a Land or
Retail enquiry without its old required answers, is refused ("We could not send that just now"), and Team and cases says it needs the
database change. Rollback: `supabase/rollback/20261223150000_sections_7_10.sql`.
