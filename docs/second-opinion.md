# Decision Note example and question-first second opinion (24 Dec 2026 review, sections 6 and 10)

Built on main at 4a2a481. Residential buyer journey only. The Ink on Paper design, homepage fixes, routing, scoring rules and
the existing enquiry path (`submit_lead`, CRM queue, `crm-sync`) are reused, not replaced.

## Section 6: the Decision Note on the homepage
- **One source** (`data.js`, `BL.decisionExample`): the fictional example. The homepage preview (`opinion.js`, `#dnExample`)
  and the full note (`assess.js`, `#/decision-note`) both draw from it. Labelled "Decision Note · Fictional example".
- **Homepage** (`index.html`, The Brickloop Difference): brand line and intro, then the example, then the five checks, then
  three paths. The old "Read a Decision Note" path is removed (it duplicated the example). Two columns on desktop
  (Home A beside Home B), stacked on phones; the recommendation is always visible. Actions: Read the full Decision Note
  (`#/decision-note`) and Get a second opinion (opens the flow below, carrying no home or amount from the example).
- **Full note**: same example, plus the trade-off, Before paying, print or PDF, and the "Who reviews it and who pays" link.
  A new line separates a visit from payment: "A visit, not a payment. This recommends which home to visit first. It does
  not clear either home for payment." Its action is now Get a second opinion.

## Section 10: the second opinion starts with the buyer's question
- **Where**: `#/brief/second_opinion` as a page (direct links), and the same flow over the page from every second-opinion
  action: hero shortcut, Homes menu, homepage example, full note, property page, compare page (new action, carries the
  homes compared), YES Test ("Ask for a Decision Note", carries the home), true-cost "Check my quote" (ticks the price
  question). Close or Escape keeps the draft and returns focus to the action (to the Homes button when the menu closed).
  No sign-in. Other enquiry forms are unchanged.
- **Step 1**: six concerns, one or more; Something else reveals a short field; Continue after the options.
- **Step 2**: search listed homes or add a project we do not list with its locality; up to three, editable and removable;
  "I haven't shortlisted yet"; a second home is invited for the "which home" question but never required. One optional
  follow-up from the first concern that has one (price: what the quote leaves out; location: which daily journey; wait:
  when they need to decide). Life Profile answers and YES Test open questions are offered, unticked, and sent only if
  ticked. No uploads.
- **Step 3**: editable summary, what happens next, fees, contact (mobile or email; name optional; a signed-in buyer sees a
  masked account mobile and email with Change), reply choice (WhatsApp, a chosen call, or email), exactly what is sent,
  an unticked consent worded for the chosen reply (a new choice asks again), the limits of that consent and the privacy
  notice (new tab). Request my second opinion saves one request; the confirmation and reference show only after the save.
- **Drafts** stay in this tab (`sessionStorage` `bl-so-draft`), cleared on sending or Discard. Nothing is sent before the
  last step. No personal data goes in the address or to analytics (the flow sends no analytics events).
- **Repeats**: a second tap while sending does nothing; each set of answers has a random `request_id`, so a retry after a
  lost reply returns the first reference; the CRM queue has one entry per request (idempotency key `briefs:<id>`), so a
  CRM retry never makes a second lead.

## Database (prepared, not applied)
`supabase/migrations/20261224190000_second_opinion_request.sql`, rollback in `supabase/rollback/`:
- `submit_lead` takes the new request (marked by `details.concerns`): concerns, homes (published listing ids, or name and
  locality), no_shortlist, one follow-up, Life Profile, entry point, consent time and scope ("reply to this request only"),
  request_id. The name is optional for this request only. Older second-opinion forms and every other request keep their rules.
- `briefs_has_person` lets a guest second opinion have no name (consent and a mobile or email are still required).
- `briefs_enqueue` carries the new fields to the CRM queue. `crm-sync/map.js` writes them into the lead notes, and names a
  lead with no name "Name not given (BL-...)" because the CRM requires a name. **Redeploy crm-sync** with this file.

**Order of release**: apply the migration and redeploy `crm-sync` before (or with) the merge. Until the migration is applied,
a request sent without a name is refused ("Please add your name.") and the new fields stay only in the message text.

## Draft wording for Suraj to approve
- Fees: "A developer may pay Brickloop a commission if you buy a home through us. If a separate fee would apply to you, we
  tell you the amount and ask for your agreement before any paid work starts. Sending this request does not commit you to a fee."
  No fee amount is stated anywhere in the repository, so none is given.
- What happens next: "A Brickloop advisor will review your question, explain the trade-offs and flag what still needs
  checking. A person reads every request, so the reply is not instant."
- Consent (one, by reply choice): "I agree that Brickloop may reply to this second-opinion request on WhatsApp." / "… may call
  me about this second-opinion request." / "… may email me about this second-opinion request."
- Limits: "This only lets Brickloop reply to this request. It does not let us share your details with a developer, send you
  marketing or register an expression of interest (EOI) for you."
- Full note: "A visit, not a payment. This recommends which home to visit first. It does not clear either home for payment."

## Tests
- `node tests/second-opinion-ui.cjs` (jsdom): 12 groups: homepage example, full note, every entry point and focus return,
  each step, Back and Edit, consent, failure and retry, duplicate taps, no shortlist, email only, discard, YES Test reuse,
  signed in, other forms unchanged.
- `sh tests/second-opinion-db.sh` (local PostgreSQL): the migration on the live definitions, guest without a name, retry
  by request_id, refused requests, email only, signed in, older forms, one CRM queue entry each, CRM mapping, apply twice,
  rollback.
- `node tests/browser/second-opinion.mjs <site> <shots>` (puppeteer, database and CRM stood in): 360, 390, 768 and 1440 px.
- The older jsdom tests now load `opinion.js` too; `buyer-journey.cjs` and `qa-fixes-console.cjs` follow the new flow.
