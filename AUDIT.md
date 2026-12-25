# Bitebox audit, 24 December 2026

Branch `hardening/2026-12-24`, started from the head of pull request 20 (`1867f22`). Line numbers refer to that commit.

## What the product is

Bitebox is a recipe website for home cooks, with a Pakistani section and an AI kitchen helper. There are no accounts: everything a visitor keeps lives in their browser.

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Vercel AI SDK 7 with Google Gemini, Neon Postgres (rate limits only), Vitest, Playwright with axe. Hosted on Vercel.

**Run it:** `npm ci`, `npm run dev`. **Check it:** `npm run lint`, `npm run typecheck`, `npm test`, then `BITEBOX_SAMPLE_DATA=1 BITEBOX_AI_MOCK=1 npm run build` and `npx playwright test`.

### Flows

| #   | Flow                                                                 | State before this branch                                         |
| --- | -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1   | Search by dish, ingredient, cuisine; typo correction; filters; pages | Works, with gaps (A-07, A-08, A-09)                              |
| 2   | "Use what I have": pantry chips, ranked results                      | Works but slow, and misses some ingredients (A-03, A-04)         |
| 3   | Browse by cuisine, type of dish, daily picks                         | Works (A-10)                                                     |
| 4   | Recipe page: amounts, ticks, swaps, notes, save, share, print        | Broken steps on 56 recipes (A-01), wrong amounts (A-05)          |
| 5   | Cook mode with timers                                                | Works, but shows the broken steps of A-01 as whole pages         |
| 6   | Swap an ingredient with AI                                           | "Leave it out" reads as broken text (A-06); Back leaves the page |
| 7   | Ask the kitchen helper (streamed)                                    | An answer cut off half way looks finished (A-12)                 |
| 8   | Write a recipe with AI, keep it                                      | Works; an odd server answer crashes the page (A-13)              |
| 9   | Import a recipe from a link                                          | Works on real sites; some layouts become one long step (A-11)    |
| 10  | Shopping list, WhatsApp share                                        | Works                                                            |
| 11  | Saved, recently viewed, notes, "made it"                             | One damaged entry in storage breaks every page (A-02)            |
| 12  | Slow, offline, recipe library down                                   | Works for visited pages; `/cuisines` has no fallback (A-14)      |

No dead buttons, TODOs, mock data in production paths, or empty handlers were found. Nothing is stubbed: without a Gemini key the AI features say they are off in production and give labelled sample answers in development.

## Baseline (before any change)

| Check                             | Result                                                      |
| --------------------------------- | ----------------------------------------------------------- |
| Clean install (`npm ci`)          | Pass, 412 packages                                          |
| Lint, format, typecheck           | Pass, no warnings                                           |
| Unit tests                        | 171 of 171 pass                                             |
| Browser tests (desktop and phone) | 205 pass, 3 skipped by design (each is for one device only) |
| Production build                  | Pass                                                        |
| `npm audit`                       | 1 low (minimatch, development only)                         |

Speed on an emulated phone (390 px wide, 4x slower CPU, 1.6 Mbps with 150 ms delay; median of 3; real recipe library, local server):

| Page                              | Main content visible | Images  | Server time |
| --------------------------------- | -------------------- | ------- | ----------- |
| `/`                               | 1.3 s                | 1522 KB | 158 ms      |
| `/search?q=chicken`               | 5.8 s                | 1011 KB | 153 ms      |
| `/search?have=chicken,rice,onion` | 3.8 s                | 893 KB  | 369 ms      |
| `/recipe/pk-chicken-biryani`      | 3.2 s                | 289 KB  | 154 ms      |
| `/cuisine/pakistan`               | 4.8 s                | 607 KB  | 156 ms      |

The network delay of 150 ms is part of the server time. "Use what I have" with 20 ingredients took 1486 ms of CPU, 279 ms with 3.

## Speed after the fixes

The original and the new version, measured one after the other on the same busy computer, with the same phone settings as the baseline. The original's times differ a little from the baseline table because of the other work on the computer.

| Page                              | Main content, before | Main content, after | Photos, before | Photos, after |
| --------------------------------- | -------------------- | ------------------- | -------------- | ------------- |
| `/`                               | 1.5 s                | 1.1 s               | 1522 KB        | 664 KB        |
| `/search?q=chicken`               | 5.4 s                | 3.1 s               | 1012 KB        | 573 KB        |
| `/search?have=chicken,rice,onion` | 3.2 s                | 1.5 s               | 893 KB         | 520 KB        |
| `/recipe/pk-chicken-biryani`      | 2.6 s                | 2.5 s               | 289 KB         | 65 KB         |
| `/cuisine/pakistan`               | 4.4 s                | 4.7 s               | 606 KB         | 468 KB        |

