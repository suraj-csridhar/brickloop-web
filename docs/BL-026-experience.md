# BL-026 · Navigation, mobile, accessibility and performance

Branch `feature/bl-026-experience-optimization`, from main `d47a33d`. Audit first, then only the gaps were fixed: no redesign, no feature removed, no change to CRM logic, form behaviour or the database.

## How it was tested

- **Where:** a local copy of the site served like GitHub Pages (gzip, 10-minute cache), with Supabase replaced by fixtures made from the 7 listings published on 21 Dec 2026 (all samples). This session cannot reach github.io or supabase.co, so the live site was not measured.
- **Lighthouse 13.9.1** in Chrome for Testing 161 (headless shell). Phone runs use Lighthouse's default simulated slow 4G and mid-range phone; desktop runs use its desktop preset. These are **lab numbers, not real-user Core Web Vitals**. Real-user data (CrUX, or the Search Console Core Web Vitals report) exists only once the site has traffic on its own domain.
- **Width and accessibility sweep:** 21 public pages and 11 Admin Console screens (signed in as a test Super Admin) at 320, 375, 390, 768, 1024 and 1440 px: sideways scroll, axe-core 4.14 (WCAG 2.0, 2.1 and 2.2 A and AA), tap targets (WCAG 2.2 2.5.8 with its spacing rule), one h1 and no skipped heading levels, script errors.
- **Manual-style checks scripted in the browser:** deep links and refresh, back and forward, phone menu by keyboard, focus visible over the first 40 tab stops, skip link, reduced motion, phone contact bar against the footer, EOI explainer and enquiry sheet as dialogs.
- Scripts, fixtures, logs, screenshots and the Lighthouse HTML reports are in the project folder `brickloop-website/reports/bl-026/`.

## Lighthouse, before and after (lab)

Phone (simulated slow 4G). SEO is 63/69 on both because the preview carries `noindex` on purpose (see Launch).

| Page | Performance before → after | LCP before → after | CLS after | Accessibility before → after |
|---|---|---|---|---|
| Homepage | 89 → 92 | 3.69 s → 3.31 s | 0.001 | 100 → 100 |
| Homes | 90 → 86 | 3.61 s* → 4.13 s | 0.000 | 100 → 100 |
| Property page | 87 → 91 | 3.99 s → 3.33 s | 0.000 | 100 → 100 |
| How we assess | 87 → 86 | 3.62 s* → 3.98 s | 0.000 | 100 → 100 |
| YES Test | 89 → 89 | 3.69 s* → 3.76 s | 0.000 | 100 → 100 |
| True cost | 90 → 87 | 3.54 s* → 3.99 s | 0.004 | 96 → 100 |
| Compare | 89 → 88 | 3.69 s* → 3.83 s | 0.006 | 100 → 100 |
| Decision Note | 79 → 92 | 5.57 s → 3.23 s | 0.000 | 100 → 100 |
| Contact | 89 → 87 | 3.61 s* → 3.98 s | 0.000 | 100 → 100 |
| About | 88 → 93 | 3.91 s → 3.16 s | 0.000 | 100 → 100 |

\* Before, a shared link to a page first painted the **homepage** and then swapped to the page. Lighthouse timed the homepage picture, so these "before" LCP figures are when the wrong page appeared, not when the page asked for did (desktop Compare showed this as CLS 0.305). After, the page asked for is what paints, so its real arrival time is now what is measured.

Desktop: performance 98–100 on all ten pages after (Compare was 83 before, from the swap), accessibility 100 everywhere (96–97 on six pages before), TBT 0 ms.

SEO with the preview `noindex` line removed (how it will be at launch): **100 on all ten pages**.

### Against the targets

| Target | Result (lab) |
|---|---|
| LCP ≤ 2.5 s | Desktop 0.65–0.92 s: met. Phone (simulated slow 4G) 3.2–4.1 s: not met, see below. |
| INP ≤ 200 ms | Lighthouse page loads cannot measure INP. Its lab stand-in, Total Blocking Time, is 7–147 ms on phone and 0 ms on desktop. Real INP needs real-user data after launch. |
| CLS ≤ 0.1 | Met everywhere (0.000–0.012). |
| Lighthouse mobile performance ≥ 90 | Met on Homepage 92, Property 91, Decision Note 92, About 93. 86–89 on Homes, How we assess, YES Test, True cost, Compare, Contact. |
| Lighthouse accessibility ≥ 95 | 100 on every page tested, phone and desktop. |
| Lighthouse SEO ≥ 95 | 100 once the preview `noindex` is removed at launch; 69 while it stays, by design. |

