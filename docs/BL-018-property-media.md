# BL-018 Property media management

Team console → Listings → **Photos and media** on any listing that is not delisted.

## What it does
- Upload several images at once and choose what they are: **Actual photo**, **Developer render** or **Floor plan**. One PDF **brochure** per listing.
- Change an image's type or caption, move it earlier or later, make a photo or render the cover, remove it (the record and both stored files go).
- Images are resized in the browser before upload: 1600 px WebP for photos and renders, 2400 px for floor plans so room labels stay readable, plus a 640 px copy for cards and phones. Phone HEIC photos are accepted.
- Approval: a Content Manager's upload or edit waits for a Super Admin. A Super Admin's own uploads and edits are approved straight away. A rejection needs a reason, which the Content Manager sees beside the file. Listings shows a "Media waiting for approval" list and a count on each row; the media panel has **Approve all**.
- Public listing page: only approved files on published listings. The cover is the first approved photo or render. Renders carry a "Developer render" label on cards, in the gallery and in the full-screen viewer. Approved floor plans appear above the schematic layout drawing and open full screen. Until an approved photo or render exists, the page keeps its drawing.

## Who can do what
| | Super Admin | Content Manager | Sales | Visitor or client |
|---|---|---|---|---|
| See all media in the console | yes | yes | yes | no |
| Add, edit, order, remove | yes | yes | no | no |
| Approve or reject | yes | no | no | no |
| See media on the site | approved, published | approved, published | approved, published | approved, published |

The database enforces this (row-level security, the `listing_media_guard` trigger and storage policies), not only the screen.

## Database change (migration `20261219183806_property_media.sql`, applied 19 Dec 2026)
Reuses `listing_media`, the `listing-images` and `listing-brochures` buckets and the audit trigger. No new table or bucket.
- `media_kind` gains `render` and `floor_plan`.
- `listing_media` gains `review_state` (pending, approved, rejected), `reviewed_by`, `reviewed_at`, `review_note`.
- New `private.can_manage_media()`: Content Manager or Super Admin on an active account. Since the role merge, `has_role('listings_editor')` also says yes for Sales, so media uses this narrower check.
- Guard trigger: sets the approval state on insert, sends a Content Manager's change of file, type, caption or name back to approval, blocks anyone else approving, blocks moving media to another listing or turning a brochure into an image. Image limit is 60 per listing (photos, renders and floor plans together; was 40 photos).
- `reorder_listing_photos` now orders every image and uses the narrower check. New `review_listing_media(ids, approve, note)`, Super Admin only.
- Read policies add "approved" for visitors and signed-in clients. Write policies on the table and on both buckets use `can_manage_media()`.
- Every change, approval and rejection is in the audit log (existing trigger); the console's Audit log describes them.

Storage note: both listing buckets stay public, as before, so photos load fast from the CDN. A file waiting for approval has a random name and is never listed to visitors, but anyone who already had its exact address could open it. Making the buckets private would mean signed links on every page view; not done here.

## Release order
1. Apply the migration (Suraj's yes needed). Rename the file to the version Supabase records.
2. Merge the pull request. Before the migration, the new console screen would show every file as waiting and could not add renders or floor plans; the public site works either way.

Undo: `supabase/rollback/20261219183806_property_media.sql` (removes renders and floor plans from listings; files stay in storage).

## Tests
- `tests/media-db.cjs` (PGlite, live definitions copied to `supabase/tests/media_baseline.sql`): rights for each role, approval, re-approval after edits, order, limits, storage policies, audit rows, rollback.
- `tests/media-console.cjs` (jsdom): upload by type with resizing, order, cover, type and caption change, remove, Sales has no tools, Super Admin queue, approve all, reject with reason, public page shows approved files only with renders labelled and floor plans.
- Live database: the migration and a set of checks ran inside one transaction that was rolled back (19 Dec 2026, about 18:16 UTC). Nothing was left behind. Renders and floor plans could not be tried live this way, because Postgres does not allow a new type value to be used in the transaction that adds it.
- Not tested: a real upload to Supabase Storage, real phone HEIC files, and screen widths in a real browser.
