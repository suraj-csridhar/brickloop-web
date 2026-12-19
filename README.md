# Brickloop website prototype (v3)

A static prototype of the Brickloop Advisors website. It is for review only and is not the live site at brickloop.co.in.

## Open it
Serve the folder over HTTP, for example with `python3 -m http.server 8000`. There is no build step and fonts are bundled in `fonts/`. Serving the files locally still uses the Supabase project configured in `config.js`.

## Pages
- Homepage: `index.html` (BL-016R): hero, The Brickloop Selection (up to six published real listings), the requirements form (`#requirements`), and client testimonials when published ones exist
- Property pages: `#home/<project-id>`; all properties with filters: `#/homes`
- About, Contact, Privacy: `#/about`, `#/contact`, `#/privacy`. Navigation shows only Properties, About and Contact
- Team: sign in at `#/account` (linked quietly from the footer), console at `#/console`, `#/console/assess`, `#/console/corridors`, `#/console/opinions`, `#/console/discovery` (admins); a buyer's second opinion: `#/opinion/<id>`
- Reachable but not in the navigation: `#/how-we-assess` (linked from property assessments and second opinions), `#/zones`, `#/journal`, `#/work-with-us`
- Retired public pages (BL-016R): `#/yes-test`, `#/decision-note`, `#/true-cost` show a "no longer available" page with links to Properties and Contact; `#/compare` opens Properties; old homepage anchors `#life-profile`, `#life-stories`, `#intelligence` and `#advisor` land on the requirements form

## Files
- `index.html` page structure; `site.css`, `pages.css` styles
- `app.js` homepage, search and property pages; `pages.js` all other pages
- `assess.js`, `assess.css` the 32-check Bangalore assessment (a colour per check, the Brickloop Score from checks 1 to 25 and a separate Growth outlook from checks 26 to 32) on property pages, Compare, How we assess and the Yes Test (approved assessments only); `assess-console.js` the team console screens for assessments, corridors (market figures and metro, roads and job hubs) and second opinions, and the buyer's `#/opinion/<id>` page. `hideScore` and `hideGrowth` in `config.js` hide either number and keep the colours
- `supabase/migrations/20261217134548_homebuyer_assessments.sql` the assessment tables, access rules and actions; `20261219115602_bangalore_assessment.sql` the 32 checks, colours, stored scores and corridor data (applied to the Brickloop Supabase project on 19 Dec 2026). `supabase/rollback/` undoes each, `supabase/tests/assessment_test.sql` tests them and `supabase/seed/qa_assessments.sql` adds labelled QA cases kept off the public site
- `app-preview/assess/` a preview that shows the QA cases (an under-construction apartment scored 85 on Raintree Court, a B-khata plot capped at 29 on Gulmohar Plots) without the database
- `discovery-core.js`, `discovery.js`, `discovery.css` the homepage Life Profile (BL-003 revision): three short steps, a results headline, suggestions with the reason each home is there, Refine my choices, and optional commute and indicative EMI prompts. Answers stay in the browser tab (sessionStorage) and are never sent anywhere unless the buyer starts an enquiry
- `supabase/migrations/20261218182655_discovery_events.sql` the anonymous Life Profile measurement table and the admin summary `discovery_summary(days)`, with `supabase/rollback/` to undo it and `supabase/tests/discovery_events_test.sql` its tests
- `stories-core.js`, `stories.js`, `stories.css` the homepage section Different lives. Different homes. (BL-005 + BL-006): five fictional lifestyle stories, the time calculator inside Story 01, and the hand-over to the Life Profile. Drawings in `img/stories/` (interim, see its README)
- `supabase/migrations/20261219043442_lifestyle_stories.sql` story measurement (new event names, a `story` column and the admin report `lifestyle_summary(days)`), with `supabase/rollback/` and `supabase/tests/lifestyle_stories_test.sql`
- `tests/stories.test.mjs` tests for the stories, the calculator and the hand-over
- `tests/discovery.test.mjs` tests for the Life Profile rules (spec wording, headlines, budget, matching, EMI and the analytics whitelist)
- `plates.js` drawn SVG illustrations; `data.js` eight invented sample listings
- `*.svg` original Brickloop logo files, unchanged
- `fonts/` Newsreader and Geist (SIL Open Font License)

## Catalog and enquiry testing
- The catalog reads published projects from the configured Supabase project and shows only real (non-sample) ones (BL-016R). With none published, the homepage says "Our selection is being updated." and points to the requirements form. `showSamples: true` in `config.js` brings back the published samples, each labelled Sample, for testing only. `previewOnly: true` shows the bundled samples without asking the database.
- The GitHub Pages enquiry forms write to the configured Supabase project and can reach the Brickloop team. Use the private QA preview for layout and form-opening checks, or a staging Supabase project for submission tests.
- If the database does not answer within 8 seconds, the site tries once more, then says homes are temporarily unavailable, with a Retry button.

