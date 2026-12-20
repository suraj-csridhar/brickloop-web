# BL-021 Testimonial administration

Team console → **Testimonials** (was "Client experiences"). Built on the `client_stories` table from PR #13 and the `listing-images` bucket from BL-018. No new table and no new bucket.

## What was already there, and what this adds
| BL-021 requirement | Before this change | This change |
|---|---|---|
| Create and edit | Done (drafts) | Nothing |
| Preview | The list showed each entry as the homepage card, after saving | **Preview** button in the form shows the card before saving |
| Publish | Done: a Super Admin other than the last editor publishes a submitted entry | Nothing |
| Unpublish | Missing: the only way down was "Withdraw permission", which also cleared consent | **Unpublish**: back to draft, wording and consent kept |
| Archive | Missing | **Archive** from any state, **Restore to draft** |
| Client name and testimonial text | Done (attribution and exact words) | Labels say what they are |
| Photograph (optional) | Missing | Square photo, at most 480 px, in `listing-images` under `testimonials/` |
| Service category | Missing | Finding a home, New launch and EOI, Checking a quote, Land and joint development, Office leasing |
| Associated property (optional) | Missing | Any listing that is not delisted |
| Testimonial date | Missing | Required, not in the future |
| Consent before publication | A tick box, enforced by the database | Plus a staff-only note of how and when the client agreed, with who recorded it and when. Changing the wording asks for consent again |
| Draft, Published, Archived | Draft, review, published, withdrawn | Draft, Waiting for approval, Published, Archived (withdrawn became Archived) |
| Featured and display order | Order only; nothing could change once published | **Feature** and **Change order** (Super Admin), also while published. Homepage shows up to three: featured first, then by order |
| Super Admins and Content Managers only | Sales could manage them too (role merge) | Content Manager and Super Admin only, as for media in BL-018 |
| Audit log | Nothing was logged | Every change is in the Audit log as "Testimonial" |
| RLS | Done | Updated for the new fields; consent details are readable by staff only |
| No fictional testimonials | Done: nothing is shown unless approved | Nothing; no samples added |

## Who can do what
| | Super Admin | Content Manager | Sales | Visitor or member |
|---|---|---|---|---|
| Create, edit drafts, submit, unpublish, archive, restore | yes | yes | no | no |
| Publish | yes, if they were not the last editor | no | no | no |
| Feature, reorder a published testimonial | yes | no | no | no |
| Record or withdraw consent | yes | yes | no | no |
| See consent details | yes | yes | no | no |
| See published testimonials | yes | yes | yes | yes |

Withdrawing consent ("Client withdrew consent") archives the testimonial, takes it off the featured list and deletes its photograph.

## Database change (migration `20261220092707_testimonials.sql`, applied 20 Dec 2026)
- `client_stories` gains `photo_path`, `service`, `project_id` (links to `projects`), `given_on`, `featured`, `consent_note`, `consent_by`, `consent_at`.
- States: `draft`, `review`, `published`, `archived`. A Waiting for approval or Published entry needs a service, a date and a consent note.
- `private.guard_client_story()` rewritten for Unpublish, Archive, Restore, featuring, reordering and consent withdrawal.
- Policies use `private.can_manage_media()` (Content Manager or Super Admin, active account).
- `public.testimonial_staff_details()` gives staff the consent details.
- Trigger `client_stories_audit` writes to `audit_log` through `public.audit_row()`.

Undo: `supabase/rollback/20261220092707_testimonials.sql`.

## Release order
1. Apply the migration (done 20 Dec 2026 on Suraj's yes; file renamed to the version Supabase recorded).
2. Merge the pull request. If it is merged first, the homepage keeps working with its earlier query, and the console says the database change is needed.

## Tests
- `tests/testimonials-db.cjs` (PGlite, live definitions): create, consent, review, publish by a different Super Admin, visitor and member access, unpublish, featuring, reordering, archive, restore, consent withdrawal, Sales and deactivated accounts, storage upload rights, audit rows, rollback and re-apply. 11 checks.
- `tests/testimonials-console.cjs` (jsdom): tab visibility, form checks, preview, photo upload path, approval buttons, feature and order, unpublish, archive, restore, photo replacement, consent withdrawal, and the homepage card with its fallback. 11 checks.
- `tests/rbac-console.cjs` updated: Sales now has every Content Manager tab except Testimonials.
- Live database, 20 Dec 2026: migration applied; columns, triggers, policies and the staff-only function checked afterwards. Not tested: a real browser at phone widths, and a real photo upload to Supabase Storage.
