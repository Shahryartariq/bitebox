import { describe, expect, it } from "vitest";
import { recipeContext, substitutePrompt } from "@/lib/ai/prompts";
import { askRequest, substituteRequest } from "@/lib/ai/schemas";
import { recipeKey } from "@/lib/client/storage";
import { pageList } from "@/components/pagination";
import { responsiveImage, unsplashAt } from "@/lib/images";
import { extractRecipe, tidyIngredient } from "@/lib/import/jsonld";
import { httpErrorMessage } from "@/lib/import/safe-fetch";
import { isBasicIngredient, pantryCovers } from "@/lib/ingredients";
import { sizedImage, toRecord, type RawMeal } from "@/lib/mealdb-map";
import { matchPantry, searchMeals } from "@/lib/search";
import { titleFromUrl, tokens } from "@/lib/text";
import type { Recipe } from "@/lib/types";

const meal = (id: string, name: string, extra: Partial<RawMeal> = {}): RawMeal => ({
  idMeal: id,
  strMeal: name,
  strCategory: "Chicken",
  strArea: null,
  strCountry: null,
  strMealThumb: `https://www.themealdb.com/images/media/meals/${id}.jpg`,
  strIngredient1: "Chicken",
  strMeasure1: "1kg",
  ...extra,
});

describe("search by cuisine word", () => {
  const records = [
    meal("1", "Butter Chicken", { strArea: "India", strCountry: "India" }),
    meal("2", "Buffalo Wings", { strArea: "United States", strCountry: "United States" }),
    meal("3", "Coq au Vin", { strArea: "France", strCountry: "France" }),
    meal("4", "Fish Pie", { strArea: "British", strCountry: "United Kingdom" }),
    meal("5", "Arroz con Pollo", { strArea: null, strCountry: "Colombia" }),
  ].map(toRecord);
  const titles = (q: string) => searchMeals(records, q).map((h) => h.recipe.title);

  it("finds a country's recipes by its adjective", () => {
    expect(titles("indian")).toEqual(["Butter Chicken"]);
    expect(titles("american")).toEqual(["Buffalo Wings"]);
    expect(titles("french")).toEqual(["Coq au Vin"]);
    expect(titles("british")).toEqual(["Fish Pie"]);
    expect(titles("english")).toEqual(["Fish Pie"]);
    expect(titles("colombian")).toEqual(["Arroz con Pollo"]);
  });
  it("still finds them by country name", () => {
    expect(titles("india")).toEqual(["Butter Chicken"]);
    expect(titles("united kingdom")).toEqual(["Fish Pie"]);
  });
  it("returns every match (the page splits them into pages)", () => {
    expect(searchMeals(records, "chicken")).toHaveLength(5);
  });
});

describe("spelling variants", () => {
  it("maps common spellings to one search word", () => {
    expect(tokens("daal")).toEqual(tokens("dal"));
    expect(tokens("dhal")).toEqual(tokens("dal"));
    expect(tokens("kabab")).toEqual(tokens("kebab"));
    expect(tokens("biriyani")).toEqual(tokens("biryani"));
  });
});

describe("pantry matching", () => {
  it("doesn't count a product as its base ingredient", () => {
    expect(pantryCovers("chicken", "chicken stock")).toBe(false);
    expect(pantryCovers("chicken", "Chicken Stock Cube")).toBe(false);
    expect(pantryCovers("garlic", "garlic powder")).toBe(false);
    expect(pantryCovers("rice", "rice vinegar")).toBe(false);
    expect(pantryCovers("rice", "Shaoxing rice wine")).toBe(false);
    expect(pantryCovers("tomato", "tomato puree")).toBe(false);
  });
  it("still covers the ingredient itself and things made from it at home", () => {
    expect(pantryCovers("chicken stock", "chicken stock")).toBe(true);
    expect(pantryCovers("garlic", "garlic paste")).toBe(true);
    expect(pantryCovers("garlic", "Garlic Clove")).toBe(true);
    expect(pantryCovers("oil", "olive oil")).toBe(true);
    expect(pantryCovers("lemon", "lemon juice")).toBe(true);
  });
  it("knows the kitchen basics", () => {
    for (const name of [
      "Salt",
      "black pepper",
      "Ground Black Pepper",
      "Olive Oil",
      "vegetable oil",
      "salt and pepper",
      "Water",
    ])
      expect(isBasicIngredient(name), name).toBe(true);
    for (const name of ["Red Pepper", "sesame oil", "Chicken", "Pepper flakes", "Garlic"])
      expect(isBasicIngredient(name), name).toBe(false);
  });
  it("leaves basics out of the shopping list", () => {
    const records = [
      meal("9", "Chicken and Rice", {
        strIngredient2: "Rice",
        strMeasure2: "1 cup",
        strIngredient3: "Salt",
        strMeasure3: "1 tsp",
        strIngredient4: "Olive Oil",
        strMeasure4: "2 tbsp",
        strIngredient5: "Onion",
        strMeasure5: "1",
      }),
    ].map(toRecord);
    const [hit] = matchPantry(records, ["chicken", "rice"]);
    expect(hit?.have).toEqual(["Chicken", "Rice"]);
    expect(hit?.missing).toEqual(["Onion"]);
  });
});

