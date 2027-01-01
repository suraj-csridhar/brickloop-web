# Residential Discovery & Listings Revamp (1 Jan 2027)

Suraj's spec "Brickloop — Residential Discovery & Listings Revamp", with his answers of 1 Jan 2027. This page says what changed,
what was decided where the spec left a choice, what is live and what is not yet checked.

## What a visitor sees

**Header:** Homes · YES Test · True Cost · Retail Leasing · About ▾ (About, Land Advisory, Our Partners, Credentials) · Speak to us.
Land Advisory keeps its page (`#/land-acquisition`) and sits under About and in the footer; Residential Advisory is in the footer.
Speak to us opens the call-back form, which reaches the CRM like every other enquiry.

**Hero:** "Homes. / Considered differently." and "We help you find, assess and choose the right home in Bengaluru.", with
Explore our selection and Get a second opinion. The scroll story is shorter (340vh, phones 300vh) and the "Skip to the homes" link shows
from the start, so the homes are one tap away.

**Collections (`#discover`, `collections.js`, `collections.css`):** filters (location, budget, property type, configuration, possession,
Clear filters, a count), then First Look, then the six lifestyle collections in the order set in the console. Each collection is a row of
cards to scroll sideways, with previous and next buttons that show only when the row has more than fits. No tabs, no automatic rotation.
About six cards per row on a wide screen, four on a tablet, one and a half to two on a phone. A collection with one home gets one wide card.
- First Look is always first. With no launch listed (or none matching the filters) it shows "Waiting for the next launch near you?" and
  Notify me. Its cards carry a rounded label: **Register interest** (pre-launch, Suraj's answer 1: no "Accepting EOIs") or **Newly launched**.
- A lifestyle collection with no matching home is left out.
- With nothing matching at all: "Not quite what you're looking for?" and Tell us your requirements (the existing requirement form).
- Homes without a collection are on All homes (`#/homes`) only.

**Cards:** photo (or the drawing, marked Sketch), name, location · property type, starting price ("From ₹…", "Expected ₹… at launch" or
"Price on request"), configuration · possession. The whole card opens the home. No scores, notes, badges or extra buttons. Images and labels
have rounded corners (answer 3); filter boxes and buttons keep the square style.

**Project page:** Request brochure & layouts first (by email only, never a download), Speak to an advisor second, Book a site visit as a
link. A pre-launch First Look home asks for interest instead. Why Brickloop selected it, Who it is ideal for and Important compromises show
here, not on the homepage (answer 5).

**Closing block:** "Already shortlisted a home? Get a second opinion before you decide.", with the YES Test and True Cost beside it, then
the Brickloop Difference, partners and the footer.

**Removed from the customer site:** Compare (old links open All homes), the Decision Note page (old links open the YES Test; a buyer's
own note in their account still opens), the Life Profile (old links open All homes). The code is kept, unrouted.

## Launch alerts and official EOIs
Notify me saves a requirement (shortlist) marked **Upcoming Launch Interest** with location, budget, property type and configuration.
It promises nothing and asks for no money. The Register interest form on a pre-launch home stays "Interest before launch". The official
EOI flow is unchanged and still off. In the console Enquiries, Type has a new "Upcoming launch interest".

## Console
- Listing editor: **Property type** (Apartment, Villa, Plotted development, Farm and weekend) and **subtype** (12), editable; land types
  relabel Configuration as "Plot or land sizes" and hide carpet area, towers and floors. **Homepage collection** (one, required to publish)
  and, for First Look only, **Launch classification** (Register interest / Newly launched).
- Listings table: a Collection column and filter; published homes without a collection are flagged "Needs a collection".
- **Listings → Collections** (Super Admin): name, write-up, accent line, position and visibility of each collection (First Look stays
  first and visible), the homes in each, Up/Down to order them, Move to another collection. Every change is in the audit log.

## Database (applied to the Brickloop Supabase project on 1 Jan 2027 with Suraj's yes)
`supabase/migrations/20270101130000_homepage_collections.sql`, undone by `supabase/rollback/20270101130000_homepage_collections.sql`.
- New table `homepage_collections` (seven rows, spec copy), readable by everyone, editable by Super Admin only, audited.
- New project columns `homepage_collection`, `launch_classification`, `collection_order`, `property_subtype`.
- Rules: a real listing can't be published without a collection; First Look needs a classification and no other collection has one;
  moving a home clears its position; the subtype sets the older `home_type`; only a Super Admin moves a published home.
- Existing homes got a subtype from their type; none was put in a collection by the migration. On Suraj's yes: Brigade Autograph →
  First Look (Newly launched), Santorra at Godrej MSR City → Room to Grow, SOBHA OneWorld → The First Address.
- Enquiries now send lead source, homepage collection, launch classification and listing property type to the CRM
  (`briefs_enqueue`, and `crm-sync` deployed as version 15, which writes them into the lead notes).

## Tests
- `node tests/collections.cjs` (10 checks: order, rows, single layout, cards, labels, uncategorised, filters, no match, launch alert
  payload, console order) and the updated suites (`homepage-simplify`, `listing-simplify`, `property-detail`, `section6-ui`,
  `second-opinion-ui`, `listings-console`, `auth`); all 33 `tests/*.cjs` pass.
- `node --test tests/*.test.mjs`: 80 pass, including CRM notes.
- `sh tests/collections-db.sh` on a scratch Postgres 16: ALL PASSED, applies twice, rollback works. The other seven database suites pass.
- `tests/browser/collections.mjs` checks cards per row, arrows, sideways scroll, the wide single card, rounded images, no overflow, First
  Look's empty state and the project page at 390, 768, 1024 and 1440 px. **Not run yet:** the environment this was built in blocks the
  browser download. `tests/browser/homepage-selection.mjs` tests the old homepage and is replaced by it.

## Not checked yet
Real phones and browsers at each width, the live site after merge, and a live enquiry reaching the CRM with the new fields.
