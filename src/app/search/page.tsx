import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdSlot } from "@/components/ad-slot";
import { Pagination } from "@/components/pagination";
import { RecipeCard, RecipeGrid } from "@/components/recipe-card";
import { SearchBox } from "@/components/search-box";
import { getCatalog, getCategories, getLocalCatalog } from "@/lib/mealdb";
import { matchPantry, parsePantryInput, searchMeals, searchWithSpelling } from "@/lib/search";
import { LOCAL_CUISINE } from "@/lib/local-recipes";
import { findUrl, slugify } from "@/lib/text";
import type { Category, RecipeSummary } from "@/lib/types";

type Params = Promise<{
  q?: string | string[];
  have?: string | string[];
  page?: string | string[];
  only?: string | string[];
}>;

/** A way to narrow results: Pakistani, quick, or one type of dish. */
interface Filter {
  value: string;
  label: string;
  test: (r: RecipeSummary) => boolean;
}

const FIXED_FILTERS: Filter[] = [
  { value: "pakistani", label: "Pakistani", test: (r) => r.cuisine === LOCAL_CUISINE },
  { value: "quick", label: "Under 30 min", test: (r) => Boolean(r.minutes && r.minutes <= 30) },
];

/** Filters worth offering for these results: ones that keep some but not all of them. */
function filtersFor(results: RecipeSummary[], active: string): Array<Filter & { count: number }> {
  const byType = new Map<string, Filter>();
  for (const r of results) {
    if (!r.category) continue;
    const value = slugify(r.category);
    if (!byType.has(value)) byType.set(value, { value, label: r.category, test: (x) => x.category === r.category });
  }
  return [...FIXED_FILTERS, ...byType.values()]
    .map((f) => ({ ...f, count: results.filter(f.test).length }))
    .filter((f) => f.value === active || (f.count > 0 && f.count < results.length))
    .sort((a, b) => {
      const fixed = (f: Filter) => FIXED_FILTERS.some((x) => x.value === f.value);
      if (fixed(a) !== fixed(b)) return fixed(a) ? -1 : 1;
      return b.count - a.count || a.label.localeCompare(b.label);
    })
    .slice(0, 9);
}

const PER_PAGE = 24;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 2000) ?? "";

function pageNumber(raw: string): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : 1;
}

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const { q, have } = await searchParams;
  const query = first(q).trim();
  const items = parsePantryInput(first(have));
  const title = items.length ? `Recipes with ${items.join(", ")}` : query ? `${query} recipes` : "All recipes";
  return {
    title,
    alternates: { canonical: "/search" },
    // Search result pages are endless variations; keep them out of search engines.
    robots: { index: false, follow: true },
  };
}

