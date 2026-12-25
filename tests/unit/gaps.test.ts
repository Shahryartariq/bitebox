import { describe, expect, it } from "vitest";
import { recentTurns, type ChatMessage } from "@/lib/client/ai";
import { mentionsAmount, parseIngredientLine, scaleMeasure } from "@/lib/ingredients";
import { findUrl } from "@/lib/text";

describe("amounts written after words", () => {
  it("scales juice and zest", () => {
    expect(scaleMeasure("Juice of 1", 2)).toBe("Juice of 2");
    expect(scaleMeasure("Grated zest of 2", 0.5)).toBe("Grated zest of 1");
    expect(scaleMeasure("Zest and juice of 1/2", 2)).toBe("Zest and juice of 1");
    expect(scaleMeasure("Juice of half", 2)).toBe("Juice of half");
  });

  it("reads them from imported recipes", () => {
    expect(parseIngredientLine("Juice of 1 lemon")).toEqual({ measure: "Juice of 1", name: "lemon" });
    expect(parseIngredientLine("Juice of a lemon")).toEqual({ measure: "", name: "Juice of a lemon" });
    expect(parseIngredientLine("Chicken 1 kg")).toEqual({ measure: "1 kg", name: "Chicken" });
    expect(parseIngredientLine("Cooking oil ¼ cup")).toEqual({ measure: "¼ cup", name: "Cooking oil" });
    expect(parseIngredientLine("Salt - 1 tsp")).toEqual({ measure: "1 tsp", name: "Salt" });
    // Not amounts: a product name or a note that ends in a number.
    expect(parseIngredientLine("Type 00 flour")).toEqual({ measure: "", name: "Type 00 flour" });
    expect(parseIngredientLine("Salt to taste")).toEqual({ measure: "", name: "Salt to taste" });
  });

  it("notices amounts inside steps", () => {
    expect(mentionsAmount("Pour in 200ml of stock.")).toBe(true);
    expect(mentionsAmount("Add 1/2 cup water and stir.")).toBe(true);
    expect(mentionsAmount("Cook for 10 minutes at 180C.")).toBe(false);
    expect(mentionsAmount("Add 2 large onions.")).toBe(false);
  });
});

describe("findUrl", () => {
  it("finds a link shared together with other words", () => {
    expect(findUrl("Best karahi! https://example.com/karahi/?a=1.")).toBe("https://example.com/karahi/?a=1");
    expect(findUrl("www.example.com/karahi")).toBe("https://www.example.com/karahi");
    expect(findUrl("chicken karahi")).toBeUndefined();
  });
});

describe("recentTurns", () => {
  const turn = (role: ChatMessage["role"], content: string) => ({ role, content });

  it("sends the latest turns, starting with a question and within the server's limits", () => {
    const chat: ChatMessage[] = [];
    for (let i = 0; i < 10; i++) chat.push(turn("user", `q${i}`), turn("assistant", "a".repeat(3000)));
    chat.push(turn("user", "last"));
    const sent = recentTurns(chat);
    expect(sent.length).toBeLessThanOrEqual(9);
    expect(sent[0]!.role).toBe("user");
    expect(sent.at(-1)).toEqual(turn("user", "last"));
    expect(Math.max(...sent.map((m) => m.content.length))).toBe(1200);
  });
});