## Life Profile measurement
- Events: Life Profile viewed, Discovery started, Priority selection completed, Contextual question completed, Budget selected, Discovery skipped, Discovery completed, Results viewed, Property opened, Preferences refined, Enquiry initiated.
- Each event row holds only a random id for the browser tab, the event name, the step number, milliseconds since the start, a result's rank, the number of results and the site version. No answers, budgets, places, listing names or contact details. Browsers that send Global Privacy Control or Do Not Track send nothing, and `analytics: false` in `config.js` switches it off.
- Admins see the funnel in **Team console → Life Profile** (completion, median time, where people stop, results engagement, enquiries after completing). The 15-second target is a hypothesis to check against these numbers.
- The migration is applied to the Brickloop Supabase project (18 Dec 2026). If the table is ever missing, the site works as usual and the events fail silently.

## Tests
- `node --test tests/*.test.mjs`
- `node tests/homepage.cjs` (BL-016R homepage, navigation, retired routes and lead capture; needs `jsdom`)
- Database tests run against a scratch Postgres with `supabase/tests/discovery_stub.sql` first, then the migration, then `supabase/tests/discovery_events_test.sql`, which ends with ALL PASSED.

## Before launch
- Text in [square brackets], and text marked Draft copy or To verify, needs Brickloop's verified wording.
- The true cost rates were confirmed by Brickloop on 17 Dec 2026: stamp duty 5%, registration 2% (from 31 Aug 2025), cess and surcharge 0.6%, all on the higher of the price or the guidance value; GST 5% for homes under construction.
- The pages carry a noindex tag while the site is under review.

## Launch operations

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

One homepage section after the Life Profile (`#life-stories`). Five fictional scenarios, one at a time, moved by the tabs, the arrows, the keyboard (arrow keys, Home, End) or a swipe. Nothing rotates by itself. The genuine testimonials slot `#stories` stays separate and hidden.

- **Story 01** opens the time calculator in place: current and potential round-trip commute, days a week, and working weeks (48 by default, under a disclosure). Result = (current − potential) × days × weeks ÷ 60. A longer commute shows the extra hours; equal commutes show no change. The starting values are labelled as assumptions; no travel time is claimed. The numbers stay in the browser tab and are never sent.
- **Every story's button** hands its priority to the Life Profile (one matching engine, BL-004 advisor tags only). With no profile, results show straight away. With a different profile, the buyer chooses "Use this story" (priorities change; budget, firm limit and refinements stay) or "Keep my answers". Story 01 also offers "Find homes that could shorten my commute" (More time + Work commute). Results link back to the story.
- **No matches** show "Your home might be beyond our current selection." with "Find a home for me", the existing BL-004 sourcing form: sharing the preferences is a separate, unticked box, and nothing reaches the CRM until the buyer submits.
- **Measurement** extends `discovery_events`: lifestyle_viewed, story_viewed, story_navigated, story_cta_selected, calculator_opened, calculator_adjusted, calculator_completed (a change, then the result left for two seconds), story_matches_viewed, sourcing_initiated, plus the existing enquiry_initiated. New events carry only the story's fixed name. Admins see it under **Team console → Life Profile → Lifestyle stories**. The migration `20261219043442_lifestyle_stories.sql` is applied to the Brickloop Supabase project (19 Dec 2026). If the change is ever missing, the new events are refused and fail silently; the Life Profile's own events are unaffected.
- **Dependency on BL-004:** story matching for real listings uses the advisor tags from `20261219044412_life_profile.sql` (applied 19 Dec 2026). A real listing with no tags never matches a story; the published samples use the fictional tags in `data.js`.
- **Tests:** `node --test tests/*.test.mjs`; database: stub, `20261218182655_discovery_events.sql`, `20261219043442_lifestyle_stories.sql`, then `supabase/tests/lifestyle_stories_test.sql` (ends ALL PASSED).

## BL-017 · Admin sign-in and roles

Super Admin, Content Manager and Sales are the existing `admin`, `listings_editor` and `advisor` roles. Only a Super Admin changes roles, invites people (the role applies when they open a sign-in link sent to that address, within 14 days) and deactivates or reactivates accounts. A deactivated account cannot sign in, every session ends, and the database refuses it at once. Enquiry access through assignment needs the Sales role. Every change is in the audit log.

Details, permissions, remaining risks and the production checklist: `docs/BL-017-admin-auth.md`. Migration `supabase/migrations/20261219112844_admin_rbac.sql` (applied to the Brickloop Supabase project on 19 Dec 2026), rollback in `supabase/rollback/`.

**Tests:** `node tests/rbac-db.cjs` (isolated database, every role and escalation attempts) and `node tests/rbac-console.cjs`. Both need `@electric-sql/pglite` and `jsdom`.

## BL-016R · Simplified public site

The public site is cut down to four homepage sections (hero, The Brickloop Selection, requirements, testimonials), a three-item navigation and a shorter footer. No database schema or data changed.

- **Off the public site, kept in the repository:** `discovery.js` and `discovery.css` (homepage Life Profile), `stories.js`, `stories-core.js` and `stories.css` (Different lives and the commute calculator), the YES Test and Decision Note screens in `assess.js`, and the true cost page in `pages.js`. They are no longer loaded or routed; their tests still run.
- **Still loaded:** `discovery-core.js`, now with the admin scripts, because Team console → Listings → Edit → Life Profile uses it; `assess.js` for property-page assessments, How we assess and the console.
- **Photographs:** a real listing without an approved photograph shows a plain "Photography not yet available" panel, never a drawing.
- **Testimonials:** `clients.js` shows up to three published `client_stories` under "What Our Clients Say." and hides the section when there are none.
