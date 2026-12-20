# BL-019 Curated property listing and delisting

Team console → Listings. Most of BL-019 was already in place from PR #14 (inventory lifecycle), BL-017 (roles) and BL-018 (media). This change adds only what was missing.

## What was already there, and what this adds
| BL-019 requirement | Before this change | This change |
|---|---|---|
| Create and edit listings: project, location, configuration, price, possession, developer | Done: listing editor (also K-RERA number, sources, checked-on date, stage, EOI) | Nothing |
| Media from BL-018 | Done: Photos and media on every listing that is not delisted | Nothing |
| States Draft, Under Review, Published, Delisted | Done in the database and the console; the console said "Being reviewed" (the wording clients see on an enquiry) | Listings now say **Under review** |
| Super Admin publishes and delists | Done: `projects_guard`, `transition_listing`; since the role merge only a Super Admin passes the approver check | Nothing |
| Content Manager creates, edits and sends for review | Done. Sales can do the same, because Sales and Content Manager share team access since 19 Dec | Nothing (see open question) |
| Only published listings on the public site | Done: row-level security lets visitors read published listings only; the site asks for published only; an old link to a delisted home shows "no longer listed" | Nothing |
| Featured listings and their order | Missing | **Featured** and **position**, set by a Super Admin |
| Listing history and audit log | The audit log already kept every change (full before and after); no listing can be deleted; only the global Audit log showed it | **History** button on each listing for a Super Admin, and clearer wording |
| Unauthorised access blocked by RLS | Done | The new fields are protected the same way |
| Delisted listings take no new enquiries; old ones kept | Done: the enquiry and EOI checks need a published listing that takes enquiries; delisting switches both off and keeps existing enquiries | Delisting also takes the listing off the featured list |

## Featured listings
- Super Admin only: Listings → Edit → **Featured on the site**: tick Featured and give a position from 1 to 999 (1 shows first).
- On Homes, featured listings come first, in position order, then the rest as before (oldest first). Featured homes carry a "Featured" label on their card. The "Featured" sort on Homes is this order.
- Delisting a listing takes it off the featured list, so restoring it later never puts it back at the top unasked. Unticking Featured clears the position.
- The Listings table shows "Featured · position N" under the state.

## History
Super Admin only (the audit log is readable by Super Admins only). Listings → **History** on any listing: every state change with the delist reason, each edit with the fields that changed, featuring, change requests, and media added, approved or removed, with who did it and when. Enquiries for the listing stay in Enquiries.

## Who can do what
| | Super Admin | Content Manager | Sales | Visitor or client |
|---|---|---|---|---|
| Create and edit drafts, send for review | yes | yes | yes (same team access) | no |
| Edit a published listing | yes | proposes a change | proposes a change | no |
| Publish, delist, restore as draft | yes | no | no | no |
| Feature and set position | yes | no | no | no |
| Media | yes, approves | yes, waits for approval | no | approved files on published listings |
| History | yes | no | no | no |
| See drafts and delisted listings | yes | yes | yes | no |

## Database change (migration `20261220034300_listing_featured.sql`, applied 20 Dec 2026)
Reuses `projects`; no new table.
- `projects` gains `featured` (true or false, default false) and `featured_order` (1 to 999, or empty).
- New trigger `projects_featured` with `private.check_featured()`: only a Super Admin can change either field; unfeaturing clears the position; delisting clears both.
- Every change is in the audit log through the existing `projects_audit` trigger.

Undo: `supabase/rollback/20261220034300_listing_featured.sql`. The public site falls back to its earlier order by itself.

## Release order
1. Apply the migration (Suraj's yes needed). Rename the file to the version Supabase records.
2. Merge the pull request. If the pull request is merged first, the site and console keep working: the site uses its earlier order and the console hides the featured fields until the columns exist.

## Tests
- `tests/listings-db.cjs` (PGlite, live definitions copied to `supabase/tests/listings_baseline.sql`): the whole create → edit → review → publish → feature → delist → restore → republish cycle for Super Admin, Content Manager, Sales, client, deactivated account and visitor; change requests; enquiries and EOIs refused after delisting with the earlier enquiry kept; audit rows for every step; undo and apply again. 17 checks.
- `tests/listings-console.cjs` (jsdom): Under review wording, featured fields for a Super Admin only, position check, Featured in the table, History panel, delisting clears featured, Featured label on Homes, the public query order and the fallback for an older database. 9 checks.
- Live database, 19 Dec 2026: the migration and checks ran inside one block that was rolled back. A signed-in account without the Super Admin role was refused; the Super Admin featured two published samples and the public order put them first in position order; delisting one cleared featured and enquiries; 3 audit rows were written. Afterwards no featured column or function remained.
- Not tested: a real browser at phone widths, and the real Supabase client's handling of the History filter (`or` on JSON fields).
