# BL-028 · Admin Console operational readiness

Branch `feature/bl-028-admin-readiness`, from main at 65bc0a4 (BL-026 merged). Audit on 21 Dec 2026 against the repo and the live
Brickloop Supabase project (read only). Only the gaps were built; nothing that already met the brief was reworked.
No real listing was published; every test used isolated records that were rolled back or stand-in fixtures.

## 1. Audit: what already met the brief (kept as it is)

| Area | Existing piece | Checked by |
|---|---|---|
| Two permission levels | `admin` (Super Admin) and `advisor`/`listings_editor` (Sales, Content Manager); `private.has_role` treats Sales and Content Manager alike; Approver merged into Super Admin (BL-017) | DB definitions, `tests/rbac-db.cjs` |
| People | Invite (`admin_add_person`, 14-day expiry), give and remove roles, deactivate with reason, reactivate, last Super Admin protected, nobody writes roles directly | `tests/rbac-db.cjs`, `tests/rbac-console.cjs` |
| Sign-in | Email and password, sign-in link, set or reset password by email (returns to `#/account/password`), sign out of every session, session kept on refresh, deactivated accounts refused, customers see "For the Brickloop team" and no console | `tests/auth.cjs` |
| Redirects | Every email returns to the page's own address; Site URL set to the GitHub Pages address and other addresses refused (checked live 19 Dec, BL-017 §4a) | Not re-checked today: this session cannot reach Supabase Auth |
| Listings | Create, draft, edit, configuration, price, availability, possession, K-RERA, location and map pin, amenities, specifications, Life Profile, sources, send for approval, publish, delist with reason, restore, featured with position, per-listing History, change requests | `tests/listings-db.cjs`, `tests/listings-console.cjs`, `tests/property-detail*.cjs` |
| Media | Photos, renders, floor plans, one brochure, cover, order, Content Manager uploads wait for Super Admin approval | `tests/media-*.cjs` |
| Testimonials | Create, edit, service, linked home, photo, consent note, preview, submit, publish by a Super Admin other than the last editor, unpublish, feature, reorder, archive, restore, consent withdrawal, audit | `tests/testimonials-*.cjs` |
| Assessments and Decision Notes | Team prepares, Super Admin approves or returns with a note (`return_assessment`), second person required | `assess-console.js`, DB |
| Enquiries | Every website form saves to Supabase; Super Admin sees all and assigns; team member sees only assigned ones; statuses, timeline, notes, CSV | `tests/requirement-*.cjs` |
| CRM | Queue with status, CRM lead id, Send now, Send again, Found in CRM; sending switch (still **held**, as you set it) | `tests/crm-sync*.cjs` |
| Audit log | Triggers on roles, invitations, deactivations, listings, change requests, media, testimonials, enquiries (status and assignment), EOIs, settings; CRM retries and reconciliation write their own rows | DB triggers read live |
| Backend enforcement | Row-level security and SECURITY DEFINER checks on every table and function; the console hides what the database refuses anyway | DB policies read live |

## 2. Gaps found and what changed

| BL-028 item | Found | Now |
|---|---|---|
| §2 Sales and Content Manager identical | Media, brochures, floor plans and testimonials were Content Manager and Super Admin only (`private.can_manage_media`, console `canMedia`), from the 20 Dec decision "Keep Sales Out" | **Identical**: Sales gets the same media and testimonial access. See §5, decision 2 |
| §8 Assign to authorised team members | The assign list offered only Sales and Super Admins, though the database also accepts Content Managers | Lists every active Sales, Content Manager and Super Admin |
| §4 Dashboard | Counts came from lists capped at 500 rows; drafts and "in review" were one tile; no featured, testimonials or media waiting; tiles opened unfiltered lists; people counts repeated the People tab | Exact database counts; Super Admin sees **Waiting for your approval** (listings, listing changes, photos and files, testimonials, assessments, second opinions), enquiries (new, not assigned, waiting on client, EOIs), listings (published, featured, drafts, waiting for approval, delisted), CRM delivery failures, held enquiries, unaccepted invitations. Team sees its returned work. Every tile opens the filtered list. A count that fails shows a dash and **Try again**, never a false zero |
| §5 Publish and unpublish | Only Delist could take a home off the site | **Unpublish** (Super Admin, reason required): back to draft, details kept, off the featured list. Delist stays for sold out or withdrawn |
| §5 Return for corrections | "Return to draft" kept no reason | **Return for corrections** asks what needs correcting (required unless the sender takes it back) |
| §5 Preview before publication | Drafts never appeared on the site, so nobody could see the page before approval | **Preview** opens the real property page for that listing in that tab only, with approved media, a "Preview" bar and every form switched off. It never joins Homes |
| §6 Who submitted, who approved, when, why | Only published by and delisted by were kept | Listings keep **sent by / when**, **approved or returned by / when** and the reason, shown under each listing. Rejected listing changes and returned testimonials carry a reason too |
| §7 Testimonial history | Only in the full audit log | **History** button for a Super Admin opens the audit log filtered to that testimonial |
| §8 Mobile-only and email-only enquiries | A signed-in client with no mobile showed only a name; email came only from what the form stored | Inbox shows the account email (to people allowed to see that client only), mobile, and **Guest** or **Signed in**; new filter by account; search and CSV include the email |
| §8 CRM status and reference | Only on the CRM queue tab | The enquiry panel shows its CRM status, lead id, last try and reason, with a link to the queue (Super Admin) |
| §9 Audit wording | CRM retries showed as "crm_retry outbox", the CRM switch as "set to undefined", assignment as a raw id in the timeline | Plain wording: "Enquiry sent to the CRM again (was Failed)", "CRM sending held", "Assigned to Content Manager", "unpublished (reason)", "returned for corrections (reason)" |

