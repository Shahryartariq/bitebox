import { describe, expect, it } from "vitest";
import { parseIngredientLine, parseQuantity, scaleMeasure } from "@/lib/ingredients";

describe("doubling amounts that are written twice", () => {
  it.each([
    ["3 cups (600 g)", "6 cups (1200 g)"],
    ["½ cup (120 ml)", "1 cup (240 ml)"],
    ["8 ounces (230 grams)", "16 ounces (460 grams)"],
    ["1 1/2 cups (360 milliliters)", "3 cups (720 milliliters)"],
    ["2 teaspoons (10ml)", "4 teaspoons (20ml)"],
    ["3 rashers (100g)", "6 rashers (200g)"],
    ["1 cup (8 oz / 225 g)", "2 cup (16 oz / 450 g)"],
    ["650g/1lb 8 oz", "1300g/3lb"],
    ["1 lb 4 oz", "2lb 8 oz"],
    ["225g/1 1/2 cups", "450g/3 cups"],
    ["175g/6oz", "350g/12oz"],
    ["1 cup (225-250g)", "2 cup (450–500g)"],
  ])("%s becomes %s", (input, output) => {
    expect(scaleMeasure(input, 2)).toBe(output);
  });

  it.each([
    ["1 (400g) tin", "2 (400g) tin"],
    ["2 (460g)", "4 (460g)"],
    ["1 (12 oz.)", "2 (12 oz.)"],
    ["1 can (400g)", "2 can (400g)"],
    ["2 tins (400 g)", "4 tins (400 g)"],
    ["4 pieces (150g each)", "8 pieces (150g each)"],
    ["2 cups (packed)", "4 cups (packed)"],
  ])("keeps the size of a package: %s becomes %s", (input, output) => {
    expect(scaleMeasure(input, 2)).toBe(output);
  });

  it("halves both amounts", () => {
    expect(scaleMeasure("3 cups (600 g)", 0.5)).toBe("1½ cups (300 g)");
    expect(scaleMeasure("1 lb 8 oz", 0.5)).toBe("12 oz");
  });
});

describe("reading amounts", () => {
  it("knows a thousands separator from a decimal comma", () => {
    expect(parseQuantity("1,000 g")?.low).toBe(1000);
    expect(parseQuantity("1,5 kg")?.low).toBe(1.5);
    expect(scaleMeasure("1,000 g", 2)).toBe("2000 g");
  });

  it("reads 'and' inside a number", () => {
    expect(scaleMeasure("1 and 1/8 cup", 2)).toBe("2¼ cup");
    expect(parseIngredientLine("1 and 1/2 cups sugar")).toEqual({ measure: "1 and 1/2 cups", name: "sugar" });
  });

  it("scales after 'about'", () => {
    expect(scaleMeasure("About 1/2 cup", 2)).toBe("About 1 cup");
    expect(scaleMeasure("approx. 200g", 3)).toBe("approx. 600g");
  });

  it("keeps a second amount with the first in imported recipes, so both scale", () => {
    expect(parseIngredientLine("3 cups (600 g) plain flour")).toEqual({
      measure: "3 cups (600 g)",
      name: "plain flour",
    });
    expect(parseIngredientLine("2 cups (packed) spinach").measure).toBe("2 cups");
  });

  it("copes with division by zero, huge numbers and nothing at all", () => {
    expect(scaleMeasure("1/0 cup", 2)).toBe("1/0 cup");
    expect(scaleMeasure("", 2)).toBe("");
    expect(scaleMeasure("99999999 g", 3)).toBe("299999997 g");
  });
});
