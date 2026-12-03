import { describe, expect, it } from "vitest";
import { PAKISTANI_RECIPES } from "@/data/pakistani";
import { aisleFor, listAsText, shoppingName, shoppingText } from "@/lib/shopping";

describe("aisleFor", () => {
  it("puts karahi ingredients where a shop keeps them", () => {
    const karahi = PAKISTANI_RECIPES.find((r) => r.id === "pk-chicken-karahi")!;
    const byName = Object.fromEntries(karahi.ingredients.map((i) => [i.name, aisleFor(i.name)]));
    expect(byName).toEqual({
      "chicken, bone-in, cut into small pieces": "Meat & fish",
      "oil or ghee": "Oil, sauces & tins",
      "tomatoes, chopped": "Vegetables & fruit",
      "ginger paste": "Oil, sauces & tins",
      "garlic paste": "Oil, sauces & tins",
      salt: "Spices",
      "red chilli flakes": "Spices",
      "red chilli powder": "Spices",
      turmeric: "Spices",
      "ground coriander": "Spices",
      "cumin seeds, roasted and crushed": "Spices",
      "black pepper, crushed": "Spices",
      "garam masala": "Spices",
      "yogurt (optional)": "Dairy & eggs",
      "green chillies, slit": "Vegetables & fruit",
      "ginger, cut into thin strips": "Vegetables & fruit",
      "fresh coriander, chopped": "Vegetables & fruit",
    });
  });

  it("handles words that belong to two sections", () => {
    expect(aisleFor("red pepper")).toBe("Vegetables & fruit");
    expect(aisleFor("coconut milk")).toBe("Oil, sauces & tins");
    expect(aisleFor("butter")).toBe("Dairy & eggs");
    expect(aisleFor("baking powder")).toBe("Baking & sweet");
    expect(aisleFor("chicken stock")).toBe("Oil, sauces & tins");
    expect(aisleFor("basmati rice")).toBe("Rice, flour & grains");
    expect(aisleFor("eggs")).toBe("Dairy & eggs");
    expect(aisleFor("brown sugar")).toBe("Baking & sweet");
    expect(aisleFor("kitchen foil")).toBe("Other");
    expect(aisleFor("ground ginger")).toBe("Spices");
    expect(aisleFor("minced garlic")).toBe("Vegetables & fruit");
    expect(aisleFor("ground beef")).toBe("Meat & fish");
  });
});

describe("shopping text", () => {
  it("drops the prep from names", () => {
    expect(shoppingName("tomatoes, chopped")).toBe("tomatoes");
    expect(shoppingText("4 medium", "tomatoes, chopped")).toBe("4 medium tomatoes");
    expect(shoppingText("", "salt")).toBe("salt");
    // TheMealDB style: prep in the amount, names in Title Case.
    expect(shoppingText("8 cloves chopped", "Garlic")).toBe("8 cloves garlic");
    expect(shoppingText("5 thinly sliced", "Onion")).toBe("5 onion");
    expect(shoppingText("1 tbsp finely chopped", "Green Chilli")).toBe("1 tbsp green chilli");
  });

  it("writes a list that reads well in WhatsApp", () => {
    expect(
      listAsText([
        { text: "2 kg chicken", aisle: "Meat & fish" },
        { text: "8 tomatoes", aisle: "Vegetables & fruit" },
        { text: "1 tsp turmeric", aisle: "Spices" },
      ]),
    ).toBe(
      "Shopping list (Bitebox)\n\nVegetables & fruit\n• 8 tomatoes\n\nMeat & fish\n• 2 kg chicken\n\nSpices\n• 1 tsp turmeric",
    );
  });
});
