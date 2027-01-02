# Brickloop website prototype (v3)

The Brickloop Advisors website, served by Cloudflare Pages (project brickloop-web, production branch main) at www.brickloop.co.in. There is no build step: Cloudflare serves the repository folder as it is.

## Open it
Serve the folder over HTTP, for example with `python3 -m http.server 8000`. There is no build step and fonts are bundled in `fonts/`. Serving the files locally still uses the Supabase project configured in `config.js`.

## Pages
- Homepage: `index.html`, rebuilt on 1 Jan 2027 around seven collections at `#discover` (First Look first, then six lifestyle collections, with filters). The Life Profile, Compare and the customer Decision Note are off the site. See `docs/collections-2027-01-01.md` (earlier: `docs/homepage-2026-12-30.md`, `docs/homepage-2026-12-23.md`)
- Property pages: `#home/<project-id>`, six sections since 30 Dec 2026; listing cards and the console were simplified the same day. See `docs/listing-simplify-2026-12-30.md`
- Team console: `#/console/today`, five modules (Overview, Listings, Enquiries, Content, Settings); Assessments and Life Profile visits are hidden until Phase 2. A buyer's second opinion: `#/opinion/<id>`
- All homes with filters: `#/homes`, `#/homes?type=villa` (old `#/compare` links open it)
- Neighbourhoods, How we assess, The Yes Test, The true cost, Journal, About, Contact: `#/neighbourhoods`, `#/how-we-assess`, `#/yes-test`, `#/true-cost`, `#/journal`, `#/about`, `#/contact`

## Files
- `index.html` page structure; `site.css`, `pages.css` styles
- `day.js`, `day.css` the homepage hero's scroll story: the full stop after "address" becomes the sun over the Bengaluru drawing and leads to The Brickloop Selection. Timing, framing and caption positions are in the `SETTINGS` block of `day.js`. Reduced motion, phones held sideways and browsers without the script get the still hero
- `advise.js`, `advise.css` the opening of About, "How we advise homebuyers", as a scroll story: the plan on the advisor's table lifts off the drawing and becomes a home. The words are in `about()` in `pages.js`; timing and camera are in the `SETTINGS` block of `advise.js`. The same fallbacks apply
- `app.js` homepage, search and property pages; `pages.js` all other pages
- `assess.js`, `assess.css` the 32-check Bangalore assessment (a colour per check, the Brickloop Score from checks 1 to 25 and a separate Growth outlook from checks 26 to 32) on property pages, Compare, How we assess and the Yes Test (approved assessments only); `assess-console.js` the team console screens for assessments, corridors (market figures and metro, roads and job hubs) and second opinions, and the buyer's `#/opinion/<id>` page. `hideScore` and `hideGrowth` in `config.js` hide either number and keep the colours
- `supabase/migrations/20261217134548_homebuyer_assessments.sql` the assessment tables, access rules and actions; `20261219115602_bangalore_assessment.sql` the 32 checks, colours, stored scores and corridor data (applied to the Brickloop Supabase project on 19 Dec 2026). `supabase/rollback/` undoes each, `supabase/tests/assessment_test.sql` tests them and `supabase/seed/qa_assessments.sql` adds labelled QA cases kept off the public site
- `app-preview/assess/` a preview that shows the QA cases (an under-construction apartment scored 85 on Raintree Court, a B-khata plot capped at 29 on Gulmohar Plots) without the database
- `discovery-core.js`, `discovery.js`, `discovery.css` the homepage Life Profile (BL-003 revision): three short steps, a results headline, suggestions with the reason each home is there, Refine my choices, and optional commute and indicative EMI prompts. Answers stay in the browser tab (sessionStorage) and are never sent anywhere unless the buyer starts an enquiry
- `supabase/migrations/20261218182655_discovery_events.sql` the anonymous Life Profile measurement table and the admin summary `discovery_summary(days)`, with `supabase/rollback/` to undo it and `supabase/tests/discovery_events_test.sql` its tests
- `stories-core.js`, `stories.css` the five fictional lifestyle stories and the time calculator (BL-005 + BL-006). Since 23 Dec 2026 the Life Profile shows the one story that fits the first priority, with its tool; the separate section is gone. Drawings in `img/stories/` (interim, see its README)
- `supabase/migrations/20261219043442_lifestyle_stories.sql` story measurement (new event names, a `story` column and the admin report `lifestyle_summary(days)`), with `supabase/rollback/` and `supabase/tests/lifestyle_stories_test.sql`
- `tests/stories.test.mjs` tests for the stories, the calculator and the hand-over
- `tests/discovery.test.mjs` tests for the Life Profile rules (spec wording, headlines, budget, matching, EMI and the analytics whitelist)
- `plates.js` drawn SVG illustrations; `data.js` eight invented sample listings
- `*.svg` original Brickloop logo files, unchanged
- `fonts/` Newsreader and Geist (SIL Open Font License)

