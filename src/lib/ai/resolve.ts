import "server-only";
import { importRecipe } from "../import/import-recipe";
import { localRecipe } from "../local-recipes";
import { getRecipe } from "../mealdb";
import { hostname } from "../text";
import type { Recipe } from "../types";
import type { RecipeRef } from "./schemas";

type BrowserRecipe = Extract<RecipeRef, { kind: "ai" }>["recipe"];

function fromBrowser(recipe: BrowserRecipe, source: Recipe["source"]): Recipe {
  return {
    source,
    title: recipe.title,
    summary: recipe.summary,
    servings: recipe.servings,
    tags: [],
    ingredients: recipe.ingredients,
    steps: recipe.steps,
  };
}

/**
 * Load the recipe the cook is asking about. Database and imported recipes are loaded again on
 * the server so the browser can't put arbitrary text in the prompt; AI and pasted recipes only
 * exist in the browser, so they come from the request (already length-checked).
 */
export async function resolveRecipe(ref: RecipeRef): Promise<Recipe | null> {
  if (ref.kind === "mealdb") return getRecipe(ref.id);
  if (ref.kind === "bitebox") return localRecipe(ref.id);
  if (ref.kind === "web") {
    const result = await importRecipe(ref.url);
    if (result.ok) return result.recipe;
    // The site stopped sending the page after the cook opened the recipe. Their copy is trusted as
    // much as an AI recipe from the browser: length-checked, and the prompt treats recipe text as data.
    return ref.recipe ? fromBrowser(ref.recipe, { kind: "web", url: ref.url, site: hostname(ref.url) }) : null;
  }
  return fromBrowser(ref.recipe, { kind: "ai", prompt: ref.recipe.title });
}
