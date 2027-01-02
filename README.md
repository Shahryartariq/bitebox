# Bitebox

**Find a recipe. Fix what's missing.**

Bitebox is a recipe website with an AI kitchen helper. Search about 800 recipes from around the world, including Pakistani favourites, find dishes you can cook with what's already in your kitchen, or paste a link from any recipe site. When you're out of an ingredient, one tap shows what to use instead, and you can ask for changes like "make it spicier", "cook it without oil" or "make it vegetarian".

**Live demo:** https://bitebox-recipes.vercel.app

![Bitebox home page](docs/screenshots/home.jpg)

## What it does

- **Search by dish, ingredient, cuisine or course.** About 800 recipes from [TheMealDB](https://www.themealdb.com), indexed on the server and ranked so title matches come before ingredient matches. Plurals and spelling variants match ("tomatoes" finds "tomato", "eggplant" finds "aubergine"). When nothing matches, typos are corrected ("chiken biryanni") and the page says so. Common dishes and ingredients also work in Urdu script ("بریانی").
- **Pakistani recipes.** Biryani, chicken karahi, nihari, haleem, chapli and seekh kebabs, aloo gosht, daal chawal, chana chaat, pakoras, aloo paratha, chicken tikka, bhindi, kheer, gulab jamun and doodh patti chai, written for home kitchens with times and servings. Search understands other spellings ("kabab", "pakoray", "khichra") and Roman Urdu ("aloo", "gosht", "keema").
- **Cook with what you have.** Add the ingredients in your kitchen and Bitebox ranks recipes by how many of them each one uses and how little else you'd need to buy. The list is remembered in your browser, and opening someone else's link doesn't replace it.
- **Preview a recipe.** One tap shows the main ingredients rising out of the dish in the order they go in, each with its amount, before you start cooking.
- **Import a recipe from any site.** Paste a link and Bitebox reads the schema.org Recipe data most food sites publish, then shows it in the same view with a link back to the publisher. Some large sites refuse to be read; for those, paste the recipe's text instead.
- **Swap a missing ingredient.** Each ingredient has a "Don't have it?" button that suggests replacements with amounts for this recipe, how to use them, and how the taste or texture changes.
- **Ask the kitchen helper.** One-tap questions (spicier, creamier, no oil, no salt, vegetarian, lighter, faster, what to serve with it) or your own question. Answers stream in as they're written.
- **Let AI write it.** When a search finds nothing, Bitebox can write a recipe for it, using what you have.
- **Cook mode.** One step at a time in large text, with the ingredients each step needs, timers (the recipe's or your own), and the screen kept on. Timers keep running and ringing on every page and after a reload, and your amounts, ticks, swaps, current step and questions to the helper are kept for a day.
- **Shopping list.** Add what's missing from a recipe, sorted by shop section, and send it on WhatsApp. The same ingredient for two recipes is one row with the amounts added up, and what you tick off as bought is ticked on the recipe too. Switch to Double later and one tap updates the amounts.
- **Take it with you.** Without accounts, everything stays in one browser, so the Saved page can download a backup file (saved recipes, notes, lists) and add it to another phone.
- **Made for the kitchen.** Half, double or triple the amounts with proper kitchen fractions, tick off what you have, save recipes without an account, print a clean copy, light and dark themes, works on phones.

![Pakistani favourites on the home page](docs/screenshots/pakistani.jpg)

![Chicken Karahi recipe page](docs/screenshots/recipe.jpg)

<details>
<summary>More screenshots</summary>

![Swap suggestions for yogurt](docs/screenshots/swap.jpg)
![AI helper answering "make it spicier"](docs/screenshots/helper.jpg)
![Dark theme](docs/screenshots/dark.jpg)

</details>

## Tech stack

- **Next.js 16** (App Router) with **React 19** and **TypeScript** (strict)
- **Tailwind CSS 4** with design tokens for both themes; Figtree font, self-hosted
- **Vercel AI SDK** with **Google Gemini** for streaming answers and structured (Zod-validated) output
- **TheMealDB** for world recipes, Bitebox's own Pakistani recipes with **Unsplash** photos; **Neon Postgres** for shared rate limits
- **Vitest** for unit tests, **Playwright** + **axe** for browser and accessibility tests, **GitHub Actions** CI

## How it works

**Recipes and search.** The server loads TheMealDB's whole catalog (36 small requests, cached for a day) and builds a search index once per instance. Search, cuisine and course pages, and the "what I have" ranking all run on that index, so they're fast and don't depend on TheMealDB's single-ingredient filters. Recipe, cuisine and course pages are statically generated on first visit and refreshed daily.

**Importing.** Fetching a URL a visitor typed is a classic server-side request forgery risk, so the importer:

- accepts only `http`/`https` on ports 80 and 443, with no credentials in the URL;
- resolves DNS at connect time and refuses private, loopback, link-local, metadata and other non-public addresses (IPv4 and IPv6, including IPv4-mapped forms), so a hostname can't switch to a private address after it's checked;
- follows at most four redirects, checking each one, and stops at 9 seconds or 3 MB.

Imported recipes are cached for an hour, aren't stored, and their pages are `noindex`.

**The preview.** The ingredient pictures are TheMealDB's cut-outs, looked up by name (whole name first, then word by word), so imported, pasted and AI recipes get them too; an ingredient without a picture shows its first letter. The preview only moves after a tap and stands still for people who asked for less motion.

**Cooking times.** Bitebox's own recipes state their time. For TheMealDB's, which don't, the time is added up from the minutes the steps mention plus a little preparation, and shown as "About 40 min". Recipes whose steps name no times show none.

**Timers and the phone.** A web page can't ring once the phone is locked or another app is in front. So the screen is kept on for the last half hour of a timer, and starting a timer asks to show a notification when it ends (`public/sw.js` exists only for that: it stores nothing and doesn't touch requests). Keeping Bitebox open is still the only sure way, and cook mode says so.

**When something is slow or down.** A line at the top shows that the next page is loading. Offline, the page you're on stays and says what won't work. If TheMealDB doesn't answer, an instance keeps serving the last catalog it loaded; without one, search, `/cuisines`, the sitemap and the Pakistani pages still work from Bitebox's own recipes, and builds don't fail. When the day's catalog is due, visitors get the current one while a single reload runs.

**What the browser keeps.** There are no accounts: saved recipes, the last 20 AI or pasted recipes, notes, lists, timers, cooking progress and the day's questions to the helper live in `localStorage` (see `src/lib/client/storage.ts` and the privacy page). A saved imported recipe is kept whole, so it still opens, and the helper still answers about it, when its site blocks or removes the page. Everything read back is checked first (`stored-shapes.ts`), so one damaged entry can't break a page. A backup file goes through the same checks, and restoring only adds. When the browser refuses to keep something (private window, storage full), a line at the bottom says so.

**Sharing.** A database or imported recipe is shared as its address. An AI or pasted recipe exists in one browser only, so Share packs the recipe into the link (`/create?r=…`, see `src/lib/client/share-link.ts`); nothing is stored on the server, and a recipe too long for a link is shared as text.

**AI.** The kitchen helper doesn't trust recipe text from the browser for database recipes, or for imported ones while their site answers: the server loads the recipe again by id or URL and builds the prompt itself. Only when an imported page can no longer be read does it accept the browser's copy, length-checked like an AI recipe. Prompts tell the model to treat recipe text as data, put food safety first and flag allergens. Swaps and AI recipes use structured output validated with Zod. Every AI route checks the request's origin, limits body size, and is rate limited per visitor (a daily-rotating hash of the IP, never the raw address) plus a site-wide daily budget so a traffic spike can't run up the Gemini bill.

**Database.** Postgres only holds rate limit counts, and the app makes its one table itself. Changes that should be run by hand are in `db/migrations`, each marked with whether it has been applied.

**Security and SEO.** Strict security headers (CSP, HSTS, frame and referrer policies), no `dangerouslySetInnerHTML` for user or AI content, Recipe, Breadcrumb and WebSite structured data, canonical URLs, a sharing card for each page, a sitemap of every recipe, cuisine and course page, and an Open Graph image.

## Run it locally

Requires Node.js 24.

```bash
git clone https://github.com/Shahryartariq/bitebox.git
cd bitebox
npm install
cp .env.example .env.local   # add GEMINI_API_KEY for real AI answers
npm run dev
```

Open http://localhost:3000. Without a Gemini key, the AI features give sample answers in development.

To work offline with the bundled sample recipes: `BITEBOX_SAMPLE_DATA=1 npm run dev`.

### Environment variables

| Variable                                                                                           | Needed | What it does                                                                       |
| -------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| `GEMINI_API_KEY`                                                                                   | For AI | Google AI Studio key for the kitchen helper, swaps and AI recipes                  |
| `GEMINI_MODEL`                                                                                     | No     | Model id (default `gemini-3.5-flash-lite`)                                         |
| `GEMINI_FALLBACK_MODEL`                                                                            | No     | Backup model when Google says the main one is busy (default `gemini-flash-latest`) |
| `MEALDB_API_KEY`                                                                                   | No     | TheMealDB key; `1` is the free test key                                            |
| `DATABASE_URL`                                                                                     | No     | Postgres URL for rate limits shared across server instances                        |
| `AI_DAILY_LIMIT`                                                                                   | No     | Site-wide AI requests per day (default 1500)                                       |
| `SITE_URL`                                                                                         | No     | Public address; on Vercel the production domain is used automatically              |
| `NEXT_PUBLIC_GA_ID`                                                                                | No     | Google Analytics 4 id                                                              |
| `GOOGLE_SITE_VERIFICATION`                                                                         | No     | Search Console HTML-tag token                                                      |
| `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT_RECIPE`, `NEXT_PUBLIC_ADSENSE_SLOT_SEARCH` | No     | Google AdSense; also turns on `/ads.txt`                                           |

## Tests

```bash
npm run lint && npm run typecheck
npm test                                              # unit tests
BITEBOX_SAMPLE_DATA=1 BITEBOX_AI_MOCK=1 npm run build
npx playwright test                                   # browser tests, desktop and phone
```

The browser tests start the built site on port 3100. If something else uses that port, choose another: `E2E_PORT=3107 npx playwright test`. Each test visits as its own visitor, so tests don't use up each other's rate limits.

On a slow or busy computer the page-to-page tests can time out at full speed; `npx playwright test --workers=3` is steadier.

The browser tests cover search, "what I have", scaling, swaps, the kitchen helper, saving, AI recipes, the preview, pasted and shared recipes, saved copies of imports, the shopping list across recipes, timers and cooking progress across pages, slow and lost connections, damaged or full browser storage, backups, the Back button, tap target sizes, the importer's address checks, themes, accessibility (axe, light and dark) on every page, phone layouts, security headers, structured data and the AI endpoints' input checks.

## Before making money from it

The code is ready for ads (AdSense slots and `ads.txt`) and analytics, but the services under it have their own terms:

- **TheMealDB:** the `1` key is for development. Get a supporter key (a one-off fee) for a public site and set `MEALDB_API_KEY`.
- **Vercel:** the Hobby plan is for non-commercial use. Move to Pro before running ads.
- **Gemini:** set billing alerts in Google AI Studio and pick `AI_DAILY_LIMIT` to match your budget.
- **AdSense in the EU/UK** needs a certified consent banner.
- **Imported recipes** never show ads: Google doesn't allow them on pages that show another site's content without adding to it.

## Credits

World recipes and photos: [TheMealDB](https://www.themealdb.com). Pakistani recipe photos: [Unsplash](https://unsplash.com) (each photographer is credited on the recipe page). Imported recipes belong to their publishers. Built by [Muhammad Shehryar](https://github.com/Shahryartariq).
