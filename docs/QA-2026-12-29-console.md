# Admin console QA, 29 Dec 2026

Branch `fix/listing-submit` in suraj-csridhar/brickloop-web. No database change is needed. Nothing is merged yet.

## Why a listing would not submit

- This morning's console redesign (PR #54, live from about 11:10 AM IST) moved **Send for approval** and **Approve and publish** off the listing row into the ⋯ More actions menu. The edit form only had **Save changes**, which keeps a listing as a draft.
- The database logs show the attempt: at 2:00 PM IST, from Sandeep's account on a Windows PC, Bulwark Highgrove (p08) was edited and saved (it stayed a draft), then previewed twice. No request to send it for approval or publish it ever reached the database, from that PC or from Suraj's Mac.
- The database side works: inside a transaction that was rolled back on the live database, a Super Admin created, edited, sent and published a listing; a Content Manager and Sales created, edited and sent, and publishing was refused for them; a member could not create; a Super Admin published what they sent; a proposed change was approved. Nothing was kept (checked afterwards: 0 QA rows, users or builders left).
- Bulwark Highgrove is still ticked "This is an invented sample" and has no source link. Published as is, it would show a Sample label. As a real listing it needs a source link before it can be sent.

## The fix

- Each listing row shows Edit and the next step as a button: Send for approval (draft), Approve and publish (Super Admin, under review), Take back to draft (others, under review), Restore as draft (delisted). The rest stays in ⋯.
- The form for a new listing or a draft has **Save and send for approval** beside Save as draft / Save changes. If sending fails (for example, no source), the draft is kept and the list says why.
- Sending a listing marked as a sample asks first, so a real home is not published with a Sample label by mistake.
- After a plain save, the message names the next step.

## Tests run

| Suite | Result |
| --- | --- |
| Listing submission in real Chrome, 3 roles, 1440 and 390 px (`tests/browser/console/listings-flow.mjs`) | 50 ok |
| Every console tab, 3 roles, 1440, 768 and 390 px (`tabs-sweep.mjs`) | 418 ok |
| Listing details: media, builders, history, Featured, Property page, Life Profile, unpublish, delist, return, propose a change (`deep.mjs`) | 34 ok |
| Existing repository suites (33 console, database and site test files) | all pass |
| Role journey on the live database, rolled back (`supabase/tests/listing_submit_roles_live_check.sql`) | as expected |

Tabs covered: Overview, Enquiries, Second opinions, Listings, Assessments, Corridors, Testimonials, People and roles, CRM queue, Life Profile visits, Audit log. For each: opens from the sidebar (phone: from the menu), no page errors, no error text, nothing wider than the screen, every visible button can be pressed, Content Manager and Sales see only their sections and cannot open the Super Admin ones by address, and Delete asks before doing anything (Cancel deletes nothing).

## Not checked

- The browser checks answer database calls with a stand-in, so they test the console, not uploads to Storage or the CRM.
- Not checked on a real phone, in Safari or Firefox, or with a real sign-in on the live site (the live site cannot be opened from here).
- Same as before: the tab checks used small sample data, not the live enquiries or people.

Screenshots and full check lists: `reports/console-qa-2026-12-29/`.
