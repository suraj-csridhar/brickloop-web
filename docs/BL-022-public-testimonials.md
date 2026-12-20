# BL-022 Public testimonials

Builds on BL-021 (PR #29). No new table, no new column, no database change of its own: it reads the `client_stories`
fields BL-021 opens to visitors. BL-021 (PR #29) is merged and its migration is live as `20261220092707`.

## What was already there, and what this adds
| BL-022 requirement | Already done (BL-021 branch) | This change |
|---|---|---|
| Only published testimonials with consent | Visitors read with the public key; the row rule shows `state = 'published' and permission` only, and a published row must have consent and a second approver | Nothing |
| Changes in the Team console show on the site | The homepage asks the database on every visit, when the visitor returns to the tab and when they come back to the homepage | The property page does the same |
| Featured first, then display order | Homepage: `featured desc, position, id`, up to three | Property page uses the same order, up to three |
| Name, photo, words, service | Homepage card: words, name, service, property, month; photo when there is one | Same card; the property name is left out on its own page |
| Testimonials on the matching property page | Missing | New section "In their own words." at the end of the property page, for testimonials linked to that home |
| No section when nothing is published | Homepage section stays hidden | Property section stays hidden; also hidden offline and before the BL-021 database change |
| Minimal design in the site's style | Newsreader words, Geist names, square photo, rules between cards | Smaller words on the property page so they sit with its other sections |
| Desktop and phone | Photo 96 px, 64 px under 520 px | Checked at 360 to 1440 px |
| No private, draft or archived data | Visitors cannot read consent fields, editors or approvers, or any row that is not published; the site never asks for them | The property query asks for the same public fields only, and drops any row that is not published or not this home's |
| No fictional testimonials, stock photos or ratings | Nothing shown unless a client's entry is published; no ratings exist | Nothing added; no samples |

## Release order
1. Apply PR #29's migration (`20261220092707_testimonials.sql`, Suraj's yes needed), then merge PR #29.
2. Merge this pull request. If it reaches a database without BL-021, the property section stays hidden and the homepage keeps its earlier query.

## Tests
- `tests/public-testimonials.cjs` (jsdom, 9 checks): direct link before `clients.js` arrives, the property query, card details with and without a photo, escaping, empty state, a wrong answer with drafts or another home's entries, offline and older database, a late answer for the previous home, publishing, unpublishing, featuring and archiving on return, and the homepage following the same changes.
- `tests/public-testimonials-db.cjs` (PGlite, 5 checks, live definitions plus BL-021): the exact homepage and property filters as a visitor through publication, featuring, unpublication, archiving and consent withdrawal; consent and staff fields refused to visitors and members.
- `tests/browser/bl022.mjs` (Playwright with fixtures, 51 checks at 360, 390, 430, 768, 1024 and 1440 px): no sideways scroll, order, photo size and square corners, fonts, property section shown or hidden, and no request for consent or staff fields.
- Live database (20 Dec, read only, as a visitor): BL-021 is applied as `20261220092707`; visitors can read `project_id` and `photo_path` but not `consent_note` or `permission`; no testimonial is published yet, so both sections stay hidden.
- Not tested: real phones, and a real photo from Supabase Storage.

An archived testimonial's photograph stays in storage under a random name until consent is withdrawn (which deletes it). Visitors cannot list the bucket, so it cannot be found from the site.
