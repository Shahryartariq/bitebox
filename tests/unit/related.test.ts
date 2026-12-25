import { describe, expect, it } from "vitest";
import { getLocalCatalog } from "@/lib/mealdb";
import { relatedRecipes } from "@/lib/related";

describe("Cook this next", () => {
  const { records } = getLocalCatalog();

  it("links to every recipe of a cuisine from some other one", () => {
    const linked = new Set(records.flatMap((r) => relatedRecipes(records, r.summary).map((x) => x.id)));
    expect(linked.size).toBe(records.length);
  });

  it("suggests three others, never the recipe itself or the same one twice", () => {
    for (const { summary } of records) {
      const ids = relatedRecipes(records, summary).map((r) => r.id);
      expect(new Set(ids).size).toBe(3);
      expect(ids).not.toContain(summary.id);
    }
  });

  it("fills up with the same type of dish when a cuisine has few recipes", () => {
    const lonely = { ...records[0]!.summary, id: "x", cuisine: "Iceland" };
    const picks = relatedRecipes(records, lonely);
    expect(picks.length).toBeGreaterThan(0);
    expect(picks.every((p) => p.category === lonely.category)).toBe(true);
  });
});
