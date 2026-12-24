import { describe, expect, it } from "vitest";
import { pantryCovers } from "@/lib/ingredients";
import { toRecord, type RawMeal } from "@/lib/mealdb-map";
import { matchPantry, searchMeals } from "@/lib/search";
import { singular, tokens } from "@/lib/text";
import { getLocalCatalog } from "@/lib/mealdb";

const meal = (id: string, name: string, ingredients: string[] = [], extra: Partial<RawMeal> = {}) =>
  toRecord({
    idMeal: id,
    strMeal: name,
    ...Object.fromEntries(ingredients.map((x, i) => [`strIngredient${i + 1}`, x])),
    ...extra,
  });

describe("singular words", () => {
  it.each([
    ["cookies", "cookie"],
    ["brownies", "brownie"],
    ["smoothies", "smoothie"],
    ["pies", "pie"],
    ["leaves", "leaf"],
    ["loaves", "loaf"],
    ["halves", "half"],
    ["quiches", "quiche"],
    ["molasses", "molasses"],
    ["berries", "berry"],
    ["tomatoes", "tomato"],
    ["radishes", "radish"],
    ["peaches", "peach"],
    ["olives", "olive"],
    ["chives", "chive"],
    ["cloves", "clove"],
    ["couscous", "couscous"],
    ["shoes", "shoe"],
  ])("%s becomes %s", (many, one) => {
    expect(singular(many)).toBe(one);
  });

  it("finds the same recipes for one and for many", () => {
    const records = [meal("1", "Peanut Butter Cookies"), meal("2", "Anzac Cookie"), meal("3", "Brownies")];
    const ids = (q: string) =>
      searchMeals(records, q)
        .map((h) => h.recipe.id)
        .sort();
    expect(ids("cookie")).toEqual(["1", "2"]);
    expect(ids("cookies")).toEqual(["1", "2"]);
    expect(ids("brownie")).toEqual(["3"]);
  });
});

describe("one list of spellings for search and the pantry", () => {
  it.each([
    ["mince", "minced beef"],
    ["beef mince", "ground beef"],
    ["keema", "minced beef"],
    ["masoor", "red lentils"],
    ["sooji", "semolina"],
    ["kheera", "cucumber"],
    ["chole", "chickpeas"],
    ["murghi", "chicken thighs"],
  ])("having %s covers %s", (item, ingredient) => {
    expect(pantryCovers(item, ingredient)).toBe(true);
  });

  it("doesn't take mince for every minced thing", () => {
    expect(pantryCovers("mince", "minced garlic")).toBe(false);
    expect(pantryCovers("mince", "ground cumin")).toBe(false);
    expect(pantryCovers("beef mince", "minced lamb")).toBe(false);
  });

  it("search knows both spellings", () => {
    expect(tokens("chilli")).toEqual(tokens("chili"));
    expect(tokens("scallions")).toEqual(tokens("scallion"));
  });
});

describe("searches in Urdu script", () => {
  it("finds the Pakistani recipes", () => {
    const { records } = getLocalCatalog();
    const titles = (q: string) => searchMeals(records, q).map((h) => h.recipe.title);
    expect(titles("بریانی")).toContain("Chicken Biryani");
    expect(titles("چکن کڑاہی")).toContain("Chicken Karahi");
    expect(titles("آلو گوشت").length).toBeGreaterThan(0);
    expect(titles("نہاری").length).toBeGreaterThan(0);
  });

  it("reads Arabic letter forms and vowel marks the same way", () => {
    expect(tokens("بِریانی")).toEqual(["biryani"]);
    expect(tokens("كباب")).toEqual(tokens("کباب"));
  });

  it("works for ingredients people have", () => {
    const { records } = getLocalCatalog();
    expect(matchPantry(records, ["چکن", "پیاز"]).length).toBeGreaterThan(0);
  });
});

describe("searches made only of filler words", () => {
  const records = [
    meal("1", "Slow Stew", [], { bbMinutes: 180 }),
    meal("2", "Fast Eggs", [], { bbMinutes: 15 }),
    meal("3", "No Time Given"),
  ];
  it("shows quick recipes for quick and easy", () => {
    expect(searchMeals(records, "quick recipes").map((h) => h.recipe.id)).toEqual(["2"]);
    expect(searchMeals(records, "easy").map((h) => h.recipe.id)).toEqual(["2"]);
  });
  it("still finds nothing for words that say nothing", () => {
    expect(searchMeals(records, "and the")).toEqual([]);
    expect(searchMeals(records, "")).toEqual([]);
  });
});
