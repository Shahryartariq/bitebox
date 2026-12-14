# Bitebox

Recipe website with an AI kitchen helper: search about 800 recipes, cook with what you have, swap missing ingredients. Live: https://bitebox-recipes.vercel.app

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Vercel AI SDK 7 with Google Gemini, Neon Postgres, Vitest, Playwright.

Package manager: npm. Node.js: 24 (see `.nvmrc`).

## Commands

- `npm run dev`: start the dev server
- `npm run build`: production build
- `npm run lint`: lint
- `npm run typecheck`: type-check
- `npm test`: unit tests
- `npm run test:e2e`: browser tests (Playwright)
- `npm run format`: format with Prettier

Other scripts are in `package.json`.

## Rules

- Never commit to `main`. Work on a branch and open a pull request.
- Before opening a pull request, run `npm run lint`, `npm run typecheck` and `npm test`. CI runs on every pull request.
- Write commit messages and pull request titles as one plain sentence that says what changed.
- Never commit secrets or `.env` files. A new environment variable also goes in `.env.example`, with no real value.
- This is Next.js 16. Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code; do not rely on older Next.js habits.
- This uses AI SDK 7. Check the installed docs in `node_modules/ai/docs/` before changing AI code.
- Recipe import fetches URLs on the server and is guarded against request forgery. Keep that guard on any new server-side fetch of a user-supplied URL.
- Code is formatted with Prettier: run `npm run format` before committing.
- When behaviour or setup changes, update `README.md` in the same pull request.
