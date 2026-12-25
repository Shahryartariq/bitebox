import { pantryMatcher } from "./ingredients";
import type { MealRecord } from "./mealdb-map";
import { KNOWN_SPELLINGS, normalize, tokens, wantsQuick } from "./text";
import type { RecipeSummary } from "./types";

/** The most ingredients a "what I have" list holds. */
export const PANTRY_MAX = 20;

export interface SearchHit {
  recipe: RecipeSummary;
  score: number;
}

/** Recipes that take up to half an hour, fastest first. */
function quickMeals(records: MealRecord[], limit: number): SearchHit[] {
  return records
    .filter((r) => r.summary.minutes && r.summary.minutes <= 30)
    .sort((a, b) => a.summary.minutes! - b.summary.minutes!)
    .slice(0, limit)
    .map((r) => ({ recipe: r.summary, score: 0 }));
}

/**
 * Rank meals for a free-text query. Name matches beat ingredient matches, which beat
 * cuisine/category/tag matches. Every query word must match somewhere.
 */
export function searchMeals(records: MealRecord[], query: string, limit = Infinity): SearchHit[] {
  const words = tokens(query);
  const phrase = normalize(query);
  if (!words.length) return wantsQuick(query) ? quickMeals(records, limit) : [];

  const hits: SearchHit[] = [];
  for (const record of records) {
    let score = 0;
    let matchedAll = true;
    for (const word of words) {
      const inName = record.nameWords.some((w) => w === word || (word.length >= 4 && w.startsWith(word)));
      const inIngredients = record.ingredientWords.includes(word);
      const inOther = record.otherWords.includes(word);
      if (inName) score += 10;
      else if (inIngredients) score += 4;
      else if (inOther) score += 3;
      else {
        matchedAll = false;
        break;
      }
    }
    if (!matchedAll) continue;
    if (record.normalizedName === phrase) score += 30;
    else if (record.normalizedName.includes(phrase)) score += 12;
    if (record.normalizedName.startsWith(phrase)) score += 4;
    hits.push({ recipe: record.summary, score });
  }

  return hits.sort((a, b) => b.score - a.score || a.recipe.title.localeCompare(b.recipe.title)).slice(0, limit);
}

/**
 * How many typing slips apart two words are (wrong, missing, extra or swapped letters).
 * Gives up early and returns max + 1 when they're further apart than `max`.
 */
export function typoDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
    }
    if (Math.min(...row) > max) return max + 1;
    before = prev;
    prev = row;
  }
  return prev[b.length]!;
}

interface Vocabulary {
  /** Words as people type them, with how often recipes use them. */
  typed: Map<string, number>;
  /** The same words the way search stores them. */
  indexed: Set<string>;
}

const vocabularies = new WeakMap<MealRecord[], Vocabulary>();

function vocabularyFor(records: MealRecord[]): Vocabulary {
  const cached = vocabularies.get(records);
  if (cached) return cached;
  const typed = new Map<string, number>(KNOWN_SPELLINGS.map((w) => [w, 1]));
  const indexed = new Set<string>();
  for (const r of records) {
    // A dish name is a likelier target than an ingredient, so it counts for more.
    for (const w of r.normalizedName.split(" ")) typed.set(w, (typed.get(w) ?? 0) + 3);
    for (const w of normalize(r.ingredients.join(" ")).split(" ")) typed.set(w, (typed.get(w) ?? 0) + 1);
    for (const w of r.otherWords) typed.set(w, (typed.get(w) ?? 0) + 1);
    for (const list of [r.nameWords, r.ingredientWords, r.otherWords]) for (const w of list) indexed.add(w);
  }
  const vocabulary = { typed, indexed };
  vocabularies.set(records, vocabulary);
  return vocabulary;
}

/**
 * The query with misspelled words fixed ("chiken biryanni" → "chicken biryani"), or undefined when
 * every word is known or nothing is close enough. Short words are left alone: "chai" isn't "chia".
 */
export function correctQuery(records: MealRecord[], query: string): string | undefined {
  const { typed, indexed } = vocabularyFor(records);
  let changed = false;
  const words = normalize(query)
    .split(" ")
    .map((word) => {
      if (word.length < 5 || /\d/.test(word) || typed.has(word)) return word;
      if (tokens(word).every((t) => indexed.has(t))) return word;
      const max = word.length >= 8 ? 2 : 1;
      let best: { word: string; distance: number; uses: number } | undefined;
      for (const [candidate, uses] of typed) {
        // People rarely get the first letter wrong, and requiring it avoids silly matches.
        if (candidate.length < 4 || candidate[0] !== word[0]) continue;
        const distance = typoDistance(word, candidate, max);
        if (distance > max) continue;
        if (!best || distance < best.distance || (distance === best.distance && uses > best.uses))
          best = { word: candidate, distance, uses };
      }
      if (!best) return word;
      changed = true;
      return best.word;
    });
  return changed ? words.join(" ") : undefined;
}

/** Search, and when nothing matches, try again with the spelling fixed. */
export function searchWithSpelling(records: MealRecord[], query: string): { hits: SearchHit[]; corrected?: string } {
  const hits = searchMeals(records, query);
  if (hits.length) return { hits };
  const corrected = correctQuery(records, query);
  if (!corrected) return { hits };
  const again = searchMeals(records, corrected);
  return again.length ? { hits: again, corrected } : { hits };
}

export interface PantryHit {
  recipe: RecipeSummary;
  have: string[];
  missing: string[];
}

/**
 * "What can I cook with what I have": rank meals by how many of the pantry items they use,
 * then by how few other ingredients are missing.
 */
export function matchPantry(records: MealRecord[], pantry: string[], limit = Infinity): PantryHit[] {
  const items = [...new Set(pantry.map((p) => p.trim()).filter(Boolean))];
  if (!items.length) return [];

  const matchers = items.map(pantryMatcher);
  const hits: Array<PantryHit & { used: number }> = [];
  for (const record of records) {
    const used = matchers.filter((covers) => record.pantry.some(covers)).length;
    if (!used) continue;
    const have: string[] = [];
    const missing: string[] = [];
    for (const ingredient of record.pantry) {
      if (ingredient.assumed) continue;
      if (matchers.some((covers) => covers(ingredient))) have.push(ingredient.name);
      else missing.push(ingredient.name);
    }
    hits.push({ recipe: record.summary, have, missing, used });
  }

  return hits
    .sort(
      (a, b) => b.used - a.used || a.missing.length - b.missing.length || a.recipe.title.localeCompare(b.recipe.title),
    )
    .slice(0, limit)
    .map(({ recipe, have, missing }) => ({ recipe, have, missing }));
}

/** Split "chicken, rice and onion" into ["chicken", "rice", "onion"]. */
export function parsePantryInput(input: string): string[] {
  return input
    .split(/[,;،؛\n+]|\band\b|\sاور\s/i)
    .map((s) => s.replace(/\s+/g, " ").trim().toLowerCase())
    .filter((s) => s.length > 1 && s.length <= 40)
    .slice(0, PANTRY_MAX);
}