## Catalog and enquiry testing
- The catalog reads published projects from the configured Supabase project. Once any real (non-sample) project is published, only real projects show. Until then the published samples show, each labelled Sample. Setting `previewOnly: true` in `config.js` shows the bundled samples without asking the database.
- The GitHub Pages enquiry forms write to the configured Supabase project and can reach the Brickloop team. Use the private QA preview for layout and form-opening checks, or a staging Supabase project for submission tests.
- If the database does not answer within 8 seconds, the site tries once more, then says homes are temporarily unavailable, with a Retry button.

## Life Profile measurement
- Events: Life Profile viewed, Discovery started, Priority selection completed, Contextual question completed, Budget selected, Discovery skipped, Discovery completed, Results viewed, Property opened, Preferences refined, Enquiry initiated.
- Each event row holds only a random id for the browser tab, the event name, the step number, milliseconds since the start, a result's rank, the number of results and the site version. No answers, budgets, places, listing names or contact details. Browsers that send Global Privacy Control or Do Not Track send nothing, and `analytics: false` in `config.js` switches it off.
- Admins see the funnel in **Team console → Life Profile** (completion, median time, where people stop, results engagement, enquiries after completing). The 15-second target is a hypothesis to check against these numbers.
- The migration is applied to the Brickloop Supabase project (18 Dec 2026). If the table is ever missing, the site works as usual and the events fail silently.

## Tests
- `node --test tests/discovery.test.mjs`
- Database tests run against a scratch Postgres with `supabase/tests/discovery_stub.sql` first, then the migration, then `supabase/tests/discovery_events_test.sql`, which ends with ALL PASSED.

## Before launch
- Text in [square brackets], and text marked Draft copy or To verify, needs Brickloop's verified wording.
- The true cost rates were confirmed by Brickloop on 17 Dec 2026: stamp duty 5%, registration 2% (from 31 Aug 2025), cess and surcharge 0.6%, all on the higher of the price or the guidance value; GST 5% for homes under construction.
- The pages carry a noindex tag while the site is under review.

## Launch operations

