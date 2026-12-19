# BL-017 · Secure admin sign-in and roles

Branch `feature/bl-017-admin-rbac`. Audit done on 19 Dec 2026 against the live Brickloop Supabase project (read only).

## 1. What already existed and is reused

| Area | Existing piece (kept) |
|---|---|
| Sign-in | Supabase email link, no passwords (`account.js` `gate()`), `emailRedirectTo` = the page's own address, session taken out of the address at once. Unchanged. |
| Roles | `app_role` enum and `user_roles` table. `private.has_role()` (admin counts as every role) and `private.is_staff()`. |
| Role changes | `grant_role`, `revoke_role`, `admin_add_person`, `admin_cancel_pending`, `admin_users`: SECURITY DEFINER, Super Admin only. Nobody can write `user_roles` or `pending_roles` directly. |
| Invitations | `pending_roles` + the `on_auth_user_confirmed` trigger: a role waits until that email address is confirmed by its owner. |
| Audit | `audit_log` + `audit_row()` triggers on roles, invitations, listings, enquiries and settings; readable by Super Admins only. |
| Console | Tabs filtered by role, `#/console/...` routes fall back to Today for a tab the role does not have; every table is protected again by row-level security. |
| Listings | PR #14 listing review and approver rules, untouched. |

## 2. The three roles

No new role types or tables for roles: the console names the existing roles. Role merge (Suraj, 19 Dec 2026, migration `20261219172319_role_merge.sql`): "Let Approver be merged to Super Admin, all approvals will go through Super Admin" and "Sales and Content Management will be done by the same team, so let them have the same accesses for now".

| Console name | Database role | Can do |
|---|---|---|
| Super Admin | `admin` | Everything, including every approval: publishing and delisting listings, approving listing changes, assessments, market figures and client experiences, sharing second opinions. Also people, roles, invitations, deactivation, enquiry assignment, CRM queue, Life Profile and the audit log |
| Sales | `advisor` | Same as Content Manager for now: draft listings, photos, brochures, assessments, market figures and client experiences, sent for review; the enquiries and EOIs a Super Admin assigns to them, with those clients' details |
| Content Manager | `listings_editor` | Same as Sales for now |
| Partner (kept) | `partner` | Sends partner requests |

The Approver role can no longer be given and grants nothing (nobody held it). Each team member sees only the enquiries assigned to them; a Super Admin sees all. Only a Super Admin can give or remove a role (checked in the database, not only in the console).

**Approving your own work:** assessments, market figures and client experiences must be approved by someone other than the person who submitted or last edited them. With one Super Admin, the Sales and Content team submits and the Super Admin approves. Anything the Super Admin prepares personally needs a second Super Admin account to approve it.

To give Sales and Content Manager separate access again later, run `supabase/rollback/20261219172319_role_merge.sql`.

## 3. What BL-017 changes

