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
