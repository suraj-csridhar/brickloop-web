# Brickloop website prototype (v3)

A static prototype of the Brickloop Advisors website. It is for review only and is not the live site at brickloop.co.in.

## Open it
Serve the folder over HTTP, for example with `python3 -m http.server 8000`. There is no build step and fonts are bundled in `fonts/`. Serving the files locally still uses the Supabase project configured in `config.js`.

## Pages
- Homepage: `index.html`
- Property pages: `#home/<project-id>`
- Homes with filters and compare: `#/homes`, `#/homes?type=villa`, `#/compare`
- Neighbourhoods, How we assess, The Yes Test, The true cost, Journal, About, Contact: `#/neighbourhoods`, `#/how-we-assess`, `#/yes-test`, `#/true-cost`, `#/journal`, `#/about`, `#/contact`

## Files
- `index.html` page structure; `site.css`, `pages.css` styles
- `app.js` homepage, search and property pages; `pages.js` all other pages
- `plates.js` drawn SVG illustrations; `data.js` eight invented sample listings
- `*.svg` original Brickloop logo files, unchanged
- `fonts/` Newsreader and Geist (SIL Open Font License)

## Catalog and enquiry testing
- The GitHub Pages catalog reads published non-sample projects from the configured Supabase project. Bundled sample listings are available through explicit preview mode.
- The GitHub Pages enquiry forms write to the configured Supabase project and can reach the Brickloop team. Use the private QA preview for layout and form-opening checks, or a staging Supabase project for submission tests.
- The private QA preview disables enquiry submission and sign-in. Its `?catalog=samples#/homes` route loads the eight bundled examples.

## Before launch
- Text in [square brackets], and text marked Draft copy or To verify, needs Brickloop's verified wording.
- The true cost rates (GST, stamp duty, registration) are starting values to verify.
- The pages carry a noindex tag while the site is under review.

## Launch operations

- To add inventory, sign in as a listings editor or admin and open **Team console → Listings → Add project manually**. Save a draft, add its photos and brochure, then have an approver review and publish it. Only published non-sample listings appear in the normal catalog.
- The CRM team owns incoming enquiries. Use the real CRM owner's identifier to configure founder fallback for unassigned requests at the destination. Until that rule is configured, a staff admin must assign them in the queue or CRM. Verify that WhatsApp is the default for ordinary enquiries and that CRM automation uses the captured call opt-in before placing a call.
- Online EOI intake requires a configured developer destination for each project, a confirmed receipt, and a WhatsApp reminder workflow tied to the EOI date. A reminder with no reply allows a follow-up call only when the buyer opted in. The EOI Coordinator can help with a developer-hosted payment or in-person handover. Keep online intake disabled until the developer handoff, reminder, consent, and withdrawal behavior are verified.
- Set up and verify the six-month enquiry and EOI retention policy in Supabase and the connected CRM, including delivery queues and other copies the team controls. Decide how to handle copies held by developers and records that must be retained by law. The privacy notice alone does not run deletions.
- Before switching the domain from Lovable, approve the privacy copy, confirm CRM delivery and handling of contact preferences, verify a publish and delist cycle, and check the production domain and HTTPS. Keep the existing site available for rollback until the new site's enquiries are verified.
