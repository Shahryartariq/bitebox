import { describe, expect, it } from "vitest";
import { pantryCovers } from "@/lib/ingredients";
import { toRawMeal } from "@/lib/local-recipes";
import { toSummary } from "@/lib/mealdb-map";
import { aisleFor } from "@/lib/shopping";
import { formatMinutes, tokens } from "@/lib/text";
import { PAKISTANI_RECIPES } from "@/data/pakistani";

describe("Roman Urdu words", () => {
  it("search reads them as the English ingredient", () => {
    expect(tokens("aloo gosht")).toEqual(["potato", "gosht"]);
    expect(tokens("hari mirch")).toEqual(["hari", "chilli"]);
    expect(tokens("green chillies")).toEqual(["green", "chilli"]);
    expect(tokens("anday")).toEqual(["egg"]);
    expect(tokens("palak paneer")).toEqual(["spinach", "paneer"]);
  });

  it("'Use what I have' understands them", () => {
    expect(pantryCovers("tamatar", "tomatoes, chopped")).toBe(true);
    expect(pantryCovers("anda", "eggs")).toBe(true);
    expect(pantryCovers("pyaz", "red onion")).toBe(true);
    expect(pantryCovers("haldi", "turmeric")).toBe(true);
    expect(pantryCovers("dhaniya", "fresh coriander, chopped")).toBe(true);
    expect(pantryCovers("chawal", "basmati rice")).toBe(true);
  });

  it("the shopping list files them in the right section", () => {
    expect(aisleFor("2 kg aloo")).toBe("Vegetables & fruit");
    expect(aisleFor("1 dozen anday")).toBe("Dairy & eggs");
    expect(aisleFor("haldi")).toBe("Spices");
  });
});

describe("cooking time on cards", () => {
  it("Bitebox recipes carry their time into search results", () => {
    const karahi = PAKISTANI_RECIPES.find((r) => r.id === "pk-chicken-karahi")!;
    expect(toSummary(toRawMeal(karahi)).minutes).toBe(45);
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(270)).toBe("4 hr 30 min");
  });
});
