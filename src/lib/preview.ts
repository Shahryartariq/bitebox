import { isBasicIngredient, isFreeIngredient } from "./ingredients";
import type { Ingredient } from "./types";

/**
 * The recipe preview shows the main ingredients rising out of the dish, like an exploded drawing.
 * These helpers choose which ingredients to show and find a cut-out picture for each.
 */

/** The most parts the preview shows: more than this doesn't fit a phone screen. */
export const PREVIEW_PARTS = 5;

const INGREDIENT_PHOTOS = "https://www.themealdb.com/images/ingredients";

/** Words that say how an ingredient is prepared or how much of it, not what it is. */
const DESCRIBING = new Set([
  "fresh",
  "freshly",
  "chopped",
  "sliced",
  "diced",
  "minced",
  "grated",
  "crushed",
  "peeled",
  "large",
  "small",
  "medium",
  "whole",
  "ripe",
  "boneless",
  "skinless",
  "bone-in",
  "finely",
  "roughly",
  "thinly",
  "optional",
  "hot",
  "warm",
  "cold",
]);

/** "chicken, bone-in, cut into pieces" → "chicken"; "oil or ghee" → "oil". */
export function previewName(name: string): string {
  const head = (name.replace(/\([^)]*\)/g, " ").split(",")[0] ?? "").split(/\s+or\s+|\//i)[0] ?? "";
  return head.replace(/\s+/g, " ").trim();
}

/**
 * Names to try for an ingredient's picture, best first. TheMealDB has a cut-out for about a
 * thousand ingredients under their plain names ("Cardamom", "Basmati Rice"), so a longer name is
 * tried whole, then without describing words, then word by word.
 */
export function photoNames(name: string): string[] {
  const head = previewName(name)
    .toLowerCase()
    .replace(/[^a-z\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!head) return [];
  const words = head.split(" ");
  const plain = words.filter((w) => !DESCRIBING.has(w));
  const single = [...plain].filter((w) => w.length >= 3).sort((a, b) => b.length - a.length);
  const candidates = [
    head,
    plain.join(" "),
    plain.slice(-2).join(" "),
    ...single,
    // "chillies" has no picture, "chilli" does; "lemon" has none under "lemons" either way round.
    ...single.map((w) => (w.endsWith("es") ? w.slice(0, -2) : w.endsWith("s") ? w.slice(0, -1) : `${w}s`)),
  ];
  return [...new Set(candidates.filter(Boolean))].slice(0, 8);
}

export function ingredientPhoto(name: string): string {
  return `${INGREDIENT_PHOTOS}/${encodeURIComponent(name)}-Small.png`;
}

export interface PreviewPart {
  /** Where the ingredient is in the recipe's list. */
  index: number;
  name: string;
  measure: string;
  /** Picture names to try, best first. */
  photos: string[];
}

/**
 * The ingredients the preview shows, in the order they go into the pot: the first one used sits
 * lowest. Salt, water and oil are left out, because every recipe has them and they say nothing
 * about the dish.
 */
export function previewParts(ingredients: Ingredient[], perStep: number[][], max = PREVIEW_PARTS): PreviewPart[] {
  const firstUse = new Map<number, number>();
  perStep.forEach((indexes, step) => {
    for (const i of indexes) if (!firstUse.has(i)) firstUse.set(i, step);
  });
  const seen = new Set<string>();
  const main = ingredients
    .map((ing, index) => ({ ing, index }))
    .filter(({ ing }) => {
      const name = previewName(ing.name).toLowerCase();
      if (!name || seen.has(name) || isFreeIngredient(ing.name) || isBasicIngredient(ing.name)) return false;
      seen.add(name);
      return true;
    })
    .slice(0, max);
  return main
    .sort((a, b) => (firstUse.get(a.index) ?? 999) - (firstUse.get(b.index) ?? 999) || a.index - b.index)
    .map(({ ing, index }) => ({
      index,
      name: previewName(ing.name),
      measure: ing.measure,
      photos: photoNames(ing.name),
    }));
}