**Why the phone LCP and some phone scores fall short.** Every page is drawn by the site's scripts after they arrive (the site is a single page on static hosting, with pages after a `#`). On a simulated slow phone the page waits for about 65 KB of compressed script, the twelve stylesheets, and the heading font Newsreader (two files, about 185 KB even after trimming). Measured on the True cost page, the heading font alone accounts for about 1 s of LCP. Closing the gap would mean one of: a build step that joins the twelve stylesheets into one (about 0.6 s in Lighthouse's estimate), pre-rendered HTML for each page (a different hosting set-up), or `font-display: optional` for the heading font (first-time visitors on slow connections would see Georgia instead of Newsreader). Each changes the brand or the workflow, so none was done; they are listed under Outstanding.

## Defects found and fixed

| # | Area | Found | Fix |
|---|---|---|---|
| 1 | Navigation | A shared or refreshed link to a page (`#/true-cost`) or home (`#home/p01`) first showed the homepage, then swapped to the page | `index.html` hides the homepage until the router shows the page asked for (12 s safety timeout); `app.js` keeps it hidden while the page scripts arrive |
| 2 | Speed | Those links also downloaded the 121 KB homepage picture they never show | The picture is fetched (with a high-priority preload) only when the homepage shows |
| 3 | Speed | Body font Inter came from Google Fonts: an extra site and stylesheet before first paint (Lighthouse: about 0.9 s) | Inter served from `fonts/` (same Google files, OFL), preloaded |
| 4 | Speed | Heading font Newsreader shipped weights 200–800; the site declares 400–500 | Weight axis trimmed to 400–500 with fontTools; optical size kept, same look. About 280 KB less across the four files |
| 5 | Speed | The rupee sign pulled in whole latin-ext font files (Inter 85 KB, Newsreader 57 KB) on any page with a price | Rupee-only files of 1–2 KB cut from the same fonts |
| 6 | Speed | On shared page links, five scripts the page does not need (EOI explainer, header effects, Life Profile, client stories) downloaded before the page could draw | They load straight after the page draws; each draws itself on arrival. Homepage, account and console links load as before |
| 7 | Speed | Drawings are 512 px files shown at 92–270 px in many places | 256 px copies; browsers that support `sizes="auto"` pick them for lazy drawings; tool paths and the advisor drawing use them directly |
| 8 | Speed | The drawing at the top of a page or a sample home was lazy-loaded, which delays it when it is the largest thing on screen | Loaded straight away with high priority and accurate sizes |
| 9 | Accessibility | True cost: grey text from the old dark panel on paper (contrast 1.4–1.9:1); the base price bar and its swatch were white on white, so invisible | Text uses the site's muted ink (6.3:1); the base price segment has a black outline |
| 10 | Accessibility | Current page in the desktop menu, and its hover, in the accent red at 12 px: 4.2:1 (AA needs 4.5:1) | A slightly deeper shade of the same red, 5.2:1, for that small text only |
| 11 | Accessibility | Admin Console tables that scroll sideways on phones could not be scrolled from the keyboard (axe: scrollable-region-focusable) | The table wrapper is a focusable, labelled region with a focus ring |
| 12 | Accessibility | Form field focus was only a darker 1 px border | A 2 px ring (outline, since `ink.css` removes all shadows) |
| 13 | Accessibility | Compare page jumped from h1 to h3 | A screen-reader heading "Homes side by side" |
| 14 | Touch | Footer "Explore Bengaluru" sat 6 px under the last zone link (WCAG 2.2 target spacing) | 14 px gap |
| 15 | SEO | Description and share tags existed only after scripts ran; social apps do not run scripts, so shared links had no card | Static description, Open Graph and Twitter card tags, canonical URL and a 1200×630 share picture (`og-image.jpg`, cut from the city drawing) |
| 16 | SEO | No robots.txt, sitemap.xml or 404 page | Added. `404.html` sends typed or old addresses such as `/homes` or `/about` to the right page inside the site (works on github.io and on the custom domain) |
| 17 | SEO | Every page shared one description | Each page takes its description from its own opening line |
| 18 | SEO | No structured data for the business | `RealEstateAgent` with name, address, phone and email as on the footer. No ratings, reviews or claims |

## Results of the other checks

