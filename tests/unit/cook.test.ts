import { describe, expect, it } from "vitest";
import { PAKISTANI_RECIPES } from "@/data/pakistani";
import { findTimers, formatClock, formatSpan, ingredientsForSteps } from "@/lib/cook";
import type { Ingredient } from "@/lib/types";

const karahi = PAKISTANI_RECIPES.find((r) => r.id === "pk-chicken-karahi")!;

function namesPerStep(steps: string[], ingredients: Ingredient[]): string[][] {
  return ingredientsForSteps(steps, ingredients).map((ids) => ids.map((i) => ingredients[i]!.name));
}

describe("ingredientsForSteps", () => {
  const perStep = namesPerStep(karahi.steps, karahi.ingredients);

  it("finds what each karahi step uses", () => {
    expect(perStep[0]).toEqual(["chicken, bone-in, cut into small pieces", "oil or ghee"]);
    expect(perStep[1]).toEqual(["ginger paste", "garlic paste"]);
    expect(perStep[2]).toEqual([
      "tomatoes, chopped",
      "salt",
      "red chilli flakes",
      "red chilli powder",
      "turmeric",
      "ground coriander",
    ]);
    expect(perStep[4]).toEqual(["yogurt (optional)"]);
  });

  it("tells close ingredients apart", () => {
    // "chilli flakes" isn't the green chillies; "the coriander" at the end is the fresh one.
    expect(perStep[2]).not.toContain("green chillies, slit");
    expect(perStep[5]).toEqual([
      "cumin seeds, roasted and crushed",
      "black pepper, crushed",
      "garam masala",
      "green chillies, slit",
      "ginger, cut into thin strips",
      "fresh coriander, chopped",
    ]);
    // The oil separating from the masala doesn't mean garam masala.
    expect(perStep[3]).not.toContain("garam masala");
  });

  it("works on short TheMealDB-style names", () => {
    const ingredients: Ingredient[] = [
      { measure: "3/4 cup", name: "soy sauce" },
      { measure: "1/4 cup", name: "brown sugar" },
      { measure: "1/2 tsp", name: "ground ginger" },
      { measure: "2", name: "chicken breasts" },
      { measure: "1 clove", name: "minced garlic" },
    ];
    const steps = [
      "Mix the soy sauce, sugar, ginger and garlic in a pan.",
      "Lay the chicken in a dish and pour over the sauce.",
    ];
    expect(namesPerStep(steps, ingredients)).toEqual([
      ["soy sauce", "brown sugar", "ground ginger", "minced garlic"],
      ["chicken breasts"],
    ]);
  });
});

it("matches words written apart in the step", () => {
  const ingredients: Ingredient[] = [
    { measure: "1 tbsp", name: "cornstarch" },
    { measure: "1/2 cup", name: "water" },
  ];
  expect(namesPerStep(["Stir together the corn starch and 2 tablespoons of water."], ingredients)).toEqual([
    ["cornstarch", "water"],
  ]);
});

describe("findTimers", () => {
  it("reads ranges and single times", () => {
    expect(findTimers(karahi.steps[0]!)).toEqual([{ label: "6–8 minutes", seconds: 360 }]);
    expect(findTimers(karahi.steps[1]!)).toEqual([{ label: "1 minute", seconds: 60 }]);
    expect(findTimers(karahi.steps[4]!)).toEqual([{ label: "2 more minutes", seconds: 120 }]);
  });

  it("reads hours, words and fractions", () => {
    expect(findTimers("Bake for 1 hour 30 minutes.")).toEqual([{ label: "1 hour 30 minutes", seconds: 5400 }]);
    expect(findTimers("Simmer for half an hour, then rest for ten minutes.")).toEqual([
      { label: "half an hour", seconds: 1800 },
      { label: "ten minutes", seconds: 600 },
    ]);
    expect(findTimers("Roast for 1 1/2 hours")).toEqual([{ label: "1 1/2 hours", seconds: 5400 }]);
    expect(findTimers("Cook 2-3 mins a side")).toEqual([{ label: "2-3 mins", seconds: 120 }]);
    expect(findTimers("Leave for an hour.")).toEqual([{ label: "an hour", seconds: 3600 }]);
  });

  it("ignores things that aren't timers", () => {
    expect(findTimers("Heat the oven to 200C and cook until done.")).toEqual([]);
    expect(findTimers("Stir for a few minutes.")).toEqual([]);
    expect(findTimers("Marinate for 48 hours.")).toEqual([]);
  });
});

describe("clock text", () => {
  it("formats countdowns and spans", () => {
    expect(formatClock(75)).toBe("1:15");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(0.2)).toBe("0:01");
    expect(formatSpan(480)).toBe("8 min");
    expect(formatSpan(90)).toBe("1 min 30 sec");
    expect(formatSpan(5400)).toBe("1 hr 30 min");
  });
});
