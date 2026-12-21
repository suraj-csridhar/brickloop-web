# BL-029 Testimonials, trust and credibility

Audit first, then only the gaps. Builds on BL-021 (testimonial admin), BL-022 (public testimonials), BL-023 (homepage)
and BL-028 (admin readiness). No new table, bucket, role or admin screen. No testimonial, sample, credential or claim added.

## 1. Existing functionality retained
| BL-029 requirement | Where it already lives |
|---|---|
| Homepage section, published only, hidden when none, offline or on error, no placeholders | `clients.js` `refresh()`, `#stories` (BL-021/022) |
| Feature and reorder by a Super Admin; up to three on the homepage, featured first, then display order | `client_stories.featured`, `position`; guard trigger |
| Display name, optional photo, client's words, optional service and property, date shown as month and year, optional story (choice, advice, outcome) | `client_stories`; `item()` card |
| Property page section, only testimonials linked to that home, hidden when none | `prop()` and `#p-said` (BL-022) |
| Create, edit, photo upload and replace, property and service, consent with staff-only note and who/when, preview, submit, return with reason, publish by a different Super Admin, unpublish, archive, restore, consent withdrawal, History | Team console → Testimonials (BL-021, BL-028) |
| Backend permissions: row rules, column grants, guard trigger, four-eyes publish, audit log | migrations `20261220092707`, `20261221112517` |
| Consent records private | `testimonial_staff_details()`; visitors and members cannot read consent, editor or approver fields |
| Credibility basics on the site | Footer and About: K-RERA agent registration, registered address, phone, WhatsApp, email; "Who pays us?" on the homepage and About; Privacy notice; How we assess |

## 2. Defects and gaps found
1. No way to see more than the three homepage testimonials (§3 "a subtle way to explore additional testimonials").
2. Renewed consent was enforced only in the console: through the API, a consented draft's wording could change and consent was simply stamped again (§7, AC-10).
3. A consented draft (for example one unpublished earlier) had no **Client withdrew consent** action, so its photograph stayed in the public bucket (§7, AC-09).
4. If deleting the photograph failed after a withdrawal, the failure was ignored, and Supabase reports "nothing removed" as an empty list, not an error (§7).
5. The property section did not say that Brickloop advised and did not build or guarantee the home (§5).
6. The name field did not say the client may choose full name, first name or initials (§4).
7. The Privacy notice said nothing about testimonials, consent or withdrawal (§8).

## 3. Changes implemented
| Gap | Change |
|---|---|
| 1 | Homepage asks for the total with the same query; when more are published than shown, a quiet link **All client experiences (N)** opens new page `#/experiences`, which lists every published testimonial in the same order with the same card. Plain message when none or when the database does not answer. Added to `404.html` routes. |
| 2 | Migration `20261221135336_testimonial_trust.sql`: keeping consent through a change of wording, name or photograph now needs a new consent note; otherwise the database refuses. Service, date, property, order and removing a photo need nothing. The console says the same before saving. |
| 3 | Same migration: archiving a draft with consent cleared in the same change is a withdrawal (archive, unfeature, drop photo). The console offers **Client withdrew consent** on any consented testimonial. |
| 4 | Console checks that the photograph was really deleted; if not, it says so with **Try again**. |
| 5 | One muted line under the property heading: "About Brickloop's advice. Brickloop did not develop or build this home and does not guarantee it." |
| 6 | Label: "Client name, exactly as the client agreed: full name, first name or initials". |
| 7 | Privacy notice: a short "Client testimonials" paragraph (still under the existing draft marker). |

Asset versions bumped (`boot.js`, `journey.css`) so visitors get the new files.

## 4. Tests
- `tests/trust-db.cjs` (PGlite, live definitions through BL-028 plus this migration): AC-01 to AC-06, AC-08 to AC-12, audit rows, rollback and re-apply.
- `tests/trust-console.cjs` (jsdom): AC-01, AC-07, AC-09, AC-10, AC-12, AC-13, AC-14, the homepage link, `#/experiences`, the property line and the Privacy notice.
- `tests/testimonials-console.cjs` updated for two rule changes: the storage stand-in returns what Supabase returns, and a reworded draft gives a new consent note.
- `tests/browser/bl029.mjs` (Playwright, chrome-headless-shell 161, fixtures): at 360, 390, 430, 768, 1024 and 1440 px, the homepage link, `#/experiences` order, photo only where one exists, long names and words, no sideways scroll, the property line, none published and database down; no request for consent or staff fields.
- Results, 21 Dec 2026: `trust-db` 10 of 10, `trust-console` 5 of 5, all 27 node suites pass, `bl029.mjs` 67 of 67, `bl022.mjs` 51 of 51 and `bl023.mjs` 107 of 107 (regression), no script errors.
- Not tested: real phones, Safari, a real photo in Supabase Storage. Live database after applying: the new guard is in place, both testimonial triggers remain, no testimonial exists.

## 5. Credibility audit: claims for the business owner
Nothing below was changed. No credentials, partnerships, counts, ratings or awards exist on the site.
| Where | Claim | Status |
|---|---|---|
| Footer, About | K-RERA agent registration PRM/KA/RERA/1251/446/AG/250514/005771; registered address; +91 63628 80197; info@brickloop.co.in | Confirmed by Suraj |
| Footer, About | GSTIN 29KENPS1135D1Z6 | **Not in the confirmed details. Please confirm.** |
| About, page titles, search preview, structured data | Trade name "Brickloop Advisors" | **Confirmed trade name is "Brickloop". Please confirm which to show.** |
| About | "A second team member reviews findings before publication" | True of the software; today there is one Super Admin, so it holds once a second approver is active |
| About, homepage | Commission: "the developer may pay Brickloop" | Accurate but general. No per-home commission or affiliation list exists. Decide whether to disclose per home |
| About | Advisor credentials | None claimed. Decide whether to name advisors |
| Privacy notice | Whole notice | Still marked draft for approval |

## 6. Release order
1. Apply `20261221135336_testimonial_trust.sql`: done 21 Dec 2026 on Suraj's "Apply and merge"; file renamed to the version Supabase recorded. Undo: `supabase/rollback/20261221135336_testimonial_trust.sql`.
2. Merge. If merged first, the site still works; only the draft withdrawal button would be refused until the migration is applied.