function pageHref(query: string, items: string[], page: number, only = ""): string {
  const params = new URLSearchParams();
  if (items.length) params.set("have", items.join(","));
  else if (query) params.set("q", query);
  if (only) params.set("only", only);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/search?${qs}` : "/search";
}

export default async function SearchPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const query = first(params.q).trim();
  const items = parsePantryInput(first(params.have));
  const requestedPage = pageNumber(first(params.page));
  const only = slugify(first(params.only)).slice(0, 40);

  const pastedUrl = query ? findUrl(query) : undefined;
  if (pastedUrl) redirect(`/import?url=${encodeURIComponent(pastedUrl)}`);

  let records: Awaited<ReturnType<typeof getCatalog>>["records"] = [];
  let categories: Category[] = [];
  let failed = false;
  try {
    [records, categories] = await Promise.all([getCatalog().then((c) => c.records), getCategories()]);
  } catch (error) {
    console.error("[search] catalog unavailable", error);
    // TheMealDB is down, but Bitebox's own Pakistani recipes don't depend on it.
    records = getLocalCatalog().records;
    failed = true;
  }

  const searched = Boolean(query || items.length);
  const allPantryHits = items.length ? matchPantry(records, items) : [];
  const textQuery = items.length ? "" : query;
  // With only part of the library, a word that isn't found is probably missing, not misspelled.
  const { hits: allHits, corrected } = failed
    ? { hits: searchMeals(records, textQuery), corrected: undefined }
    : searchWithSpelling(records, textQuery);
  const browse = searched ? [] : records.map((r) => r.summary).sort((a, b) => a.title.localeCompare(b.title, "en"));
  const total = items.length ? allPantryHits.length : query ? allHits.length : browse.length;

  const results = items.length ? allPantryHits.map((h) => h.recipe) : allHits.map((h) => h.recipe);
  const filters = searched ? filtersFor(results, only) : [];
  const filter = filters.find((f) => f.value === only);
  const pantryHits = filter ? allPantryHits.filter((h) => filter.test(h.recipe)) : allPantryHits;
  const hits = filter ? allHits.filter((h) => filter.test(h.recipe)) : allHits;
  const shown = searched ? (items.length ? pantryHits.length : hits.length) : total;
  const pages = Math.max(1, Math.ceil(shown / PER_PAGE));
  const page = Math.min(requestedPage, pages);
  const from = (page - 1) * PER_PAGE;
  const to = Math.min(shown, from + PER_PAGE);

  const aiPrompt = items.length ? `something with ${items.join(", ")}` : (corrected ?? query);
  const aiHref = `/create?q=${encodeURIComponent(aiPrompt)}${items.length ? `&have=${encodeURIComponent(items.join(","))}` : ""}`;
  const href = (n: number) => pageHref(query, items, n, filter?.value);

  let heading: string;
  if (failed && !total) heading = "Recipes couldn't load";
  else if (!searched) heading = failed ? "Pakistani recipes" : "All recipes";
  else if (!total) heading = `Nothing found for “${items.length ? items.join(", ") : query}”`;
  else if (items.length) heading = `${total} ${total === 1 ? "recipe uses" : "recipes use"} what you have`;
  else heading = `${total} ${total === 1 ? "recipe" : "recipes"} for “${corrected ?? query}”`;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <div className="max-w-3xl">
        <SearchBox
          key={`${query}|${items.join(",")}`}
          initialQuery={query}
          initialMode={items.length ? "have" : "dish"}
          initialHave={items.length ? items : undefined}
          size="compact"
        />
      </div>

      <h1 className="mt-10 text-3xl sm:text-4xl" aria-live="polite">
        {heading}
      </h1>
      {corrected ? (
        <p className="mt-2 text-muted">
          Nothing matched “{query}”, so these are results for <strong className="text-ink">{corrected}</strong>.
        </p>
      ) : null}
      {filters.length ? (
        <nav aria-label="Filter results" className="mt-5">
          <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
            {[{ value: "", label: "All", count: total }, ...filters].map((f) => {
              const active = (filter?.value ?? "") === f.value;
              return (
                <li key={f.value || "all"} className="shrink-0">
                  <Link
                    href={pageHref(query, items, 1, f.value)}
                    aria-current={active ? "page" : undefined}
                    className="block rounded-full border border-line px-4 py-2 text-sm font-semibold hover:border-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-bg"
                  >
                    {f.label} <span className="opacity-70">{f.count}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}

      {shown > PER_PAGE || filter ? (
        <p className="mt-3 text-muted">
          {filter ? `${shown} ${filter.label === "Under 30 min" ? "quick" : filter.label}` : "Showing"}
          {filter ? (shown === 1 ? " recipe" : " recipes") : ` ${from + 1}–${to} of ${shown}`}
          {filter && shown > PER_PAGE ? `, showing ${from + 1}–${to}` : ""}
          {searched ? ", best matches first" : ", A to Z"}.
        </p>
      ) : null}

      {failed ? (
        <p className="mt-3 max-w-prose text-muted">
          {total
            ? "The world recipe library isn't answering, so only our Pakistani recipes are shown. Try again in a minute for the rest."
            : "The recipe library didn't answer. Try again in a minute, or let AI write a recipe now."}
        </p>
      ) : null}

      {searched && (failed || total < 4) && page === 1 ? (
        <div className="mt-6 flex max-w-3xl flex-col gap-4 rounded-3xl bg-brand-soft p-6 sm:flex-row sm:items-center">
          <div className="flex-1">
            <h2 className="text-2xl font-extrabold">{total ? "Want something different?" : "Let AI write it"}</h2>
            <p className="mt-1 text-muted">
              Bitebox can write a recipe for “{aiPrompt}” in a few seconds. You can also paste a link from any recipe
              site into the search box.
            </p>
          </div>
          <Link href={aiHref} className="btn btn-primary shrink-0">
            Write it with AI
          </Link>
        </div>
      ) : null}

      {!searched && !failed && page === 1 ? (
        <div className="mt-6">
          <p className="max-w-prose text-muted">
            Search above, or pick a type of dish. Switch to <strong>Use what I have</strong> to find recipes that use
            the ingredients in your kitchen.
          </p>
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Types of dish">
            <li>
              <Link
                href="/cuisine/pakistan"
                className="block rounded-full bg-brand-soft px-4 py-2 text-sm font-bold text-brand hover:bg-brand hover:text-on-brand"
              >
                Pakistani
              </Link>
            </li>
            {categories.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/category/${c.slug}`}
                  className="block rounded-full border border-line px-4 py-2 text-sm font-semibold hover:border-ink"
                >
                  {c.name} <span className="text-muted">{c.count}</span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/cuisines"
                className="block rounded-full border border-line px-4 py-2 text-sm font-semibold hover:border-ink"
              >
                By country
              </Link>
            </li>
          </ul>
        </div>
      ) : null}

      <div className="mt-10">
        {total ? <h2 className="sr-only">{searched ? "Results" : "Recipes"}</h2> : null}
        {pantryHits.length ? (
          <RecipeGrid label="Recipes">
            {pantryHits.slice(from, to).map((hit, i) => (
              <RecipeCard
                key={hit.recipe.id}
                recipe={hit.recipe}
                have={hit.have}
                missing={hit.missing}
                priority={page === 1 && i < 3}
              />
            ))}
          </RecipeGrid>
        ) : null}
        {hits.length ? (
          <RecipeGrid label="Recipes">
            {hits.slice(from, to).map((hit, i) => (
              <RecipeCard key={hit.recipe.id} recipe={hit.recipe} priority={page === 1 && i < 3} />
            ))}
          </RecipeGrid>
        ) : null}
        {browse.length ? (
          <RecipeGrid label="All recipes">
            {browse.slice(from, to).map((recipe, i) => (
              <RecipeCard key={recipe.id} recipe={recipe} priority={page === 1 && i < 3} />
            ))}
          </RecipeGrid>
        ) : null}
      </div>
      <Pagination page={page} pages={pages} href={href} />
      {to - from > 6 ? <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_SEARCH} className="mt-12" /> : null}
    </div>
  );
}