- EOI-stage listings (Project status Pre-launch) need only an expected launch price, take buyers' interest and are followed up at launch: `docs/eoi-stage-2026-12-31.md`.
- Real listings of 31 Dec 2026: `supabase/seed/real_listings_2026-12-31.sql` adds 12 projects as drafts and completes the Bulwark Highgrove draft; `real_listings_2026-12-31_publish.sql` publishes the four that are complete. What is missing for each is in `docs/real-listings-2026-12-31.md` (built from `tools/real-listings/`).
- Brochure requests also email the team at the address in `settings.brochure_notify_email` once the Edge Function `brochure-notify` is deployed with the secret `RESEND_API_KEY` (`supabase/migrations/20261231040000_brochure_notify.sql`). Test: `sh tests/brochure-notify-db.sh`, `node --test tests/brochure-notify.test.mjs`.
- To add inventory, sign in as a listings editor or admin and open **Team console → Listings → Add project manually**. Save a draft, add its photos and brochure, then have an approver review and publish it. Only published non-sample listings appear in the normal catalog.
- The CRM team owns incoming enquiries. Use the real CRM owner's identifier to configure founder fallback for unassigned requests at the destination. Until that rule is configured, a staff admin must assign them in the queue or CRM. Forms carry one consent line that allows WhatsApp and calls, plus the buyer's first choice of the two; verify the CRM shows that first choice.
- Online EOI intake requires a configured developer destination for each project and a confirmed receipt. An advisor calls every EOI applicant to complete it: an OTP and, for paid EOIs, the developer's payment link online, or an advisor visit with the developer's form and a cheque in the developer's name offline. A buyer who says they are not interested is closed as Not interested and not contacted again about it. Keep online intake disabled until the developer handoff, consent and withdrawal behaviour are verified.
- Decide, set up and verify an enquiry and EOI retention policy (the draft privacy notice does not promise a fixed period yet) in Supabase and the connected CRM, including delivery queues and other copies the team controls. Decide how to handle copies held by developers and records that must be retained by law. The privacy notice alone does not run deletions.
- Before switching the domain from Lovable, approve the privacy copy, confirm CRM delivery and handling of contact preferences, verify a publish and delist cycle, and check the production domain and HTTPS. Keep the existing site available for rollback until the new site's enquiries are verified.

## BL-004 · Advisor-led Life Profile

`supabase/migrations/20261219044412_life_profile.sql` is applied to the Brickloop Supabase project (19 Dec 2026). This optional column uses the existing listing publication and role rules. Without it the catalogue retries the previous query and browsing stays available. The rollback removes the column, so export any work first.

In **Team console → Listings → Edit → Life Profile**, describe one configuration per listing. Enter only public information. Use the listing sources and checked date to support the reasons. Each selected priority needs an explanation. Tick the specific follow-up answers it supports. A general priority alone qualifies only when the buyer has not specified a narrower answer. Blank tags keep real homes in ordinary browsing only.

Use whole rupees including mandatory charges for that configuration, with a quote expiry. A project starting price cannot establish the cost of a particular home. Blank or expired quotes move to a collapsed verification group for buyers with a budget. Flexible caps allow a separate group up to 15% above the limit. Firm caps exclude it. Prices below the selected band are allowed except for the open-ended ₹5 Cr+ choice. Recheck the quote whenever the price sheet changes.

Sample homes have fictional defaults. A saved empty sample profile suppresses those defaults. New catalogue requests exclude delisted homes. Refresh an existing tab after staff changes.

**QA** — Run `node --test tests/*.test.mjs` and the matching SQL test in an isolated database. On the sample preview try Time + Space → Work commute → firm ₹1.5–2 Cr (Raintree Court), Greenery → Nearby park → firm ₹1–1.5 Cr (unconfirmed), and Financial freedom → Lower maintenance (advisor search). Verify the optional profile checkbox independently of contact consent. Only the displayed answers and refinements accompany an opted-in request. The existing shortlist pipeline carries them in CRM notes. No workplace, route or loan inputs are attached automatically.

## BL-005 + BL-006 · Different lives. Different homes.

> Superseded on 23 Dec 2026: the stories now sit inside the Life Profile (`docs/homepage-2026-12-23.md`). The notes below describe the earlier section.

One homepage section after the Life Profile (`#life-stories`). Five fictional scenarios, one at a time, moved by the tabs, the arrows, the keyboard (arrow keys, Home, End) or a swipe. Nothing rotates by itself. The genuine testimonials slot `#stories` stays separate and hidden.