**Database** (`supabase/migrations/20261219112844_admin_rbac.sql`, rollback in `supabase/rollback/`):
- New table `user_deactivations` (who, why, by whom, when). Super Admins can read it; nobody can write it except the two functions below. Audited.
- New `admin_deactivate_user(target, reason)`: Super Admin only, never yourself, never the last active Super Admin, reason required. Blocks sign-in (`auth.users.banned_until`, the column Supabase's own ban uses), revokes refresh tokens and deletes every session.
- New `admin_reactivate_user(target)`: lifts only that block. Roles were never removed, so they come back as they were.
- `private.has_role` and `private.is_staff` return false for a deactivated account, so every existing rule refuses it at once, even with an access token issued before (tokens last up to an hour).
- **Gap closed:** reading or working an enquiry through `assigned_advisor` did not check the Sales role. A person whose Sales role was removed kept their assigned enquiries, events and client details. Now `briefs_read`, `eois_read`, `events_read`, `can_see_user`, `set_brief_status`, `set_eoi_status` and `log_enquiry_event` need the Sales role (new helper `private.advises`). `assign_enquiry` refuses deactivated people.
- Invitations expire after 14 days; inviting again starts a fresh 14 days. `grant_role` and `admin_add_person` refuse deactivated accounts.
- `revoke_role` counts only active Super Admins.
- `admin_users()` also returns `deactivated_at` and `deactivation_reason`.
- New `my_access()`: the signed-in person's roles and whether the account is active.

**Console** (`account.js`):
- Role names as above. People and roles: Deactivate (asks for a reason) and Reactivate, a Deactivated label and filter, invitation expiry dates, and "Email a sign-in link" for an invitation still in date (the standard Supabase sign-in email to that address).
- Roles are read again on every console visit, so a removed role or a deactivation applies without signing out. A deactivated account sees a plain notice and no console.
- Sign out ends every session; if the server cannot be reached it still forgets the session in this browser. The cached people list is cleared when the signed-in person changes.
- A deactivated person who asks for a link sees "This account has been deactivated."
- Enquiry assignment never offers a deactivated person.
- Works before the migration is applied (falls back to reading `user_roles`; Deactivate buttons appear only once the database has the change).

**Tests**: `tests/rbac-db.cjs` (15 database checks, every role and escalation attempts, in an isolated PGlite database built from `supabase/tests/rbac_baseline.sql`, a copy of the live role objects) and `tests/rbac-console.cjs` (7 console checks). `tests/inventory.cjs` mock updated for `my_access`.

## 4. Passwords (BL-017 part 2, 19 Dec 2026)

Suraj asked on 19 Dec for email and password sign-in, password reset and logout. This reuses PR #15's sign-in screen (its commit is merged into this branch) on top of the BL-017 roles.

- **Sign in** with email and password (`signInWithPassword`), or ask for a sign-in link as before. Nothing on the sign-in screen signs anyone up; a link asked for from the console never creates an account.
- **Set or reset password by email** sends Supabase's reset email; its link returns to `#/account/password`, where a new password (at least 12 characters, typed twice) is saved. A signed-in person can do the same from Your account → Set or change password. Existing link-only accounts set a password this way the first time.
- **Sign out** ends the session on this device and clears the page; if the server cannot be reached, the session stored in the browser is removed anyway. A Super Admin's Deactivate still ends every session.
- **Existing sessions** keep working: the Supabase client settings and storage are unchanged.
- A deactivated person who tries their password sees "This account has been deactivated".

## 4a. Where sign-in links go (checked live on 19 Dec 2026)

- **Code:** every email (sign-in link, password reset) asks to return to the page's own address without `index.html` or `#`: on GitHub Pages `https://suraj-csridhar.github.io/brickloop-web/`.
- **Supabase:** if that address is neither the Site URL nor on the allowed redirect list, Supabase sends people to the Site URL instead. That is what happened before: the sign-in email sent to suraj@brickloop.co.in at 07:04 UTC on 19 Dec carried `redirect_to=http://localhost:3000`, Supabase's default Site URL. The Auth settings were saved again at 07:08 UTC.
- **Now:** a test request to Supabase's link checker (no email sent, no account touched) asking to return to the GitHub Pages address is sent there; one asking for `example.com` or `www.brickloop.co.in` is also sent to the GitHub Pages address. So the Site URL is the GitHub Pages address and other addresses are refused, as they should be.
- **Email templates:** the sign-in and confirmation emails are Supabase's standard ones, whose link carries the return address above.
- **Supabase settings read on 19 Dec:** email sign-in on, other providers off, Confirm email on (`mailer_autoconfirm` false), sign-ups open (members create accounts with a link, as before).
- **At the domain switch** the Site URL must change to `https://www.brickloop.co.in/` and both `https://www.brickloop.co.in/` and `https://brickloop.co.in/` must be added to the redirect list, or links will go back to GitHub Pages.

## 5. Remaining risks

- **Supabase Auth settings could not be read from here** (no tool reaches them). Section 6 lists what to check. The 16 Dec note said the Site URL pointed to `localhost:3000`; if that is still so, links fall back to it whenever a page's address is not on the redirect list.
- **Email delivery**: Supabase's built-in email sender is limited to a few emails an hour and, on current projects, delivers only to addresses in the Supabase organisation's team. New staff may never get their link until a custom SMTP sender is set.
- **"Confirm email" must stay on** (it is on, read from Supabase on 19 Dec). Invitations rely on the person proving they own the address.
- Supabase's own minimum password length is not readable from here (its default is 6). The site asks for 12; setting Supabase's minimum to 12 as well stops shorter passwords set outside the site. Leaked-password checking needs a paid Supabase plan.
- A deactivated person's open tab keeps the page it already drew until its next action; every database call is refused.
- Sign-in links use the implicit flow (session in the address after `#`), chosen on 15 Dec so a link works on another device. A crafted link could sign a visitor into someone else's account; low risk for this site.
- Supabase's security advisor flags the SECURITY DEFINER functions callable by signed-in users. They are deliberate: each checks the role inside.
- Free plan: no session time limit or inactivity timeout settings.

## 6. Production deployment and verification

Steps 1, 4 and 5 are done (Site URL set, migration 20261219112844 applied, PR #17 merged). The other steps change production and need Suraj's go-ahead.

1. **Supabase Auth → URL Configuration**: Site URL `https://suraj-csridhar.github.io/brickloop-web/` (done, checked live on 19 Dec). At the domain switch: Site URL `https://www.brickloop.co.in/`, redirect URLs `https://www.brickloop.co.in/` and `https://brickloop.co.in/`.
2. **Supabase Auth → Providers → Email**: Email provider on, Confirm email on. Leave sign-ups on (members sign in with the same link).
3. **Custom SMTP** before inviting staff.
4. **Apply the migration** (renamed to the version Supabase gives it, as with earlier migrations), then check:
   - Sign in as the Super Admin and open Team console → People and roles: the Super Admin badge, the role names and a Deactivate link on other people's rows.
   - `select count(*) from public.user_deactivations` returns 0.
   - Supabase → Advisors → Security shows no new warnings beyond the existing SECURITY DEFINER ones.
5. **Merge the pull request** so GitHub Pages serves the new console.
6. **Live checks with a test address you control** (for example a second inbox):
   - Invite it as Sales → "Email a sign-in link" → open the link: the Sales role appears, Enquiries tab only.
   - Assign it one test enquiry, check it sees only that one. Remove Sales: the enquiry disappears.
   - Deactivate it: its tab is refused on the next action, asking for a new link says the account is deactivated, the audit log shows the deactivation with the reason. Reactivate: it can sign in again.
   - Set a password with "Set or reset password by email", sign out, sign in with the password, refresh: still signed in, same console tab.
   - Sign out on one device: that device is signed out, others stay signed in.
   - Content Manager: Listings and Client experiences only; typing `#/console/people` shows Today.
7. **Rollback** if needed: run `supabase/rollback/20261219112844_admin_rbac.sql` and revert the merge. Deactivated accounts stay blocked from signing in after a rollback.
