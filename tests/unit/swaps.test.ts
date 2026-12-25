import { describe, expect, it } from "vitest";
import { recipeContext } from "@/lib/ai/prompts";
import { type AppliedSwap, isLeftOut, LEFT_OUT, swapItem, swapText } from "@/lib/swaps";
import type { Recipe } from "@/lib/types";

const swap = (name: string, amount: string): AppliedSwap => ({ swap: name, amount, scale: 1 });
const chicken = { measure: "1 kg", name: "chicken" };

describe("what a swapped ingredient says", () => {
  it("names the swap once, and follows Half and Double", () => {
    expect(swapText(swap("Melted butter", "⅓ cup melted butter"), 1)).toBe("⅓ cup melted butter");
    expect(swapText(swap("Yogurt", "1 cup"), 1)).toBe("1 cup Yogurt");
    expect(swapText(swap("Yogurt", "1 cup"), 2)).toBe("2 cup Yogurt");
    expect(swapItem(swap("Yogurt", "1 cup"), chicken, 1)).toBe("1 cup Yogurt (instead of chicken)");
  });

  it.each([
    ["Leave it out", "—"],
    ["Leave out", "None"],
    ["Omit it", "0"],
    ["Skip the cream", ""],
    ["Nothing", "-"],
    ["Omit completely", "N/A"],
  ])("says plainly that the ingredient is left out: %s / %s", (name, amount) => {
    expect(isLeftOut(swap(name, amount))).toBe(true);
    expect(swapItem(swap(name, amount), chicken, 2)).toBe("Leave out the chicken");
  });

  it.each([
    ["Skimmed milk", "1 cup"],
    ["Leaves of coriander", "a handful"],
    ["Nothing but lemon juice", "2 tbsp"],
    ["Skip the cream, use yogurt", "1 cup yogurt"],
  ])("a real swap isn't taken for leaving out: %s", (name, amount) => {
    expect(isLeftOut(swap(name, amount))).toBe(false);
  });

  it("a dash isn't shown as an amount", () => {
    expect(swapText(swap("Extra garlic", "—"), 1)).toBe("Extra garlic");
  });

  it("tells the AI that the ingredient is gone", () => {
    const recipe: Recipe = {
      source: { kind: "bitebox", id: "pk-x" },
      title: "Karahi",
      tags: [],
      ingredients: [chicken],
      steps: ["Cook."],
    };
    const text = recipeContext(recipe, { scale: 1, swaps: [{ from: "chicken", to: LEFT_OUT }] });
    expect(text).toContain("- (left out by the cook: 1 kg chicken)");
    expect(text).not.toContain("instead of");
  });
});