describe("importing ingredients", () => {
  const page = (json: unknown) =>
    `<html><head><script type="application/ld+json">${JSON.stringify(json)}</script></head></html>`;

  it("keeps each ingredient line whole, even with commas", () => {
    const recipe = extractRecipe(
      page({
        "@type": "Recipe",
        name: "Tikka",
        recipeIngredient: [
          "600g chicken thigh ((boneless, skinless), cut into 3cm cubes (Note 1))",
          "6 cloves garlic (, minced)",
          "1 tsp garam masala ((Note 2))",
        ],
        recipeInstructions: ["Marinate.", "Grill."],
      }),
      "https://example.com/tikka",
    );
    expect(recipe?.ingredients).toHaveLength(3);
    expect(recipe?.ingredients[0]).toEqual({
      measure: "600g",
      name: "chicken thigh ((boneless, skinless), cut into 3cm cubes (Note 1))",
    });
    expect(recipe?.ingredients[1]).toEqual({ measure: "6 cloves", name: "garlic (minced)" });
    expect(recipe?.ingredients[2]?.name).toBe("garam masala (Note 2)");
  });
  it("splits a single block of ingredients by line, not by comma", () => {
    const recipe = extractRecipe(
      page({ "@type": "Recipe", name: "Soup", recipeIngredient: "1 onion, chopped\n2 carrots, sliced" }),
      "https://example.com/soup",
    );
    expect(recipe?.ingredients.map((i) => i.name)).toEqual(["onion, chopped", "carrots, sliced"]);
  });
  it("tidies doubled brackets and stray commas", () => {
    expect(tidyIngredient("1 tsp cumin ((optional))")).toBe("1 tsp cumin (optional)");
    expect(tidyIngredient("2 tbsp ginger ( , grated )")).toBe("2 tbsp ginger (grated)");
    expect(tidyIngredient("salt ()")).toBe("salt");
  });
  it("explains blocked or missing pages in plain words", () => {
    expect(httpErrorMessage(402)).toBe("That site doesn't let other apps read its recipes.");
    expect(httpErrorMessage(403)).toBe("That site doesn't let other apps read its recipes.");
    expect(httpErrorMessage(404)).toMatch(/doesn't exist/);
    expect(httpErrorMessage(503)).toMatch(/problems/);
  });
  it("guesses a dish name from a link", () => {
    expect(titleFromUrl("https://www.allrecipes.com/recipe/16354/easy-meatloaf/")).toBe("Easy meatloaf");
    expect(titleFromUrl("https://www.simplyrecipes.com/recipes/homemade_pizza/")).toBe("Homemade pizza");
    expect(titleFromUrl("https://example.com/")).toBeUndefined();
  });
});

describe("AI context follows the cook's changes", () => {
  const recipe: Recipe = {
    source: { kind: "bitebox", id: "pk-test" },
    title: "Karahi",
    servings: "4 servings",
    tags: [],
    ingredients: [
      { measure: "1 kg", name: "chicken" },
      { measure: "1/3 cup", name: "oil or ghee" },
    ],
    steps: ["Cook."],
  };
  it("uses doubled amounts and servings", () => {
    const text = recipeContext(recipe, { scale: 2, swaps: [] });
    expect(text).toContain("Makes: 8 servings");
    expect(text).toContain("- 2 kg chicken");
    expect(text).toContain("- ⅔ cup oil or ghee");
    expect(text).toMatch(/double the original amount/);
  });
  it("lists the swaps the cook made", () => {
    const text = recipeContext(recipe, { scale: 1, swaps: [{ from: "oil or ghee", to: "⅓ cup melted butter" }] });
    expect(text).toContain("- ⅓ cup melted butter (the cook is using this instead of 1/3 cup oil or ghee)");
  });
  it("gives the swap prompt the amount the cook needs", () => {
    const text = substitutePrompt(recipe, { measure: "⅔ cup", name: "oil or ghee" }, { scale: 2, swaps: [] });
    expect(text).toContain("Amount they need: ⅔ cup");
    expect(text).toContain("- ⅔ cup oil or ghee");
  });
  it("accepts the cooking details in requests and rejects odd scales", () => {
    const base = { recipe: { kind: "bitebox", id: "pk-test" }, messages: [{ role: "user", content: "Hi" }] };
    expect(askRequest.safeParse({ ...base, cooking: { scale: 2, swaps: [] } }).success).toBe(true);
    expect(askRequest.safeParse({ ...base, cooking: { scale: 7 } }).success).toBe(false);
    expect(askRequest.safeParse(base).success).toBe(true);
    const sub = substituteRequest.safeParse({
      recipe: { kind: "bitebox", id: "pk-test" },
      ingredient: { measure: "1", name: "egg" },
      cooking: { scale: 0.5 },
    });
    expect(sub.success && sub.data.cooking).toEqual({ scale: 0.5, swaps: [] });
  });
});

describe("responsive images", () => {
  it("offers several Unsplash widths, cropped", () => {
    const img = responsiveImage("https://images.unsplash.com/photo-1?auto=format&fit=crop&w=1100&q=70", "card")!;
    expect(img.srcSet?.split(", ")).toHaveLength(3);
    const first = new URL(img.srcSet!.split(" ")[0]!);
    expect(Object.fromEntries(first.searchParams)).toMatchObject({ w: "400", h: "300", q: "60", fit: "crop" });
    expect(img.sizes).toMatch(/280px/);
    const banner = new URL(unsplashAt("https://images.unsplash.com/photo-1?w=9&h=5", 640, 1 / 3));
    expect([banner.searchParams.get("w"), banner.searchParams.get("h")]).toEqual(["640", "213"]);
    expect(new URL(unsplashAt("https://images.unsplash.com/photo-1?h=5", 640)).searchParams.has("h")).toBe(false);
  });
  it("uses TheMealDB's ready-made copies, up to the 700px original", () => {
    const img = responsiveImage("https://www.themealdb.com/images/media/meals/abc.jpg", "hero")!;
    expect(img.srcSet).toBe(
      "https://www.themealdb.com/images/media/meals/abc.jpg/large 500w, https://www.themealdb.com/images/media/meals/abc.jpg 700w",
    );
    expect(sizedImage("https://www.themealdb.com/images/media/meals/abc.jpg", "large")).toBe(
      "https://www.themealdb.com/images/media/meals/abc.jpg",
    );
    expect(sizedImage("https://www.themealdb.com/images/media/meals/abc.jpg/large", "medium")).toBe(
      "https://www.themealdb.com/images/media/meals/abc.jpg/medium",
    );
  });
  it("leaves other sites' photos alone", () => {
    expect(responsiveImage("https://cdn.example.com/a.jpg", "hero")).toEqual({ src: "https://cdn.example.com/a.jpg" });
    expect(responsiveImage(undefined, "hero")).toBeUndefined();
  });

  it("skips TheMealDB's \"/medium\" copy where it's as heavy as the original", () => {
    const photo = (name: string) =>
      responsiveImage(`https://www.themealdb.com/images/media/meals/${name}.jpg`, "card")!;
    // Uploaded 2025-12-24: /medium is 40 KB. Uploaded 2026-04-30: /medium is 126 KB and /large 46 KB.
    expect(photo("rw64di1766595573").srcSet).toContain("/medium 350w");
    expect(photo("zy4fs51777540384").srcSet).toBe(
      ["/large 500w", " 700w"]
        .map((s) => `https://www.themealdb.com/images/media/meals/zy4fs51777540384.jpg${s}`)
        .join(", "),
    );
  });
});

describe("pages", () => {
  it("shows the first, last and nearby pages", () => {
    expect(pageList(1, 3)).toEqual([1, 2, 3]);
    expect(pageList(1, 34)).toEqual([1, 2, 3, "gap", 34]);
    expect(pageList(10, 34)).toEqual([1, "gap", 8, 9, 10, 11, 12, "gap", 34]);
  });
});

describe("saved AI recipes", () => {
  it("gives two different AI recipes with the same title different keys", () => {
    const base: Recipe = {
      source: { kind: "ai", prompt: "lassi" },
      title: "Mango Lassi",
      tags: [],
      ingredients: [{ measure: "1 cup", name: "mango" }],
      steps: ["Blend."],
    };
    const other = { ...base, ingredients: [{ measure: "2 cups", name: "mango" }] };
    expect(recipeKey(base)).toMatch(/^ai:Mango Lassi:/);
    expect(recipeKey(base)).not.toBe(recipeKey(other));
    expect(recipeKey(base)).toBe(recipeKey({ ...base }));
  });
});

describe("AI answer text", () => {
  it("renders bold and italic without raw asterisks", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { createElement } = await import("react");
    const { AnswerText } = await import("@/components/answer-text");
    const html = renderToStaticMarkup(
      createElement(AnswerText, { text: "Use **⅔ cup** butter.\n\n*(Note: adds dairy.)*\n- one\n- two" }),
    );
    expect(html).toContain("<strong>⅔ cup</strong>");
    expect(html).toContain("<em>(Note: adds dairy.)</em>");
    expect(html).toContain("<li>one</li>");
    expect(html).not.toContain("*");
  });
});
