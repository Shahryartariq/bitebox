import { z } from "zod";

const shortText = (max: number) => z.string().trim().min(1).max(max);

export const ingredientInput = z.object({
  measure: z.string().trim().max(60),
  name: shortText(100),
});

/** A recipe sent from the browser (only for AI-made recipes, which live only in the browser). */
export const recipeInput = z.object({
  title: shortText(120),
  summary: z.string().trim().max(400).optional(),
  servings: z.string().trim().max(60).optional(),
  ingredients: z.array(ingredientInput).min(1).max(40),
  steps: z.array(shortText(600)).min(1).max(30),
});

export const recipeRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("mealdb"), id: z.string().regex(/^\d{1,9}$/) }),
  z.object({ kind: z.literal("bitebox"), id: z.string().regex(/^pk-[a-z0-9-]{2,60}$/) }),
  // `recipe` is the browser's own copy, sent only when the site no longer lets the page be read.
  z.object({ kind: z.literal("web"), url: z.string().url().max(2000), recipe: recipeInput.optional() }),
  z.object({ kind: z.literal("ai"), recipe: recipeInput }),
]);
export type RecipeRef = z.infer<typeof recipeRef>;

/**
 * What the cook has changed on the page: the amount they picked (Half, Double…) and the swaps
 * they applied. The AI uses it so its amounts match what the cook sees.
 */
export const cookingInput = z.object({
  scale: z.union([z.literal(0.5), z.literal(1), z.literal(2), z.literal(3)]).default(1),
  swaps: z
    .array(z.object({ from: shortText(160), to: shortText(160) }))
    .max(20)
    .default([]),
});
export type CookingInput = z.infer<typeof cookingInput>;

export const askRequest = z.object({
  recipe: recipeRef,
  cooking: cookingInput.optional(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: shortText(1200) }))
    .min(1)
    .max(12)
    .refine((m) => m[m.length - 1]?.role === "user", "The last message must be from the cook.")
    .refine(
      (m) => m.filter((x) => x.role === "user").every((x) => x.content.length <= 500),
      "Questions are limited to 500 characters.",
    ),
});

export const substituteRequest = z.object({
  recipe: recipeRef,
  ingredient: ingredientInput,
  cooking: cookingInput.optional(),
});

export const substituteResult = z.object({
  options: z
    .array(
      z.object({
        swap: z.string().describe("What to use instead, e.g. 'Milk + lemon juice'"),
        amount: z.string().describe("How much to use for this recipe's amount, e.g. '1 cup milk + 1 tbsp lemon juice'"),
        how: z.string().describe("How to use it in this recipe, one or two sentences"),
        effect: z.string().describe("How the taste or texture changes, one short sentence"),
        fit: z.enum(["best", "good", "in a pinch"]).describe("How well it works in this dish"),
      }),
    )
    .min(1)
    .max(4),
  skip: z.string().optional().describe("What happens if the cook leaves it out, if that's an option"),
  note: z.string().optional().describe("Allergy or food-safety note, only when relevant"),
});
export type SubstituteResult = z.infer<typeof substituteResult>;

export const recipeRequest = z.object({
  prompt: shortText(140),
  have: z.array(shortText(40)).max(20).optional(),
});

export const generatedRecipe = z.object({
  title: z.string().describe("Dish name"),
  summary: z.string().describe("One or two sentences about the dish"),
  cuisine: z.string().optional().describe("Country or cuisine, if any"),
  servings: z.string().describe("e.g. '4 servings'"),
  totalTime: z.string().describe("e.g. '45 min'"),
  ingredients: z
    .array(z.object({ measure: z.string().describe("Amount, e.g. '2 tbsp'"), name: z.string().describe("Ingredient") }))
    .min(2)
    .max(30),
  steps: z.array(z.string()).min(2).max(16).describe("Method, one action per step, no numbering"),
  tips: z.array(z.string()).max(4).describe("Short practical tips"),
});
export type GeneratedRecipe = z.infer<typeof generatedRecipe>;
