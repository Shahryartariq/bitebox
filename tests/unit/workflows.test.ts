// @vitest-environment node
import { describe, expect, it } from "vitest";
import { compactRecipe } from "@/lib/ai/compact";
import { recipeRef } from "@/lib/ai/schemas";
import { estimateMinutes } from "@/lib/cook";
import { parsePastedRecipe } from "@/lib/import/pasted";
import { toRecipe, toSummary, type RawMeal } from "@/lib/mealdb-map";
import { photoNames, previewParts } from "@/lib/preview";
import { addAmounts, combineLines } from "@/lib/shopping";
import { recipeFromLink, recipeToLink } from "@/lib/client/share-link";
import { isAiRecipe, isImportedRecipe, usablePart } from "@/lib/client/stored-shapes";
import type { Recipe } from "@/lib/types";

const chai: Recipe = {
  source: { kind: "ai", prompt: "chai" },
  title: "Doodh Patti Chai",
  servings: "2 cups",
  tags: [],
  ingredients: [
    { measure: "1 cup", name: "water" },
    { measure: "4", name: "green cardamom pods, lightly crushed" },
    { measure: "2 tsp", name: "black tea leaves, or 2 tea bags" },
    { measure: "1 1/2 cups", name: "whole milk" },
    { measure: "1 tsp", name: "salt" },
  ],
  steps: ["Boil the water with the cardamom.", "Add the tea leaves and boil for 2 minutes.", "Pour in the milk."],
};

describe("the recipe preview", () => {
  it("shows the main ingredients in the order they go in, without water and salt", () => {
    const parts = previewParts(chai.ingredients, [[0, 1], [2], [3]]);
    expect(parts.map((p) => p.name)).toEqual(["green cardamom pods", "black tea leaves", "whole milk"]);
    expect(parts[0]!.measure).toBe("4");
  });

  it("puts an ingredient used later above one used first, whatever the list order", () => {
    const parts = previewParts(chai.ingredients, [[3], [2], [1]]);
    expect(parts.map((p) => p.name)).toEqual(["whole milk", "black tea leaves", "green cardamom pods"]);
  });

  it("shows no more than five, and each only once", () => {
    const many = ["rice", "chicken", "onions", "tomatoes", "yogurt", "mint", "rice"].map((name) => ({
      measure: "1",
      name,
    }));
    const parts = previewParts(many, []);
    expect(parts).toHaveLength(5);
    expect(new Set(parts.map((p) => p.name)).size).toBe(5);
  });

  it("finds a picture name inside a longer ingredient name", () => {
    expect(photoNames("green cardamom pods, lightly crushed")).toContain("cardamom");
    expect(photoNames("black tea leaves, or 2 tea bags")).toContain("tea");
    expect(photoNames("6 green chillies")).toContain("chilli");
    expect(photoNames("oil or ghee")[0]).toBe("oil");
    expect(photoNames("")).toEqual([]);
  });
});

describe("a pasted recipe", () => {
  const text = `Masala Chai

Ingredients
- 2 cups water
- 2 tsp tea leaves
- 1 cup milk
For serving:
- sugar, to taste

Method
1. Boil the water and add the tea leaves.
2. Pour in the milk and simmer for 5 minutes.
3. Strain and serve.`;

  it("is read into a title, ingredients and steps", () => {
    const recipe = parsePastedRecipe(text)!;
    expect(recipe.source).toEqual({ kind: "pasted" });
    expect(recipe.title).toBe("Masala Chai");
    expect(recipe.ingredients).toEqual([
      { measure: "2 cups", name: "water" },
      { measure: "2 tsp", name: "tea leaves" },
      { measure: "1 cup", name: "milk" },
      { measure: "", name: "sugar, to taste" },
    ]);
    expect(recipe.steps).toEqual([
      "Boil the water and add the tea leaves.",
      "Pour in the milk and simmer for 5 minutes.",
      "Strain and serve.",
    ]);
  });

  it("is read without headings, from amounts and sentences", () => {
    const recipe = parsePastedRecipe(
      "Quick omelette\n2 eggs\n1 tbsp butter\n1 pinch salt\nBeat the eggs with the salt.\nMelt the butter and cook the eggs for 2 minutes.",
    )!;
    expect(recipe.title).toBe("Quick omelette");
    expect(recipe.ingredients).toHaveLength(3);
    expect(recipe.steps).toHaveLength(2);
  });

  it("is refused when it isn't a recipe", () => {
    expect(parsePastedRecipe("")).toBeNull();
    expect(parsePastedRecipe("Hello there\nThis is a note.\nNothing to cook.")).toBeNull();
    expect(parsePastedRecipe("Ingredients\n2 eggs\nMethod")).toBeNull();
  });

  it("counts as a recipe kept in the browser, and can be asked about", () => {
    const recipe = parsePastedRecipe(text)!;
    expect(isAiRecipe(recipe)).toBe(true);
    expect(recipeRef.safeParse({ kind: "ai", recipe: compactRecipe(recipe) }).success).toBe(true);
  });
});