- The Pakistani page downloads less, but its banner does not appear sooner: across three rounds it took 3.4 to 4.5 s before and 4.3 to 4.7 s after. The banner shares the slow connection with the scripts and the recipe photos.
- The recipe page gains little in time; the saving there is data.
- Scripts grew by 4 to 6 KB per page.
- Matching "Use what I have" takes 3.4 ms of CPU with 3 ingredients (was 279 ms) and 8.8 ms with 20 (was 1486 ms), after preparing the library once, which takes 212 ms.
- Lighthouse did not finish on this computer, so these come from a script that drives Chromium. They are not PageSpeed scores.

## Findings

Status: **fixed** (with a test that failed first, unless noted), **deferred** or **won't fix** (with the reason).

### Broken flows and features

| Id   | Severity | Where                                                     | What is wrong                                                                                                                                                                                                         | Intended fix                                                                                           | Status |
| ---- | -------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ |
| A-01 | High     | `src/lib/ingredients.ts:224`                              | 56 recipes show steps that are only "1", "2", an empty checkbox or an invisible character. Cook mode gives each one a whole page. Headings such as "Pro Tips:" or "Equipment" are also steps of their own.            | Drop lines with no words; join a short heading to the step after it                                    | fixed  |
| A-02 | High     | `src/lib/client/storage.ts:85-343`, `timers.ts`           | One damaged entry in the browser's storage (`[null]`) stops every page with "This page couldn't load", with no way out for the visitor. `null`, a number or text in storage makes Save and Add to my list do nothing. | Check the shape of everything read from storage and skip what doesn't fit                              | fixed  |
| A-03 | High     | `src/lib/search.ts:147`                                   | "Use what I have" compares every pantry item with every ingredient by cleaning both texts again each time: 1.5 s of server time for 20 items.                                                                         | Work out each ingredient's words once, when the index is built                                         | fixed  |
| A-04 | High     | `src/lib/local-recipes.ts:51`, `src/lib/mealdb-map.ts:46` | Only the first 20 ingredients are indexed. Biryani has 24 and beef nihari 21, so searching or matching on coriander, lemon, potatoes or saffron misses them.                                                          | Index them all                                                                                         | fixed  |
| A-05 | Medium   | `src/lib/ingredients.ts:121`                              | Double keeps the old second amount: "3 cups (600 g)" becomes "6 cups (600 g)". "1,000 g" becomes "2 g". "About 1/2 cup" and "1 and 1/8 cup" don't scale properly; "650g/1lb 8 oz" becomes "1300g/2lb 8 oz".           | Scale an equivalent in brackets, read thousands separators, "about", "and" and compound second weights | fixed  |
| A-06 | Medium   | `src/components/recipe-view.tsx:43`                       | Choosing "Leave it out" shows "— Leave it out instead of 1 kg chicken".                                                                                                                                               | Say "Leave out"; don't put a dash in front                                                             | fixed  |
| A-07 | Medium   | `src/lib/text.ts:17`                                      | "cookies" finds 9 recipes and "cookie" 1; "brownies", "leaves", "loaves" and "quiches" are cut wrongly too.                                                                                                           | Handle these plurals                                                                                   | fixed  |
| A-08 | Medium   | `src/lib/search.ts:18`, `src/lib/text.ts:155`             | Searching only "quick" or "easy" says nothing was found.                                                                                                                                                              | "quick" and "easy" show quick recipes when they are the whole search                                   | fixed  |
| A-09 | Medium   | `src/lib/text.ts:2`                                       | A search in Urdu script (بریانی, چکن) finds nothing, on a site with a Pakistani section.                                                                                                                              | Map common dish and ingredient names in Urdu script to the words search knows                          | fixed  |
| A-10 | Medium   | `src/lib/mealdb.ts:189`                                   | Every Pakistani recipe gets the same daily score, so they crowd in together and Today's picks can drop to 6 of 8.                                                                                                     | Score by the whole id, and choose from the world recipes only                                          | fixed  |
| A-11 | Medium   | `src/lib/import/jsonld.ts:96`                             | Imported recipes whose method is one block of HTML (`<li>`, `<p>`) or one paragraph become a single step.                                                                                                             | Treat block tags as line breaks and split like other recipes                                           | fixed  |
| A-12 | Medium   | `src/app/api/ai/ask/route.ts:96`                          | When Gemini fails half way, the half answer ends as if it were complete.                                                                                                                                              | End the stream with an error, which the page already explains to the visitor                           | fixed  |
| A-13 | Low      | `src/lib/client/ai.ts`                                    | A success answer with the wrong shape crashes the swap dialog and the AI recipe page.                                                                                                                                 | Check the shape and show the normal "try again" message                                                | fixed  |
| A-14 | Medium   | `src/app/cuisines/page.tsx`, `src/app/sitemap.ts:27`      | The build fails if TheMealDB is down, because `/cuisines` is made at build time with no fallback. A sitemap made while it is down has 4 addresses and is kept for a day.                                              | Fall back to Bitebox's own recipes; list those in the sitemap                                          | fixed  |
| A-15 | Medium   | `src/lib/mealdb.ts:91`                                    | Once an hour all visitors wait while the recipe library reloads, and visitors who arrive together each start their own reload.                                                                                        | Serve the current library while one reload runs                                                        | fixed  |
| A-16 | Low      | `src/lib/ingredients.ts:277`                              | "mince" in "Use what I have" matches nothing, because it is treated as a describing word.                                                                                                                             | Match mince with minced and ground meat                                                                | fixed  |

