# Section 6 · Navigation, service pages, enquiry routing and Our Partners (23 Dec 2026)

Built on main at cd6cb89 (after PR #38). On Suraj's yes (23 Dec 2026) the migration was applied (version 20261223132952), crm-sync redeployed and the PR merged. CRM sending stays off.

## What changed
- **Header** (`index.html`, `nav.js`, `nav.css`): Logo · Homes ▾ · Land Acquisition · Retail Leasing · About ▾ · Speak to us · account icon.
  Homes: Brickloop Selection (`#discover`), Life Profile, How we assess, The YES Test, Decision Note, Get a second opinion.
  About: About & fees, How we assess, Our Partners (`#/partners`), Credentials (`#/about/credentials`, the K-RERA registration block on About).
  The menus are disclosure buttons: click, Enter or Space; Down and Up open and move in; Home, End; Escape closes and returns focus;
  Tab out or a click elsewhere closes on larger screens. On phones they fold open inside the Menu panel, which also carries Speak to us.
  The account icon keeps the existing sign-in behaviour (`account.js` changes its hidden label to Sign in or Account).
- **Service pages** (`pages.js`): `#/land-acquisition` and `#/retail-leasing`, a short list of services and two actions each
  (Offer land · Share a land requirement; Find a location · Offer a property). Each opens the enquiry form with the service and role chosen.
- **Enquiries** (`lead.js`): the contact page (`#/contact`, `#/contact?service=land|retail`) and the service actions use one form with a
  choice of Homes, Land Acquisition or Retail Leasing. Homes is the existing call back form. Land asks role, location, extent with unit and
  preferred structure; Retail asks role, location, area in sq ft, lease type and timeline; property details are optional; no uploads.
  Switching service clears the other service's answers, keeps name, mobile, email and contact choice, and asks for consent again.
  Signed-in visitors' account details are used as before; guests give a mobile or an email. Duplicate taps, failure and retry work as before.
- **Database** (`supabase/migrations/20261223132952_service_enquiries.sql`, applied 23 Dec 2026; rollback in `supabase/rollback/`):
  `submit_lead` accepts `land_acquisition` and `retail_leasing`, checks their answers, keeps only that service's answers, and saves them as
  general_enquiry briefs like other website enquiries (the account forms' land and commercial kinds require their own fields). `briefs_enqueue` carries service, role,
  answers and the source page into the CRM queue. No new table, column or enum value.
- **CRM mapping** (`supabase/functions/crm-sync/map.js`, deployed 23 Dec 2026): the CRM has no fields for service or role, so `property_interest`
  reads e.g. "Land Acquisition · Landowner offering land · Joint development", `preferred_location` is the location, and the notes list
  service, role, location, extent, structure, area, lease type, timeline and the page the enquiry came from. Homes mappings are unchanged.
- **Our Partners** (`#/partners`): one record per company (34) with its groups; 20 residential, 20 land, 3 retail, Capstone in two groups.
  No logos are approved yet, so names show as text and the row above the homepage footer is the View all partners link alone. To add an
  approved monochrome logo, put the file in `img/partners/` and add it to `LOGOS` in `pages.js`.

## Order of release
Apply the migration before (or with) the merge: until it is applied, Land and Retail enquiries are refused by the database
("unknown request") and the visitor sees "We could not send that just now" with call and WhatsApp links. Redeploy `crm-sync` so CRM leads
carry the service lines; without it they still reach the CRM, labelled by the request type only.

## Tests
- `node --test tests/section6.test.mjs` (no packages): header order, partner counts, 404 redirects, CRM mapping.
- `PGHOST=… PGPORT=… PGUSER=… sh tests/service-enquiries-db.sh` (local PostgreSQL): the migration on the live definitions, all four service
  actions, server-side clearing of unrelated answers, required answers, duplicates, signed-in, Homes unchanged, CRM mapping of the queued
  entries, applying twice and rollback.
- `node tests/section6-ui.cjs` (jsdom): menus and keyboard, phone menu, deep links, service pages, partners, the four actions, switching,
  validation, email-only, failure and retry, duplicates, signed-in.