describe("what goes to the AI with a question", () => {
  it("always passes the server's checks, whatever the recipe holds", () => {
    const awkward: Recipe = {
      ...chai,
      title: "x".repeat(300),
      summary: "y".repeat(900),
      ingredients: [
        { measure: "m".repeat(90), name: "  " },
        ...chai.ingredients,
        { measure: "", name: "n".repeat(300) },
      ],
      steps: ["", "   ", ...Array.from({ length: 50 }, () => "s".repeat(700))],
    };
    const compact = compactRecipe(awkward);
    expect(recipeRef.safeParse({ kind: "ai", recipe: compact }).success).toBe(true);
    expect(compact.ingredients.every((i) => i.name)).toBe(true);
    // Small enough for the 24,000 byte limit on a question.
    expect(JSON.stringify(compact).length).toBeLessThan(16_000);
  });

  it("still passes with nothing usable in it", () => {
    const empty = compactRecipe({ ...chai, ingredients: [], steps: [] });
    expect(recipeRef.safeParse({ kind: "ai", recipe: empty }).success).toBe(true);
  });

  it("can carry the browser's copy of an imported recipe", () => {
    const ref = { kind: "web", url: "https://example.com/chai", recipe: compactRecipe(chai) };
    expect(recipeRef.safeParse(ref).success).toBe(true);
    expect(recipeRef.safeParse({ kind: "web", url: "https://example.com/chai" }).success).toBe(true);
  });
});

describe("a shared recipe link", () => {
  it("carries the whole recipe and gives it back", async () => {
    const code = (await recipeToLink(chai))!;
    expect(code).toMatch(/^[zj][A-Za-z0-9_-]+$/);
    const back = (await recipeFromLink(code))!;
    expect(back.title).toBe(chai.title);
    expect(back.ingredients).toEqual(chai.ingredients);
    expect(back.steps).toEqual(chai.steps);
    expect(back.source).toEqual({ kind: "ai", prompt: "Doodh Patti Chai" });
  });

  it("keeps a pasted recipe pasted", async () => {
    const code = (await recipeToLink({ ...chai, source: { kind: "pasted" } }))!;
    expect((await recipeFromLink(code))!.source).toEqual({ kind: "pasted" });
  });

  it("gives nothing for a damaged or made-up link", async () => {
    const code = (await recipeToLink(chai))!;
    expect(await recipeFromLink(code.slice(0, 20))).toBeNull();
    expect(await recipeFromLink("")).toBeNull();
    expect(await recipeFromLink("zAAAA")).toBeNull();
    expect(await recipeFromLink(`j${Buffer.from('{"t":5,"i":[],"p":[]}').toString("base64url")}`)).toBeNull();
  });

  it("says no when the recipe is too long for a link", async () => {
    let seed = 7;
    const noise = () => {
      let out = "";
      for (let i = 0; i < 590; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        out += String.fromCharCode(97 + (seed % 26));
      }
      return out;
    };
    expect(await recipeToLink({ ...chai, steps: Array.from({ length: 30 }, noise) })).toBeNull();
  });
});

