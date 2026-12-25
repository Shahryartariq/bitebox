---
name: bitebox-conventions
description: How Bitebox is put together and how to test it. Use before changing or testing anything in this repository, such as search, recipes, photos, AI answers, link import, browser storage, page titles or browser tests, and when a test fails for no clear reason.
---

# Bitebox conventions

`CLAUDE.md` has the rules and `README.md` explains the product. This is what the code doesn't make obvious.

## Running and testing

- Two switches make the site predictable. `BITEBOX_SAMPLE_DATA=1` uses a small bundled library instead of TheMealDB, and `BITEBOX_AI_MOCK=1` gives fixed AI answers. The browser tests need a **build** made with both, because some pages are made at build time:
  `BITEBOX_SAMPLE_DATA=1 BITEBOX_AI_MOCK=1 npm run build`, then `npx playwright test --trace off`.
- Rebuild before browser tests. `next start` serves the last build, so an old one tests old code.
- Port 3100 may belong to another program, whose answers would then be tested. Choose another with `E2E_PORT=3107`.
- Browser tests import `test` from `tests/e2e/fixtures.ts`, not from Playwright. It makes each test its own visitor, so tests don't use up a shared rate limit.
- Fixed answers don't show whether Gemini itself works. Without a key, say that real AI answers weren't tested.
- For a bug, write the test first and watch it fail for the right reason.

## Where things go

| Change                                               | Place                                                           | Why                                                                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Another spelling, Roman Urdu or Urdu script word     | `src/lib/spelling.ts`                                           | Search and "Use what I have" share this list. Two lists drifted apart before                                       |
| Anything new kept in the browser                     | `src/lib/client/storage.ts` and its check in `stored-shapes.ts` | One damaged entry used to break every page. Add it to `backup.ts` if people would miss it, and to the privacy page |
| A sheet or dialog                                    | `useLayer` in `src/lib/client/layers.ts`                        | On phones, Back must close it and not leave the recipe                                                             |
| Title, description and sharing card of a public page | `pageMetadata()` in `src/lib/page-metadata.ts`                  | A page's `openGraph` replaces the layout's completely, so parts go missing when written by hand                    |
| A photo to load right away                           | `FirstPhoto`                                                    | In a server component, a plain eager `<img>` is also downloaded by visitors who only see a link to the page        |
| Fetching an address a visitor typed                  | `src/lib/import/safe-fetch.ts`                                  | It refuses private addresses at connect time. A plain `fetch` doesn't                                              |
| A database change                                    | `db/migrations`, marked as not applied                          | The owner runs it by hand                                                                                          |

## Easy to break

- The recipe library can be missing. Pages made at build time or cached for a day need Bitebox's own recipes as a fallback, and `retrySoon()` so the thin version isn't kept all day.
- Work on ingredients happens once, when the index is built (`ingredientFacts`). Cleaning text for each search made "Use what I have" about 100 times slower.
- Amounts are scaled in one place, `scaleMeasure`. The page, shopping list and AI prompt must agree, so don't scale anywhere else.
- There are no accounts, on purpose. Everything personal stays in the browser.
- Text on the page is plain and short, tap targets are at least 24 px, and the page fits a 360 px screen. `tests/e2e/polish.spec.ts` and `quality.spec.ts` check this.
