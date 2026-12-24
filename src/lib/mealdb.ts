import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";
import { isLocalId, LOCAL_CUISINE, localRawMeals, localRecipe } from "./local-recipes";
import { type MealRecord, type RawCategory, type RawMeal, toRecipe, toRecord } from "./mealdb-map";
import { slugify } from "./text";
import type { Category, Cuisine, Recipe, RecipeSummary } from "./types";

const BASE = "https://www.themealdb.com/api/json/v1";
const DAY = 60 * 60 * 24;
// TheMealDB's search-by-first-letter covers the whole catalog in 36 small requests.
const FIRST_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789".split("");

interface Catalog {
  meals: RawMeal[];
  records: MealRecord[];
  byId: Map<string, RawMeal>;
  loadedAt: number;
}

async function fetchJson<T>(endpoint: string): Promise<T> {
  const res = await fetch(`${BASE}/${env.mealdbKey}/${endpoint}`, {
    next: { revalidate: DAY, tags: ["mealdb"] },
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`TheMealDB ${endpoint}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function readFixture<T>(name: string): Promise<T> {
  const file = path.join(process.cwd(), "tests", "fixtures", "mealdb", name);
  return JSON.parse(await readFile(file, "utf8")) as T;
}

interface Loaded {
  meals: RawMeal[];
  /** Some letters didn't load, so a few recipes may be missing. */
  partial: boolean;
}

async function loadMeals(): Promise<Loaded> {
  if (env.sampleData) return { meals: await readFixture<RawMeal[]>("meals.json"), partial: false };

  const meals: RawMeal[] = [];
  let failed: string[] = [];
  const load = async (batch: string[]) => {
    const results = await Promise.allSettled(
      batch.map((c) => fetchJson<{ meals: RawMeal[] | null }>(`search.php?f=${c}`)),
    );
    results.forEach((result, i) => {
      if (result.status === "fulfilled") meals.push(...(result.value.meals ?? []));
      else failed.push(batch[i]!);
    });
  };
  // Six at a time keeps us polite to a free API.
  for (let i = 0; i < FIRST_CHARACTERS.length; i += 6) await load(FIRST_CHARACTERS.slice(i, i + 6));
  if (!meals.length) throw new Error(`TheMealDB is unavailable (${failed.length} requests failed)`);
  if (failed.length) {
    // One more try, so a brief hiccup doesn't hide every recipe that starts with that letter.
    const again = failed;
    failed = [];
    for (let i = 0; i < again.length; i += 6) await load(again.slice(i, i + 6));
  }
  if (failed.length) console.warn(`[mealdb] no recipes for: ${failed.join(", ")}`);
  return { meals, partial: failed.length > 0 };
}

let current: Catalog | undefined;
let loading: Promise<Catalog> | undefined;

const HOUR = 60 * 60 * 1000;

function buildCatalog(meals: RawMeal[], loadedAt: number): Catalog {
  const unique = new Map<string, RawMeal>();
  for (const meal of [...localRawMeals(), ...meals]) if (meal?.idMeal && meal.strMeal) unique.set(meal.idMeal, meal);
  const list = [...unique.values()];
  return { meals: list, records: list.map(toRecord), byId: unique, loadedAt };
}

let localCatalog: Catalog | undefined;

/** Only Bitebox's own Pakistani recipes: what still works when TheMealDB doesn't answer. */
export function getLocalCatalog(): Catalog {
  localCatalog ??= buildCatalog([], 0);
  return localCatalog;
}

/**
 * Loads the library again; everyone who asks meanwhile shares the same load. When it fails or comes
 * back with gaps, the recipes we already have stay, and the next try is in five minutes.
 */
function reload(): Promise<Catalog> {
  loading ??= loadMeals()
    .then(
      ({ meals, partial }) => {
        const soon = Date.now() - HOUR + 5 * 60 * 1000;
        if (partial && current) current = { ...current, loadedAt: soon };
        else current = buildCatalog(meals, partial ? soon : Date.now());
        return current;
      },
      (error: unknown) => {
        if (!current) throw error;
        console.error("[mealdb] refresh failed, keeping the previous catalog", error);
        current = { ...current, loadedAt: Date.now() - HOUR + 5 * 60 * 1000 };
        return current;
      },
    )
    .finally(() => {
      loading = undefined;
    });
  return loading;
}

/**
 * The whole TheMealDB catalog, indexed for search. Reloaded every hour in the background, so
 * only the first visitor of a new server instance waits for it.
 */
export async function getCatalog(): Promise<Catalog> {
  if (!current) return reload();
  if (Date.now() - current.loadedAt >= HOUR) void reload();
  return current;
}

export async function getRecipe(id: string): Promise<Recipe | null> {
  if (isLocalId(id)) return localRecipe(id);
  if (!/^\d{1,9}$/.test(id)) return null;
  const catalog = await getCatalog().catch(() => undefined);
  const cached = catalog?.byId.get(id);
  if (cached) return toRecipe(cached);
  if (env.sampleData) return null;
  const data = await fetchJson<{ meals: RawMeal[] | null }>(`lookup.php?i=${id}`);
  const meal = data.meals?.[0];
  return meal ? toRecipe(meal) : null;
}

export async function getCuisines(): Promise<Cuisine[]> {
  return countCuisines((await getCatalog()).records);
}

export function countCuisines(records: MealRecord[]): Cuisine[] {
  const counts = new Map<string, number>();
  for (const r of records)
    if (r.summary.cuisine) counts.set(r.summary.cuisine, (counts.get(r.summary.cuisine) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, slug: slugify(name), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export async function getCuisine(slug: string): Promise<{ cuisine: Cuisine; recipes: RecipeSummary[] } | null> {
  // The Pakistani page is made of Bitebox's own recipes, so it doesn't need TheMealDB to be up.
  const { records } = slug === slugify(LOCAL_CUISINE) ? await getCatalog().catch(getLocalCatalog) : await getCatalog();
  const cuisine = countCuisines(records).find((c) => c.slug === slug);
  if (!cuisine) return null;
  const recipes = records
    .filter((r) => r.summary.cuisine === cuisine.name)
    .map((r) => r.summary)
    .sort((a, b) => a.title.localeCompare(b.title));
  return { cuisine, recipes };
}

async function loadCategoryImages(): Promise<Map<string, string>> {
  try {
    const list = env.sampleData
      ? await readFixture<RawCategory[]>("categories.json")
      : (await fetchJson<{ categories: RawCategory[] }>("categories.php")).categories;
    return new Map(list.map((c) => [c.strCategory, c.strCategoryThumb ?? ""]));
  } catch {
    return new Map();
  }
}

export async function getCategories(): Promise<Category[]> {
  const [{ records }, images] = await Promise.all([getCatalog(), loadCategoryImages()]);
  const counts = new Map<string, number>();
  for (const r of records)
    if (r.summary.category) counts.set(r.summary.category, (counts.get(r.summary.category) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, slug: slugify(name), count, image: images.get(name) || undefined }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export async function getCategory(slug: string): Promise<{ category: Category; recipes: RecipeSummary[] } | null> {
  const categories = await getCategories();
  const category = categories.find((c) => c.slug === slug);
  if (!category) return null;
  const { records } = await getCatalog();
  const recipes = records
    .filter((r) => r.summary.category === category.name)
    .map((r) => r.summary)
    .sort((a, b) => a.title.localeCompare(b.title));
  return { category, recipes };
}

/** World recipes for the home page (Pakistani ones have their own row). Changes once a day, so it caches well. */
export async function getDailyPicks(count: number, date = new Date()): Promise<RecipeSummary[]> {
  const { records } = await getCatalog();
  const day = Math.floor(date.getTime() / (DAY * 1000));
  const scored = records.map((r) => {
    let h = day;
    for (const c of r.summary.id) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return { r, h: (h ^ (h >>> 16)) >>> 0 };
  });
  return scored
    .filter(({ r }) => r.summary.image && r.summary.cuisine !== LOCAL_CUISINE)
    .sort((a, b) => a.h - b.h)
    .slice(0, count)
    .map(({ r }) => r.summary);
}