- **Story 01** opens the time calculator in place: current and potential round-trip commute, days a week, and working weeks (48 by default, under a disclosure). Result = (current − potential) × days × weeks ÷ 60. A longer commute shows the extra hours; equal commutes show no change. The starting values are labelled as assumptions; no travel time is claimed. The numbers stay in the browser tab and are never sent.
- **Every story's button** hands its priority to the Life Profile (one matching engine, BL-004 advisor tags only). With no profile, results show straight away. With a different profile, the buyer chooses "Use this story" (priorities change; budget, firm limit and refinements stay) or "Keep my answers". Story 01 also offers "Find homes that could shorten my commute" (More time + Work commute). Results link back to the story.
- **No matches** show "Your home might be beyond our current selection." with "Find a home for me", the existing BL-004 sourcing form: sharing the preferences is a separate, unticked box, and nothing reaches the CRM until the buyer submits.
- **Measurement** extends `discovery_events`: lifestyle_viewed, story_viewed, story_navigated, story_cta_selected, calculator_opened, calculator_adjusted, calculator_completed (a change, then the result left for two seconds), story_matches_viewed, sourcing_initiated, plus the existing enquiry_initiated. New events carry only the story's fixed name. Admins see it under **Team console → Life Profile → Lifestyle stories**. The migration `20261219043442_lifestyle_stories.sql` is applied to the Brickloop Supabase project (19 Dec 2026). If the change is ever missing, the new events are refused and fail silently; the Life Profile's own events are unaffected.
- **Dependency on BL-004:** story matching for real listings uses the advisor tags from `20261219044412_life_profile.sql` (applied 19 Dec 2026). A real listing with no tags never matches a story; the published samples use the fictional tags in `data.js`.
- **Tests:** `node --test tests/*.test.mjs`; database: stub, `20261218182655_discovery_events.sql`, `20261219043442_lifestyle_stories.sql`, then `supabase/tests/lifestyle_stories_test.sql` (ends ALL PASSED).

## BL-017 · Admin sign-in and roles

Super Admin, Content Manager and Sales are the existing `admin`, `listings_editor` and `advisor` roles. Since 19 Dec, approvals belong to Super Admin (the Approver role can no longer be given) and Sales and Content Manager have the same access (`20261219172319_role_merge.sql`, applied to the Brickloop Supabase project on 19 Dec 2026). Only a Super Admin changes roles, invites people (the role applies when they open a sign-in link sent to that address, within 14 days) and deactivates or reactivates accounts. A deactivated account cannot sign in, every session ends, and the database refuses it at once. Enquiry access through assignment needs the Sales role. Every change is in the audit log.

Details, permissions, remaining risks and the production checklist: `docs/BL-017-admin-auth.md`. Migration `supabase/migrations/20261219112844_admin_rbac.sql` (applied to the Brickloop Supabase project on 19 Dec 2026), rollback in `supabase/rollback/`.

**Sign-in:** email and password, or an emailed sign-in link. "Set or reset password by email" sends a reset link that returns to `#/account/password`; signed-in people can also use **Your account → Set or change password** (at least 12 characters). Sign-in never creates an account from the console; Sign out ends the session on that device. Every email link returns to the page's own address, which must be the Supabase Site URL or on its allowed redirect list (see `docs/BL-017-admin-auth.md`).

**Tests:** `node tests/rbac-db.cjs` (isolated database, every role and escalation attempts), `node tests/rbac-console.cjs` and `node tests/auth.cjs` (the shipped Supabase library against simulated responses: password, wrong password, deactivated account, reset, link, recovery, console return, sign-out, expired link). They need `@electric-sql/pglite` and `jsdom`.

## BL-020 · Property detail pages

The property page (`#home/<project-id>`) was audited against BL-020 and only the gaps were built. Already in place and kept as they were: the photo gallery from BL-018 (approved media only, renders labelled, full-screen viewer, 640 px thumbnails and 1600 px images), floor plans, the brochure download, the 32-check assessment with the Brickloop Score, Growth outlook and corridor panel (metro, roads and job hubs, each with its source and date), the YES Test link, the site visit form, call and WhatsApp links, the phone contact bar, and the "no longer listed" page for homes that are not published.

