# Brickloop website prototype (v3)

A static prototype of the Brickloop Advisors website. It is for review only and is not the live site at brickloop.co.in.

## Open it
Serve the folder over HTTP, for example with `python3 -m http.server 8000`. There is no build step and fonts are bundled in `fonts/`. Serving the files locally still uses the Supabase project configured in `config.js`.

## Pages
- Homepage: `index.html`
- Property pages: `#home/<project-id>`
- Team console: `#/console/assess`, `#/console/corridors`, `#/console/opinions`; a buyer's second opinion: `#/opinion/<id>`
- Homes with filters and compare: `#/homes`, `#/homes?type=villa`, `#/compare`
- Neighbourhoods, How we assess, The Yes Test, The true cost, Journal, About, Contact: `#/neighbourhoods`, `#/how-we-assess`, `#/yes-test`, `#/true-cost`, `#/journal`, `#/about`, `#/contact`

## Files
- `index.html` page structure; `site.css`, `pages.css` styles
- `app.js` homepage, search and property pages; `pages.js` all other pages
- `assess.js`, `assess.css` the 32-check Bangalore assessment (a colour per check, the Brickloop Score from checks 1 to 25 and a separate Growth outlook from checks 26 to 32) on property pages, Compare, How we assess and the Yes Test (approved assessments only); `assess-console.js` the team console screens for assessments, corridors (market figures and metro, roads and job hubs) and second opinions, and the buyer's `#/opinion/<id>` page. `hideScore` and `hideGrowth` in `config.js` hide either number and keep the colours
- `supabase/migrations/20261217134548_homebuyer_assessments.sql` the assessment tables, access rules and actions; `20261217160000_bangalore_assessment.sql` the 32 checks, colours, stored scores and corridor data (not yet applied to the live database). `supabase/rollback/` undoes each, `supabase/tests/assessment_test.sql` tests them and `supabase/seed/qa_assessments.sql` adds labelled QA cases kept off the public site
- `app-preview/assess/` a preview that shows the QA cases (an under-construction apartment scored 85 on Raintree Court, a B-khata plot capped at 29 on Gulmohar Plots) without the database
- `plates.js` drawn SVG illustrations; `data.js` eight invented sample listings
- `*.svg` original Brickloop logo files, unchanged
- `fonts/` Newsreader and Geist (SIL Open Font License)

## Catalog and enquiry testing
- The catalog reads published projects from the configured Supabase project. Once any real (non-sample) project is published, only real projects show. Until then the published samples show, each labelled Sample. Setting `previewOnly: true` in `config.js` shows the bundled samples without asking the database.
- The GitHub Pages enquiry forms write to the configured Supabase project and can reach the Brickloop team. Use the private QA preview for layout and form-opening checks, or a staging Supabase project for submission tests.
- If the database does not answer within 8 seconds, the site tries once more, then says homes are temporarily unavailable, with a Retry button.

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
