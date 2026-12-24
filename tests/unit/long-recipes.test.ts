import { describe, expect, it } from "vitest";
import { getLocalCatalog } from "@/lib/mealdb";
import { matchPantry, searchMeals } from "@/lib/search";

describe("long recipes", () => {
  it("indexes every ingredient, not only the first 20", () => {
    const { records } = getLocalCatalog();
    const biryani = records.find((r) => r.summary.title === "Chicken Biryani")!;
    expect(biryani.ingredients.length).toBeGreaterThan(20);
    expect(searchMeals([biryani], "saffron")).toHaveLength(1);
    expect(matchPantry([biryani], ["potato"])[0]?.have.join(" ")).toMatch(/potato/i);
  });
});