### Security and data

| Id   | Severity | Where                              | What is wrong                                                                                                                                                                                               | Intended fix                                                  | Status                                                                                |
| ---- | -------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| B-01 | Medium   | `src/lib/import/safe-fetch.ts:143` | A timeout or lost connection while the page body downloads isn't recognised, so the visitor sees a vague message and the server logs an "unexpected error". Pages that aren't UTF-8 show broken characters. | Handle errors while reading; use the page's own character set | fixed                                                                                 |
| B-02 | Low      | `src/lib/import/ip.ts:52`          | A few non-public IPv6 ranges are not refused: local-use NAT64, Teredo, site-local and discard-only. None is reachable from Vercel today.                                                                    | Refuse them                                                   | fixed                                                                                 |
| B-03 | Low      | `src/lib/ratelimit.ts:75`          | The fallback rate limiter keeps every visitor of the window in memory with no upper limit.                                                                                                                  | Cap it                                                        | fixed                                                                                 |
| B-04 | Low      | `src/lib/api.ts:27`                | A request without a stated size is read completely before its size is checked, and characters are counted instead of bytes.                                                                                 | Stop reading at the limit                                     | fixed                                                                                 |
| B-05 | Low      | `src/lib/ratelimit.ts:102`         | `bitebox_rate_limits` has no index on `reset_at`, so clearing old rows scans the table.                                                                                                                     | Write a migration, leave it unapplied                         | deferred: `db/migrations/0001_rate_limits_reset_at_index.sql` is written, not applied |
| B-06 | Low      | `package-lock.json`                | minimatch has a low severity advisory (development tools only).                                                                                                                                             | `npm audit fix`                                               | fixed                                                                                 |
| B-07 | Medium   | `src/lib/ratelimit.ts:75`          | Found while testing B-03: requests from one visitor that arrive at the same moment share one counter object, so all of them see the final count and all are refused instead of only the extra ones.         | Give each request its own count                               | fixed                                                                                 |

Checked and fine: the importer refuses private addresses at connection time and on each redirect; AI routes check origin, size, shape and rate; recipe text from the browser is only trusted for AI recipes; no secrets in the repository; security headers are set; no untrusted HTML is rendered.

### Interface and accessibility

| Id   | Severity | Where                                                                               | What is wrong                                                                                                              | Intended fix                                           | Status |
| ---- | -------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------ |
| C-01 | High     | `src/components/swap-dialog.tsx`, `kitchen-helper.tsx`                              | On a phone, Back while a swap or the helper is open leaves the recipe instead of closing the sheet.                        | Back closes the sheet, as it already does in cook mode | fixed  |
| C-02 | Medium   | `search-box.tsx:183`, `recipe-view.tsx:540`, `shopping-list.tsx`, `site-footer.tsx` | Tap targets smaller than 24 by 24 pixels: chip remove buttons, ingredient and list checkboxes, "Clear list", footer links. | Make them at least 24 px                               | fixed  |
| C-03 | Low      | `src/components/site-header.tsx`                                                    | The desktop menu doesn't say which page is open.                                                                           | `aria-current` and a visible mark                      | fixed  |
| C-04 | Low      | `src/app/globals.css:78`                                                            | Keyboard focus squares off round buttons.                                                                                  | Keep each element's own shape                          | fixed  |
| C-05 | Low      | `src/app/globals.css`                                                               | Scrolling past the end of a sheet scrolls the page behind it.                                                              | `overscroll-behavior: contain`                         | fixed  |
| C-06 | Low      | `src/app/not-found.tsx`                                                             | The "not found" page has the home page's title.                                                                            | Give it its own                                        | fixed  |
| C-07 | Low      | `next.config.ts:54`                                                                 | Every page logs a console warning about `browsing-topics`, which browsers no longer know.                                  | Remove it                                              | fixed  |