- **Widths:** 192 page-and-width checks after the fixes: no sideways scroll, no axe violations, no undersized tap targets, one h1 per page, no skipped headings, no script errors (before: contrast on True cost at every width and on the active menu link at 1024/1440, console tables at 320–390, the footer link at 375–1440, Compare heading skip).
- **Navigation (26 checks, all pass):** deep link and refresh for pages, homes, console, sections, unknown pages and unlisted homes; back, back, forward; distinct page titles; phone menu opens with 51 px links, Escape closes it and returns focus, choosing a link closes it; focus visible on every tab stop (home and Homes at 1440, home and a property at 390); skip link first and moves focus to the page shown; reduced motion stops long animations and smooth scrolling; the phone contact bar never covers the footer; EOI explainer and enquiry sheet open as labelled modal dialogs with focus inside and close with Escape. Before: 4 failures (the homepage flash on two links, weak field focus at 390).
- **Screen readers:** checked through the accessibility tree and axe (labels, roles, dialog names, live status messages). No hands-on test with VoiceOver, TalkBack or NVDA was possible from here.
- **Cross-browser:** Chrome (Chrome for Testing 161) only. Edge shares Chrome's engine, so the Chrome results are a good guide for Edge. Safari and Firefox could not be run from this cloud computer; they need a check on a real iPhone, Mac and a Firefox install before launch. The code uses no features newer than the site already used, except `sizes="auto"`, which other browsers ignore (they fall back to the 512 px file, as before).

## Regression tests (all pass)

| Suite | Result |
|---|---|
| Unit tests (`node --test tests/*.test.mjs`: discovery, stories, catalogue, CRM sync) | 53 of 53 |
| Auth and RBAC (`auth.cjs`, `rbac-console.cjs`, `rbac-db.cjs`) | pass (19 database checks) |
| Admin Console, listings and delisting (`listings-console.cjs`, `listings-db.cjs`, `inventory*.cjs`) | pass (9 and 17) |
| Property media (`media-console.cjs`, `media-db.cjs`) | pass |
| Property detail (`property-detail.cjs`, `property-detail-db.cjs`) | pass (14 and 6); one expectation updated, see below |
| Testimonials, admin and public (`testimonials-*.cjs`, `public-testimonials*.cjs`, `client-stories-db.cjs`) | pass |
| Requirement capture (`requirement-console.cjs`, `requirement-capture-db.cjs`) | pass (12) |
| CRM integration (`crm-sync-db.cjs`, `crm-sync.test.mjs`) | pass (12 and 13) |
| YES Test, True cost, Decision Note, comparison (`buyer-journey.cjs`, browser `bl020`) | pass (86 browser checks) |
| Homepage and curated discovery (browser `bl023`), public testimonials (`bl022`), lead capture (`bl024`) | 107, 51 and 79 of each |
| How we assess and the 32 checks, deferred scripts, 404 page (new `reg.mjs`) | 12 of 12 |

One test expectation changed: `property-detail.cjs` expected no `og:image` on pages other than a home. Pages now fall back to the site's own share picture; a home without a photo still gets no picture (BL-020's "no stand-in pictures"), and no listing photo is left behind.

## Known limitations and outstanding items

- **Pages after a `#` are one address to search engines.** Google indexes `www.brickloop.co.in/` but not `#/homes` or `#home/p01` as separate pages, and social apps read only the tags in `index.html`, so a shared home shows the site card, not the home's photo. Separate, indexable property pages need pre-rendered HTML per page (a build step or different hosting). Shared links still open the right page for people.
- **Unpublished homes and admin pages** are not indexable: the site only ever fetches published listings, an unpublished `#home/…` shows "no longer listed", and the console sits behind sign-in after a `#`.
- **Caching:** GitHub Pages fixes a 10-minute cache on every file and does not allow longer cache headers. Files carry version tags, so a longer cache would be safe if the site moves to a host that allows it.
- **Supabase queries:** the homepage makes one listings request (8 s timeout, one retry) and one testimonials request; account scripts load when the browser is idle. Nothing redundant was found, so these were left alone.
- **Not done, needs a decision:** join the twelve stylesheets into one with a build step (about 0.6 s on phones in Lighthouse's estimate); pre-rendered pages for SEO; `font-display: optional` for the heading font.
- **Not tested here:** the live github.io site, Safari, Firefox, hands-on screen readers, real phones.

## Launch list (when the site replaces www.brickloop.co.in)

1. Remove the `noindex` line near the top of `index.html` (marked "Preview only").
2. Point the custom domain at GitHub Pages; `robots.txt`, `sitemap.xml`, canonical and share tags already use `https://www.brickloop.co.in/`.
3. Check a shared link in WhatsApp shows the Brickloop card.
4. Add the site to Google Search Console and submit the sitemap, then watch the Core Web Vitals report for real-user LCP, INP and CLS.
