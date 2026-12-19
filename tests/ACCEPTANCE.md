# Life Profile (BL-003 revision): acceptance checks

Automated: `node --test tests/discovery.test.mjs` and the database test in `supabase/tests/`. The checks below are done in a browser.

## Steps
1. The homepage Life Profile opens straight on step 1, "What would you like more of?", with no intro screen, form, sign-up or contact request.
2. Step 1 accepts one or two of More time, More space, More privacy, More greenery, More convenience, More financial freedom. The first pick is marked first; "Put … first" swaps the order; a third pick is refused with a message.
3. Step 2 asks the one question for the first priority, with the options in the spec. Choosing an option moves on; no typing.
4. Step 3 "What's your comfortable budget?" lists the seven bands. "My upper limit is firm" appears only for bands with an upper limit. The button reads "Show me homes".
5. At most three decision screens before results. Skip is on every step; Back works on steps 2 and 3; Edit answers and Start again work on results.
6. Content changes in place in the same section, with no page reload and no modal. Transitions are short (about 240 ms) and are off when the browser asks for reduced motion.
7. Everything works with the keyboard alone; focus moves to the new heading after each change.

## Results
8. The headline follows the two priorities (for example "A little more time. A little more room.", "A quieter corner of Bengaluru.", "Room to grow, within your comfort zone.").
9. Each suggestion shows why it is there, using only what the listing states (type, bedrooms, price, stage). No commute time, EMI affordability or unstated feature is claimed.
10. "Want to see how long your commute could take?" asks for a place and a travel window and links each home to a route; "Want to see an indicative EMI?" asks for down payment, rate and term and labels the result indicative.
11. Refine my choices (kind of home, bedrooms, zone, stage) opens after the results and filters them in place.
12. Talk to an advisor opens the enquiry form with the answers shown to the buyer before they send.

## Measurement
13. The eleven events reach `discovery_events` with no answers, budgets, places, listing names or contact details. With Global Privacy Control or Do Not Track on, nothing is sent.
14. An admin sees the funnel in Team console → Life Profile; a non-admin does not see the tab and cannot read the table.

# Different lives. Different homes. (BL-005 + BL-006): acceptance checks

Automated: `node --test tests/stories.test.mjs` (AT-01, 02, 04, 06–16, 20–22) and `supabase/tests/lifestyle_stories_test.sql`. Checked in a headless browser on 19 Dec 2026 with stubbed listings: AT-03 (click, keys, swipe), AT-05, AT-10–13, AT-15–16, AT-18 at 360, 390, 430, 768, 1024, 1440 and 1920 px (no sideways scroll), AT-19 focus moves and reduced motion. Still to check by hand: a real screen reader (VoiceOver, TalkBack), 200% zoom, and real phones.