### Defects fixed
1. Sales lacked media and testimonial access that BL-028 gives them (frontend and database).
2. Content Managers could not be picked for enquiry assignment although the database allowed it.
3. Dashboard counts could be wrong beyond 500 enquiries or CRM entries, and tiles did not filter.
4. Email-only enquiries from signed-in clients showed no contact detail.
5. Audit log wording for CRM retries, the CRM switch, and enquiry assignment in the timeline.
6. Returns and rejections recorded no reason.

## 3. Database change (applied 21 Dec 2026 on your yes, as version 20261221112517)

`supabase/migrations/20261221112517_admin_readiness.sql`, undo in `supabase/rollback/20261221112517_admin_readiness.sql`.
No new table and no new role.
- `private.can_manage_media()` includes Sales.
- `projects` gains `submitted_by`, `submitted_at`, `review_note`, `reviewed_by`, `reviewed_at`, set only by the state rules (nobody writes them directly). New transition published → draft, Super Admin only, reason required; returning someone else's submission needs a reason; unpublishing takes the home off the featured list.
- `transition_listing` passes the reason; `review_project_change(change, approve, note)` needs a note to reject (`project_changes.review_note`).
- `client_stories.review_note`: a return by someone other than the last editor needs a reason; cleared on resubmit and publish; added to the testimonial audit columns (with `edited_by`). The four-eyes publish rule is **unchanged**.
- `advisor_inbox` gains `email` through `private.contact_email(uid)`, which returns an account email only to that client, a Super Admin or the assigned team member.

`supabase/tests/bl028_live_check.sql`: about 40 checks on the live definitions inside one block that always rolls back.

## 4. Tests

| Test | Result |
|---|---|
| `tests/admin-readiness-console.cjs` (new, jsdom): dashboard counts and links, filters from links, sent/approved/returned trail, return and unpublish reasons, change rejection reason, preview, mobile-only and email-only enquiries, guest/signed-in, CRM status, assignment to Content Manager, Sales = Content Manager tabs and dashboard, testimonial return reason, audit wording | 11 passed |
| All 24 existing suites (database suites on PGlite with live definitions, console suites on jsdom) | All pass. Three assertions changed because the rule changed: Sales now has media tools and the Testimonials tab; testimonials show a History button for a Super Admin |
| Live dry run of the migration plus `bl028_live_check.sql` (21 Dec 2026, about 11:10 UTC, on your approval) | **35 of 35 passed**, then rolled back: afterwards no new column, test account, test listing or testimonial remained |
| Real browser at phone, tablet and desktop widths (AC-19) | **Not run**: this session cannot download a test browser. The new parts reuse the existing tiles, tables (scroll sideways on small screens) and panels |

## 5. Decisions for you

1. **Single Super Admin approval deadlock.** Testimonials, assessments, second opinions and market figures need someone other than the last editor to approve. Listings and media do not (a Super Admin may publish their own). With one Super Admin and no team accounts, anything you write yourself cannot be published. Options:
   - Add a team account (Sales or Content Manager) who drafts; you approve. No code change. **Suggested.**
   - Add a second Super Admin account.
   - Let a sole active Super Admin approve their own work with a written reason kept in the audit log (changes the independent review rule, so only on your say).
2. **Sales and media/testimonials.** On 20 Dec you said "Keep Sales Out" for media. BL-028 says Sales and Content Manager must be identical, so this branch gives Sales the same access. Say if media should stay Content Manager only.
3. **BL-027** is not in the repo or the project notes, so only the console side (mobile-only and email-only display) was checked. Forms are unchanged, per your 21 Dec note to revamp forms later.

## 6. Release order (each step waits for your yes)
1. Apply the migration and rename the file to the version Supabase records.
2. Run `supabase/tests/bl028_live_check.sql` on the Brickloop project; every line should read "ok".
3. Merge the pull request soon after step 1. Between the two, the old console's "Return to draft" and change rejection send no reason and would be refused.
4. Before inviting staff: custom SMTP (Supabase's built-in sender reaches only your Supabase team's addresses, a few emails an hour), and Supabase's minimum password length set to 12 to match the site.
5. At the domain switch: Site URL `https://www.brickloop.co.in/` and both domains on the redirect list (BL-017 §4a).

Undo: run the rollback file and revert the merge.
