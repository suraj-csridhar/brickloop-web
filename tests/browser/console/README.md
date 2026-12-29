# Team console checks in real Chrome (29 Dec 2026)

These drive the real console code in headless Chrome. Every Supabase request is answered by a stand-in store in
`harness.mjs`, so nothing reaches the live database, Storage or the CRM. Writes the console would send are recorded and checked.

Setup, once, outside the repository (so nothing is committed): `npm i puppeteer@24` in a scratch folder, then copy or link
these files there. Serve the site from the repository root, for example `npx http-server -p 8765 -s -c-1 .`

| Script | What it checks |
| --- | --- |
| `listings-flow.mjs <site> <shots>` | Listing submission: the next step (Send for approval, Approve and publish, Take back to draft, Restore as draft) sits on each row; Save and send for approval; the sample warning; a listing without a source stays a draft with the reason; Save as draft; missing fields; for Super Admin, Content Manager and Sales, at 1440 and 390 px. |
| `tabs-sweep.mjs <site> <shots>` | Every console tab for each role at 1440, 768 and 390 px: opens from the sidebar or the phone menu, no page errors, no error text, nothing wider than the screen, every visible button can be pressed, the right sections per role, hidden sections stay closed by address, and the Super Admin Delete asks before doing anything. |
| `deep.mjs <site> <shots>` | Photos and media, Builders, History, Featured position and notes, Property page fields and the map pin check, Life Profile, Unpublish and Delist reasons, Return for corrections, and Propose a change for a Content Manager. |

`<site>` is the address of `index.html`, for example `http://localhost:8765/index.html`. Each script exits non-zero and prints FAIL lines when a check fails.

The database side of the same listing journey, per role, is `supabase/tests/listing_submit_roles_live_check.sql`.
