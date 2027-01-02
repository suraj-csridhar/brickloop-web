# Airbnb-Inspired Property Discovery Redesign (2 Jan 2027)

Suraj's spec "Brickloop — Airbnb-Inspired Property Discovery Redesign" (1 Jan 2027). A visual layout change to the homepage
collections only. The hero, filters, listing data, console, CRM, collection assignment, EOI flow and project pages are unchanged.

## What changed
- **Layout (spec 1, 2):** every collection is title, one short line, then its row of cards, on one left edge. The side-by-side
  layout for one or two homes (BL-06) is gone. Round previous/next buttons sit at the right of the title and show only when the row
  has more homes than fit; on touch screens the row is swiped instead.
- **Type (3):** titles Newsreader 500 at 24–28px; line 15px (14px on phones), muted; card name Inter 600 17px (two lines at most),
  location 14px muted, price 15px 600, configuration · possession 14px.
- **Card (4):** photo 1.1:1, 18px corners, cover; launch label (Newly launched / Accepting EOIs now) and heart on the image; name,
  short location · region, "From ₹…" (or "Expected ₹… at launch"), configuration · possession. No border, shadow or background.
  Image source tags stay.
- **Per row (5):** 6 from 1600px, 5 from 1280px, 4 from 1024px, 3 from 700px, 1.5 on phones (next card peeks in). Native sideways
  scroll with snapping.
- **Spacing (6):** 4% side padding (20px on phones), 16px between cards, 4px title to line, 20px line to cards (18px on phones),
  10px image to name, 44–48px between collections.
- **Descriptions (7):** his lines are the code fallback in `data.js`. The live site shows the write-ups stored in the database
  (see "Waiting on Suraj"). The accent line (First Look's "Newly Arrived. Carefully Considered.") is no longer shown on the homepage;
  it stays in the console.
- **Limited inventory (8):** cards keep one width whatever the count; no stretching, repeats or empty cards; arrows hidden when not
  needed; empty lifestyle collections hidden; First Look keeps its launch alert.
- **Heart:** uses the existing Save (saved homes in the buyer's account, `shortlist_items`). Signed out, it opens sign-in and saves
  the home afterwards. Filled red when saved.
- Cache tags bumped to `20270102rows`.

## Checks
`tests/browser/rows.mjs` in the Browser checks workflow: 1, 3, 6 and 15 homes at 320, 360, 390, 430, 600, 768, 1024, 1280, 1440,
1600 and 1920px: 1,793 checks pass (no page overflow, cards per row, one card width for every count, alignment, type sizes, spacing,
arrows, image shape, heart, launch label, First Look empty state, swipe with snapping). `tests/browser/defects.mjs` updated for the
new image shape and touch arrows: 243 pass. Fixture homes and stand-in photos only; nothing reached Supabase.
The jsdom tests (`tests/collections.cjs`, `tests/defects.cjs`) were updated but not run here (jsdom is not installed).

## Waiting on Suraj
- Database write-ups still differ from his spec for First Look, Closer to Life, Room to Grow, A World of Your Own and The Long View.
  He can change them in Team console → Listings → Collections, or approve the SQL in the pull request.
- Beyond the City has no description in his spec; it keeps "Somewhere to slow down. Something to make your own."
- Short card locations are not set on the three live homes, so cards use the first part of the locality (for example
  "Old Madras Road near Hoskote · East Bengaluru", cut with an ellipsis on narrow cards).
- First Look has no EOI and New Launch subsections today; the launch state shows as the label on each card.
