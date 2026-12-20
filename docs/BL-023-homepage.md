# BL-023 Homepage refinement

Audited the homepage on `main` (4b72e90) against each BL-023 requirement and changed only where the gain was substantial.
Nothing was rebuilt, no advisory tool was removed, no database change, and no sample, testimonial or claim was added.

## Audit
| BL-023 requirement | Already on the homepage | This change |
|---|---|---|
| Hero with clear positioning and purposeful CTAs | BL-001: "Bengaluru · Residential advisory", one headline, Explore our selection, and Get a second opinion for buyers with a shortlist | Nothing to the copy. The drawing now has a 760 px file for phones (121 KB instead of 332 KB) |
| Curated, published properties from the Admin Console | Missing. The Selection showed kinds of home only; homes featured in the Team console (BL-019) appeared only on Homes | **Featured homes**: up to three homes a Super Admin features, in their position order, as cards with the listing's cover photo, above the kinds of home. Hidden when nothing is featured, so the section is as before |
| Keep How we assess, 32 checks, YES Test, True Cost, Decision Note, comparison | All but comparison are linked from "Not Every Property Deserves Your YES." Compare existed only on Homes and property pages | **Compare side by side** added as a fourth path beside the YES Test, Decision Note and True Cost |
| Journey from discovery to decision | Hero → Selection → Life Profile → lifestyle stories → how we assess and the tools → testimonials → advisor | Order kept; Compare closes the gap between the tools and the decision |
| Testimonials from BL-022 | Section `#stories`, published entries with consent only, hidden until one is published | Nothing |
| Prominent requirement-based enquiry for buyers who cannot find a home | One shortlist form at the foot of the page ("If our selection falls short, we can look beyond it"), with nothing pointing to it from the Selection | **"Not finding the right home here? Tell us what you need"** under the Selection. It takes the buyer to that same form and puts the cursor in it; no second form |
| "Not every property deserves your YES." | Section heading and footer line | Nothing |
| Remove redundant content and repeated CTAs | "Get a second opinion" appeared twice, in the hero and again under the form | The second link under the form is removed; the hero keeps it, and the phone bar and nav are unchanged |
| Genuine photography and premium presentation | Selection used drawings only | Featured cards show the listing's approved cover photo. A home with no photo keeps the labelled sketch used on Homes |
| Desktop, phone, loading, accessibility | No sideways scroll; axe found nothing on the homepage | Smaller hero image for phones; preconnect to the font host; axe still finds nothing |

## When featured homes appear
A Super Admin ticks **Featured** in Team console → Listings → Edit and gives a position. The homepage shows the first three
in that order, labelled Featured (and Sample for samples). With featured homes shown, the rail's arrows move beside a
"Browse by kind of home" label so they sit with the rail they move. On 20 Dec 2026 no published home is featured, so the
live homepage looks as before until one is.

## Tests
- `tests/browser/bl023.mjs` (Playwright with fixtures, 107 checks at 360, 390, 430, 768, 1024 and 1440 px): no sideways scroll;
  three featured homes in position order, the fourth and unfeatured homes left out; Featured label, square corners, links;
  photos load and a home with none shows none; kinds of home, label and arrows; the requirement link reaches and focuses the
  form without changing the address; second opinion offered once; four advisory paths; all tool links, Life Profile, stories and form
  present; featured card opens its home; Compare and every main page open; the right hero file per screen; nothing featured,
  no homes, database down; a published testimonial still shows.
- Regression: `node --test tests/*.test.mjs` (40), every `tests/*.cjs` suite, `tests/browser/bl020.mjs` (86) and `tests/browser/bl022.mjs` (51) pass.
- axe-core (WCAG 2 A and AA, best practice) on the homepage at 390 and 1440 px, with and without featured homes: no violations.
- Not tested: real phones, the live database from a browser (blocked from the test machine; read-only SQL showed 7 published samples, none featured, no photos), and a real listing photo from Supabase Storage.
