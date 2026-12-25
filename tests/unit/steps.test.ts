import { describe, expect, it } from "vitest";
import { splitSteps } from "@/lib/ingredients";

describe("steps that aren't steps", () => {
  it("drops lines that are only a number", () => {
    expect(splitSteps("1\r\nHeat the oil.\r\n2\r\nAdd the eggs.\r\n3\r\nServe.")).toEqual([
      "Heat the oil.",
      "Add the eggs.",
      "Serve.",
    ]);
  });

  it("drops empty checkboxes and the checkbox in front of a step", () => {
    expect(splitSteps("▢\nWarm the milk.\n▢ Whisk in the sugar.\n☐ Chill.")).toEqual([
      "Warm the milk.",
      "Whisk in the sugar.",
      "Chill.",
    ]);
  });

  it("drops lines made of invisible characters", () => {
    expect(splitSteps("Mix the corn.\n\u200b\n\ufeff \nFry until golden.")).toEqual([
      "Mix the corn.",
      "Fry until golden.",
    ]);
  });

  it("keeps a step that starts with an amount or a time", () => {
    expect(splitSteps("Heat the oven.\n30 minutes before serving, take it out.\n2 eggs go in last.")).toEqual([
      "Heat the oven.",
      "30 minutes before serving, take it out.",
      "2 eggs go in last.",
    ]);
  });
});

describe("headings inside a method", () => {
  it("puts a heading in front of the step it belongs to", () => {
    expect(splitSteps("For the sauce:\nMelt the butter.\nServing:\nPour it over the fish.")).toEqual([
      "For the sauce: Melt the butter.",
      "Serving: Pour it over the fish.",
    ]);
  });

  it("knows common headings without a colon, in any case", () => {
    expect(splitSteps("PREPARATION\nChop the onion.\nCooking\nFry it.\nNotes\nIt keeps for two days.")).toEqual([
      "Preparation: Chop the onion.",
      "Cooking: Fry it.",
      "Notes: It keeps for two days.",
    ]);
  });

  it("drops a heading with nothing after it", () => {
    expect(splitSteps("Fry the onion.\nEquipment:")).toEqual(["Fry the onion."]);
  });

  it("keeps short real steps", () => {
    expect(splitSteps("Fry the onion.\nServe warm.\nEnjoy!\nServe")).toEqual([
      "Fry the onion.",
      "Serve warm.",
      "Enjoy!",
      "Serve",
    ]);
  });
});
