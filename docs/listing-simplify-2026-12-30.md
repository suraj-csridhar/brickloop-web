# Listings and admin console simplification, 30 Dec 2026

Suraj's brief: simplify the customer listing experience and the console for a curated portfolio of 8 to 15 projects, without losing data, controls or future intelligence. "Simplify the experience, not the intelligence behind it."

## 1. Listing cards (`app.js` `card`, used by Homes, the homepage Selection, Life Profile results and More homes)

One card everywhere: image, project name, "By" developer, location, starting price marked indicative, configurations, status and expected possession, the short "Why we selected it" reason where a Super Admin has written one, and one link, Explore project. Gone from cards: the Featured badge, the type tag, the EOI button, Compare. The Sample label stays. The list view on Homes shows the same card in a row. The homepage Selection still needs both notes to feature a home, but its card now shows only the reason; the compromise moved to the project page.

## 2. Project page (`app.js` `renderProp`, styles in `listing.css`)

Six sections, in the bar at the top: Overview, Why we selected it, The development, The homes, The neighbourhood, Documents and enquiry.

- Anything a listing does not state reads "Not yet confirmed", and the Overview says when Brickloop last checked the details and against how many sources.
- Prices read "Indicative starting price" and "not all-inclusive"; the page says an advisor confirms what is still open with the developer.
- Specifications open on request; amenities and neighbourhood lists show the first few with "Show all".
- No brochure or floor plan download. Floor plans show as previews. "Request by email" opens a form (`lead.js`, intent `brochure`) that needs an email address and is saved through `submit_lead` as the existing `price` request with `open_items` "Brochure and floor plans, by email", so the database and the CRM need no change. The public catalogue query no longer fetches brochure files.
- The Brickloop Score section is off the page (Phase 2). YES Test, True Cost and the second opinion moved to Documents and enquiry. The visit form beside the page is unchanged.

## 3 and 4. Console sidebar and Overview (`account.js` `consoleP`, `cToday`)

| Module | Parts (sidebar key) |
|---|---|
| Overview | `today` |
| Listings | Projects `listings`, Developers `builders`, Corridors `corridors`, Media `media` |
| Enquiries | All enquiries `enquiries`, Customer requirements `requirements`, Second opinions `opinions`, Brochure requests `brochures` |
| Content | Testimonials `clients` |
| Settings | Users and roles `people`, CRM integration `crm`, Audit log `audit` |

Who sees each part is unchanged. Assessments and Life Profile visits are hidden for Phase 2; `#/console/assess` opens Projects and `#/console/discovery` opens Customer requirements. Their code (`assess-console.js`, `cDiscovery`) and data stay.

The Overview shows published, draft, awaiting approval and need verification listings, new enquiries, failed CRM deliveries, pending approvals (only lines with something waiting) and recent business activity (listings, approvals, media, testimonials, team access; no CRM runs or settings).

"Need verification": a real listing, not delisted, with no source or last checked more than 90 days ago (`VERIFY_DAYS`).

## 5 and 6. Listings table and the five-tab editor (`cList`)

Table: Project, Developer, Location, Status, Last verified (with a Needs verification flag), Last updated, Actions. Filters: search, status, verification, samples. The lifecycle and every action are as before.

Editor tabs over one form, so switching never loses what was typed:

1. Essentials: name, developer, locality, micro-market, project type, status and its wording, price range, configurations, possession, K-RERA, enquiries, sample, EOIs.
2. Development: extent, towers, floors, total homes, density, open space, carpet area range, specifications, amenities, map pin, connectivity, employment hubs, schools and hospitals.
3. Advisory: why selected and compromises (Super Admin writes, others read), key strengths, ideal customer profile (`suits`), internal advisory notes (private), Life Profile.
4. Media and documents: source references, and the media manager (after a draft is saved).
5. Review and publish: last verified date, a live completeness list, Featured (Super Admin), preview and the lifecycle buttons.

`*` is needed to save a draft; `†` is needed before a real listing goes for approval or is published (price range, configurations, a source, a check within 90 days). Problems are listed by tab and the tabs are marked. Leaving with unsaved changes asks first (Close, Cancel, any console link, closing the browser tab). A real listing that is incomplete or unverified cannot be sent for approval or published from the console; the database still refuses one without a source and a checked-on date.

## 7. Enquiries (`cEnq`)

One Type filter: General enquiry, About a project, Home requirements, Second opinion, Brochure, floor plans or price sheet, From the YES Test or True Cost, EOI, Land or retail leasing. Customer requirements and Brochure requests open with that filter. CRM status, assignment and the detail view are unchanged.

## Database change (not applied yet)

`supabase/migrations/20261230190000_listing_simplify.sql`, additive only: `projects.development` (object of short texts and lists), `projects.strengths` (up to 8), both public like amenities, with column grants; and `project_notes`, internal notes readable and writable by the listings team only, audited, deleted with its listing. Rollback in `supabase/rollback/`. Until it is applied, the site falls back to the earlier query and the editor hides those fields.

## Tests

- New: `tests/listing-simplify.cjs` (jsdom, 17 checks), `tests/listing-simplify-db.cjs` (PGlite, 8 checks), and a check in `tests/catalog-life.test.mjs`.
- Updated for the new screens: `admin-delete-console`, `admin-readiness-console`, `auth`, `inventory`, `listings-console`, `media-console`, `property-detail`, `qa-fixes-console`, `rbac-console`, `second-opinion-ui`, `catalog-life.test.mjs`, and the real-Chrome `tests/browser/console/` sweeps.
