import type { Recipe } from "../types";

/** How much method text goes to the AI. The prompt keeps about 6,000 characters of a recipe anyway. */
const STEP_BUDGET = 9000;

/**
 * A recipe small enough to send with a question, inside the limits the server checks: no empty
 * names or steps, nothing too long, and the method cut where the budget runs out.
 * (No zod here, to keep it out of the browser bundle.)
 */
export function compactRecipe(recipe: Recipe) {
  const steps: string[] = [];
  let used = 0;
  for (const raw of recipe.steps) {
    const step = raw.trim().slice(0, 600).trim();
    if (!step) continue;
    if (steps.length >= 30 || used + step.length > STEP_BUDGET) break;
    steps.push(step);
    used += step.length;
  }
  const ingredients = recipe.ingredients
    .map((i) => ({ measure: i.measure.trim().slice(0, 60).trim(), name: i.name.trim().slice(0, 100).trim() }))
    .filter((i) => i.name)
    .slice(0, 40);
  return {
    title: recipe.title.trim().slice(0, 120).trim() || "Recipe",
    summary: recipe.summary?.trim().slice(0, 400).trim() || undefined,
    servings: recipe.servings?.trim().slice(0, 60).trim() || undefined,
    ingredients: ingredients.length
      ? ingredients
      : [{ measure: "", name: recipe.title.trim().slice(0, 100) || "Recipe" }],
    steps: steps.length ? steps : ["See the recipe."],
  };
}
