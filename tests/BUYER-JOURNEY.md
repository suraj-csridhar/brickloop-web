# Buyer journey review

Run from the repository root with Node 24 or later. The optional integration tests install their dependencies outside the site.

```sh
node --test tests/*.mjs
deps=$(mktemp -d)
npm install --prefix "$deps" jsdom@31.3.0 @electric-sql/pglite@0.6.3
NODE_PATH="$deps/node_modules" node tests/buyer-journey.cjs
NODE_PATH="$deps/node_modules" node tests/auth.cjs
NODE_PATH="$deps/node_modules" node tests/client-stories-db.cjs
```

The DOM test uses bundled sample homes and intercepts lead submission. The database test creates an isolated PostgreSQL instance with simulated staff roles. Its SQL fixture must run only there.

## Before production

- Brickloop Supabase has applied 20261219051147_client_stories.sql and 20261219051255_client_story_policies.sql. Test the console in staging with the existing private.has_role function and authenticated staff. Use two different staff accounts. Check that a draft requires permission, its editor cannot publish it, an approver can publish it, and withdrawal removes it on refresh. Only the first three entries appear. Without published entries the homepage has six sections.
- Verify account sign-in, enquiry delivery with and without the optional checklist, and restricted Decision Note sharing against staging. Confirm disclosure text with Brickloop. Keep sample listings and illustrative scenarios separate from real client content.
- Do not reapply either migration. Only one staff account was configured at verification. A second authorised staff member is needed to publish. If reverting, revert the frontend first. The rollback SQL drops the table and its contents. Back up authorised records before using it.

## Inventory release

Use the same temporary dependencies above.

```sh
NODE_PATH="$deps/node_modules" node tests/inventory.cjs
NODE_PATH="$deps/node_modules" node tests/inventory-roles.cjs
```

The console test uses simulated sessions. The isolated PostgreSQL test checks role separation. Use supabase/tests/inventory.sql in a test transaction with an existing admin to exercise the actual project policies, triggers and public visibility. Run the entire file including rollback. It requires no new logins.

Brickloop Supabase has applied 20261219065355_inventory_lifecycle.sql. Deploy account.js and the updated loader version in index.html together. Refresh existing console tabs. To revert, pair the prior web release with the corresponding SQL in supabase/rollback. No inventory records are dropped.

Under Team console → Listings, save a draft and check its sources, date, media, Life Profile, price and contact settings. Send for review. An approver or admin can return it to draft or approve and publish it. A delisting requires a reason and closes enquiries and EOIs. Restore to draft, explicitly review contact settings, then resubmit for approval. Check the buyer page in a fresh tab. The preview shows published samples whenever no real homes are published.

## Account and staff sign-in

The account email is the username. Staff can open #/console/listings directly and use Set or reset password by email for first-time setup. The console link option does not create an account. The public account page supports new members by email link.

The Supabase Site URL and allowed redirect must match the deployed base, including the trailing slash and without a hash. For GitHub Pages this is https://suraj-csridhar.github.io/brickloop-web/. Update both settings at domain cutover. Use a fresh email after changing the destination.

The auth test runs the vendored Supabase SDK against simulated HTTP responses. Test actual email delivery separately with an authorised user. Confirm the return destination, set a password privately, sign out, sign in, refresh and confirm the original console section and permissions.