Added or fixed:
- **Amenities and specifications**, one per line, as listed for the project, with the date the listing was checked. A specification such as "Flooring: vitrified tiles" shows "Flooring" as its label. The section and its link in the page bar appear only when something is filled in.
- **Map**: with a map pin, an OpenStreetMap map of the spot and an "Open in Google Maps" link. Without one, the schematic zone map stays, labelled "Schematic, not to scale".
- **Advisory tools**: beside the YES Test, "Compare it with other homes" (`#/compare/<id>`) and "Work out the true cost" (`#/true-cost/<id>`, which starts from the home's stated price, or asks for the quote, and leaves GST out for a home that is ready to move).
- **WhatsApp** beside Book a visit in the page bar on larger screens (phones already have it in the contact bar).
- **Nothing invented on real listings**: facts the listing does not state are left out instead of "To be checked" or "Status to be confirmed"; possession blank on a home that is not a plot no longer reads "Plotted development: Not applicable"; a real listing with no photos shows no drawing in their place; and the schematic room layout is kept for samples only. A missing price reads "Price on request" without "From".
- **Share and search details**: each home keeps its own address; its title, description, preview tags (`og:`) and structured data (schema.org Residence, real listings only) follow the page and are cleared elsewhere. The site keeps its `noindex` tag while under review. Link previews in chat apps need a page per home on the server, which this single-page site does not have yet.

**Console:** Team console → Listings → Edit → Property page: amenities, specifications and the map pin ("latitude, longitude", copied from Google Maps). The fields appear only once the database has the columns.

**Database:** `supabase/migrations/20261220070503_property_detail.sql` (applied to the Brickloop Supabase project on 20 Dec 2026) adds `amenities`, `specifications` (text lists, at most 60 lines of 120 and 240 characters) and `map_lat`, `map_lng` (both or neither, inside Karnataka, so a swapped pair is refused) to `projects`. Existing access rules cover them: visitors read published homes only. Rollback in `supabase/rollback/`; tests in `supabase/tests/property_detail_test.sql` (ends ALL PASSED; run inside a transaction that is rolled back). Without it the site reads listings as before and shows none of the new sections.

Also fixed while testing: a shared `#home/<id>` link opened on a phone showed "Get a call back" (with no home attached) in the contact bar instead of "Book a visit"; the bar now redraws once the page is in place. The assessment panel's notes were pale grey on ivory and hard to read; they now use the page's normal muted text colour. Cards under "More homes to consider" no longer say "Status to be confirmed".

**Tests:** `node --test tests/*.test.mjs` (includes the BL-020 catalogue fields and the fallback for an older database), `node tests/property-detail.cjs` (jsdom: page, gallery, missing data, enquiry and tools, console fields), `node tests/property-detail-db.cjs` (PGlite: migration, the SQL test, roles, visitor access, rollback) and `tests/browser/bl020.mjs` (Playwright with fixtures, 86 checks at 360, 390, 430, 768, 1024 and 1440 px: no sideways scroll, gallery, viewer, map, facts, Book a visit sending a site visit enquiry for the home, WhatsApp placement, missing data, unpublished homes, True Cost). Usage is at the top of each file.

## BL-021 · Testimonial administration

Team console → Testimonials, built on `client_stories` and the `listing-images` bucket; only the missing parts were added: photo, service, property, date, preview, unpublish, archive and restore, featuring and order, a staff-only consent note, an audit trail, and Content Manager plus Super Admin only (Sales out). Details, who can do what and the release order: `docs/BL-021-testimonials.md`. Database: `supabase/migrations/20261220092707_testimonials.sql` (applied to the Brickloop Supabase project on 20 Dec 2026), rollback in `supabase/rollback/`.

**Tests:** `node tests/testimonials-db.cjs` (PGlite) and `node tests/testimonials-console.cjs` (jsdom).

## BL-022 · Public testimonials

Published testimonials now also show on the property page they are linked to ("In their own words.", hidden when there are none); the homepage part was already in BL-021. No database change of its own; needs BL-021 (PR #29) applied and merged first. Audit against each requirement: `docs/BL-022-public-testimonials.md`.

**Tests:** `node tests/public-testimonials.cjs` (jsdom), `node tests/public-testimonials-db.cjs` (PGlite) and `tests/browser/bl022.mjs` (Playwright with fixtures, 51 checks at six widths). Usage is at the top of each file.

## BL-023 · Homepage refinement

The homepage was audited against BL-023 and only the gaps were changed: up to three **featured homes** from the Team console in the Selection (hidden when none is featured), a **"Tell us what you need"** line under the Selection that leads to the one homepage form, **Compare side by side** as a fourth advisory path, the repeated second-opinion link under the form removed, and a 760 px hero drawing for phones. No database change. Audit and tests: `docs/BL-023-homepage.md`.

**Tests:** `tests/browser/bl023.mjs` (Playwright with fixtures, 107 checks at six widths). Usage is at the top of the file.

## BL-024 Requirement-based lead capture
The one requirement form ("Get a shortlist", `lead.js`) now asks for an optional email, purpose (to live in or invest), several areas,
property type and configuration, budget, when they plan to buy and anything else, with only name, mobile and consent required. It sends
the visit's campaign (UTM tags, ad click ids, referring site, first page), does not send the same request twice, and confirms without
promising a home. The console names each answer and shows where the enquiry came from. Database change in
`supabase/migrations/20261221025224_requirement_capture.sql` (applied to the Brickloop Supabase project on 21 Dec 2026). Audit and tests: `docs/BL-024-requirement-capture.md`.

## BL-026 Navigation, mobile, accessibility and performance
Audit-then-fix pass, no redesign. Shared links open on the page asked for (no homepage flash), the homepage picture loads only on the homepage,
Inter is served from `fonts/` and Newsreader is trimmed to the weights used, five non-essential scripts wait until a shared page has drawn,
contrast and focus fixes, focusable console tables, static share tags, `robots.txt`, `sitemap.xml` and a `404.html` that sends `/homes`-style
addresses into the site. Before going live, remove the `noindex` line in `index.html`. Lighthouse results, test results and limitations:
`docs/BL-026-experience.md`.

## Section 6 Navigation, service pages, enquiry routing and Our Partners
Simplified header (Homes ▾ · Land Acquisition · Retail Leasing · About ▾ · Speak to us · account icon), `#/land-acquisition`,
`#/retail-leasing`, `#/partners`, `#/about/credentials`, and one contact form for Homes, Land Acquisition and Retail Leasing.
Database change `supabase/migrations/20261223132952_service_enquiries.sql` (applied 23 Dec 2026). Details, release order and tests: `docs/section-6.md`.

## Residential discovery: seven collections (1 Jan 2027)
Homepage collections (`collections.js`, `collections.css`): First Look with Register interest and Newly launched labels, then The First
Address, Closer to Life, Room to Grow, A World of Your Own, Beyond the City and The Long View, each a sideways row of cards, with filters
across all of them. New property types and subtypes, a required homepage collection per published listing and a Collections page in the
console. Database change `supabase/migrations/20270101130000_homepage_collections.sql` (applied 1 Jan 2027). Details, decisions and tests:
`docs/collections-2027-01-01.md`.

## Post-revamp defects BL-01 to BL-13 (1 Jan 2027)
Possession stored as a status, date and precision (`possession.js` reads and formats it everywhere), readiness only from a confirmed stage,
notify-me kept apart from official EOIs, a shorter hero, one card layout with a short display location, compact one- and two-home
collections, single empty states, advisory sections and document availability, and the console fields for all of it. Database change
`supabase/migrations/20270101170000_defect_resolution.sql` (applied 1 Jan 2027). Report, decisions and tests: `docs/defects-2027-01-01.md`.
Browser checks at 320 to 1920px: `tests/browser/defects.mjs`, run by `.github/workflows/browser-checks.yml` on pull requests.