describe("the shopping list across recipes", () => {
  const item = (id: string, text: string, name: string, title?: string, done = false) => ({
    id,
    text,
    name,
    done,
    recipe: title ? { title, href: `/recipe/${title}` } : undefined,
  });

  it("adds up the same thing from two recipes", () => {
    const lines = combineLines([
      item("a", "3 large onions", "onions, thinly sliced", "Biryani"),
      item("b", "2 large onion", "onion", "Karahi"),
      item("c", "1 kg chicken", "chicken", "Karahi"),
    ]);
    expect(lines.map((l) => l.text)).toEqual(["5 large onions", "1 kg chicken"]);
    expect(lines[0]!.items.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("shows both amounts when they can't be added", () => {
    const lines = combineLines([
      item("a", "1 cup yogurt", "yogurt", "Biryani"),
      item("b", "200 g yogurt", "yogurt", "Tikka"),
    ]);
    expect(lines[0]!.text).toBe("1 cup + 200 g yogurt");
  });

  it("keeps bought things apart from things still to buy", () => {
    const lines = combineLines([
      item("a", "3 onions", "onions", "Biryani", true),
      item("b", "2 onions", "onions", "Karahi"),
    ]);
    expect(lines).toHaveLength(2);
  });

  it("adds amounts", () => {
    expect(addAmounts(["1/2 cup", "1/2 cup"])).toBe("1 cup");
    expect(addAmounts(["2", "1"])).toBe("3");
    expect(addAmounts(["1 tsp", "2 tbsp"])).toBe("1 tsp + 2 tbsp");
    expect(addAmounts(["2-3", "1"])).toBe("1 + 2-3");
  });
});

describe("how long a recipe takes", () => {
  it("is worked out from the times in the steps", () => {
    expect(estimateMinutes(["Fry for 10 minutes.", "Simmer for 20-25 minutes."], 5)).toBe(40);
    expect(estimateMinutes(["Bake for 1 hour 30 minutes."], 30)).toBe(110);
  });

  it("is left out when the steps name no times", () => {
    expect(estimateMinutes(["Mix everything.", "Serve."], 5)).toBeUndefined();
  });

  it("shows on TheMealDB recipes as an estimate, and is exact on Bitebox's own", () => {
    const meal: RawMeal = {
      idMeal: "1",
      strMeal: "Soup",
      strInstructions: "Fry the onion for 5 minutes.\r\nSimmer for 15 minutes.",
      strIngredient1: "Onion",
      strIngredient2: "Stock",
    };
    expect(toSummary(meal)).toMatchObject({ minutes: 25, minutesEstimated: true });
    expect(toRecipe(meal).totalTime).toBe("About 25 min");
    expect(toSummary({ ...meal, bbMinutes: 45 })).toMatchObject({ minutes: 45 });
    expect(toSummary({ ...meal, bbMinutes: 45 }).minutesEstimated).toBeUndefined();
    expect(toRecipe({ ...meal, strInstructions: "Mix and serve." }).totalTime).toBeUndefined();
  });
});

describe("what the browser keeps", () => {
  const imported: Recipe = { ...chai, source: { kind: "web", url: "https://example.com/chai", site: "example.com" } };
  const card = { key: "web:https://example.com/chai", title: "Chai", href: "/import?url=x", savedAt: 1 };

  it("keeps a copy of a saved imported recipe", () => {
    expect(isImportedRecipe(imported)).toBe(true);
    expect(usablePart("bitebox:saved", [{ ...card, recipe: imported }])).toHaveLength(1);
  });

  it("drops a saved recipe whose copy is damaged", () => {
    const bad = { ...imported, source: { kind: "web", url: "javascript:alert(1)", site: "x" } };
    expect(usablePart("bitebox:saved", [{ ...card, recipe: bad }])).toEqual([]);
    expect(usablePart("bitebox:saved", [{ ...card, recipe: { ...imported, steps: "no" } }])).toEqual([]);
  });

  it("keeps questions and answers, and drops damaged ones", () => {
    const good = { at: 5, messages: [{ role: "user", content: "Spicier?" }] };
    expect(
      usablePart("bitebox:chat", { a: good, b: { at: 5, messages: [{ role: "robot", content: 1 }] }, c: 4 }),
    ).toEqual({
      a: good,
    });
  });
});