No horizontal scrolling on 28 pages at 320, 360, 768 and 1280 px, one `h1` per page, no duplicate ids, and no axe violations in light or dark.

### Performance

| Id   | Severity | Where                                     | What is wrong                                                                                                                                                        | Intended fix                                            | Status                                                               |
| ---- | -------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------- |
| D-01 | High     | `src/lib/images.ts:28`, `recipe-card.tsx` | On search and listing pages the main photo appears after 4 to 6 seconds on slow 4G: many photos download at once, and TheMealDB cards take the 500 px copy.          | Smaller copies on phones; let the first photos go first | fixed, except the banner on the Pakistani page (see the speed table) |
| D-02 | Medium   | `src/app/page.tsx`, `site-header.tsx`     | Every page preloads the home page's big photos (about 110 KB) and the Pakistani banner because menu links are fetched ahead, and mostly never uses them.             | Don't send photo hints with pages fetched ahead         | fixed                                                                |
| D-03 | Low      | same as A-03 and A-15                     | See above.                                                                                                                                                           |                                                         | fixed                                                                |
| D-04 | Medium   | `src/lib/images.ts:28`                    | Found while measuring D-01: TheMealDB no longer shrinks "/medium" for photos uploaded since 2026 (196 of 790). They are 90 to 220 KB, while "/large" is 30 to 60 KB. | Use "/large" for those photos                           | fixed                                                                |
| D-05 | Medium   | `src/app/page.tsx:197`                    | The 14 small pictures under Browse by type are 56 to 128 KB PNGs, 1.1 MB together, shown at 44 px.                                                                   | Let Next make small copies, kept for a month            | fixed                                                                |

### SEO

| Id   | Severity | Where                                | What is wrong                                                                                                                                    | Intended fix                                                                                                         | Status |
| ---- | -------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------ |
| E-01 | Medium   | `src/app/robots.ts:6`                | `/create`, `/import`, `/saved` and `/list` are blocked in robots.txt, so search engines can't see their "noindex" and may list the bare address. | Allow `/saved` and `/list`. `/create` and `/import` stay blocked, because opening one costs an AI call or a download | fixed  |
| E-02 | Low      | `src/app/page.tsx`                   | No site name or search data for search engines.                                                                                                  | `WebSite` and `Organization` structured data                                                                         | fixed  |
| E-03 | Low      | `src/app/recipe/[slug]/page.tsx:43`  | Shared recipe links lose the site name; other pages lack their own title and address when shared.                                                | Complete Open Graph data on each page                                                                                | fixed  |
| E-04 | Low      | `src/app/recipe/[slug]/page.tsx:61`  | "Cook this next" shows the same first three recipes on every page of a cuisine, so most recipes get no links.                                    | Rotate by recipe                                                                                                     | fixed  |
| E-05 | Low      | `src/app/manifest.ts`                | The installed app has only a 180 px picture icon.                                                                                                | 192 and 512 px icons, and a maskable one                                                                             | fixed  |
| E-06 | Low      | `src/app/cuisine/[slug]/page.tsx:33` | "1 recipes from …" in descriptions.                                                                                                              | Singular and plural                                                                                                  | fixed  |

### Dead or repeated code

| Id   | Severity | Where                                               | What is wrong                                                                                                             | Intended fix          | Status |
| ---- | -------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------ |
| F-01 | Low      | `src/lib/text.ts:49`, `src/lib/ingredients.ts:262`  | Two lists of Roman Urdu words have drifted apart: "masoor", "moong", "sooji" work in search but not in "Use what I have". | One shared list       | fixed  |
| F-02 | Low      | `src/lib/ingredients.ts:481`, `local-recipes.ts:19` | `coverage()` is only used by its test; an import sits in the middle of a file; `isoDuration(0)` returns "PT".             | Remove, move, correct | fixed  |

## Missing features

**Necessary** (a core flow can't be finished without it): none found. Every flow can be completed once the findings above are fixed.

**Recommended** (people would reasonably expect it):

| Id   | Feature                                                                                                                                   | Size   | Decision |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| G-01 | Backup: download saved recipes, notes and lists, and restore them on another phone. Without accounts, a cleared browser loses everything. | Small  | built    |
| G-02 | Search in Urdu script (A-09)                                                                                                              | Small  | built    |
| G-03 | Open saved recipes with no connection (service worker)                                                                                    | Medium | proposal |
| G-04 | Meal plan for the week that fills the shopping list                                                                                       | Large  | proposal |
| G-05 | More Pakistani recipes (15 today)                                                                                                         | Medium | proposal |
| G-06 | Pages in Urdu                                                                                                                             | Large  | proposal |
