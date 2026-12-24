import type { MealRecord } from "./mealdb-map";
import type { RecipeSummary } from "./types";

/**
 * What to cook after this one: the next recipes of the same cuisine, then of the same type. It
 * starts after the recipe itself and wraps around, so every recipe is suggested somewhere.
 */
export function relatedRecipes(
  records: MealRecord[],
  recipe: Pick<RecipeSummary, "id" | "cuisine" | "category">,
  limit = 3,
): RecipeSummary[] {
  const at = records.findIndex((r) => r.summary.id === recipe.id);
  const others = [...records.slice(at + 1), ...records.slice(0, Math.max(at, 0))].map((r) => r.summary);
  const sameCuisine = others.filter((r) => recipe.cuisine && r.cuisine === recipe.cuisine);
  const sameCategory = others.filter(
    (r) => recipe.category && r.category === recipe.category && r.cuisine !== recipe.cuisine,
  );
  return [...sameCuisine, ...sameCategory].slice(0, limit);
}
