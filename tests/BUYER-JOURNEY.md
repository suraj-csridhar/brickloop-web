# Buyer journey review

Run from the repository root with Node 24 or later. The optional integration tests install their dependencies outside the site.

```sh
node --test tests/*.mjs
deps=$(mktemp -d)
npm install --prefix "$deps" jsdom@31.3.0 @electric-sql/pglite@0.6.3
NODE_PATH="$deps/node_modules" node tests/buyer-journey.cjs
NODE_PATH="$deps/node_modules" node tests/client-stories-db.cjs
```

The DOM test uses bundled sample homes and intercepts lead submission. The database test creates an isolated PostgreSQL instance with simulated staff roles. Its SQL fixture must run only there.

## Before production

- Brickloop Supabase has applied 20261219051147_client_stories.sql and 20261219051255_client_story_policies.sql. Test the console in staging with the existing private.has_role function and authenticated staff. Use two different staff accounts. Check that a draft requires permission, its editor cannot publish it, an approver can publish it, and withdrawal removes it on refresh. Only the first three entries appear. Without published entries the homepage has six sections.
- Verify account sign-in, enquiry delivery with and without the optional checklist, and restricted Decision Note sharing against staging. Confirm disclosure text with Brickloop. Keep sample listings and illustrative scenarios separate from real client content.
- Do not reapply either migration. Only one staff account was configured at verification. A second authorised staff member is needed to publish. If reverting, revert the frontend first. The rollback SQL drops the table and its contents. Back up authorised records before using it.
