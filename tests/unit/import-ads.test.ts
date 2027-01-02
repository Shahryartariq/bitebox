import type { ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import ImportPage from "@/app/import/page";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/ratelimit", () => ({ checkAiLimits: async () => ({ ok: true, remaining: 1, resetAt: 0 }) }));
vi.mock("@/lib/import/import-recipe", () => ({
  importRecipe: async () => ({ ok: true, recipe: { title: "Dal" } }),
}));

afterEach(() => vi.unstubAllEnvs());

// Google doesn't allow ads on pages that show another site's content.
it("shows no ads on a recipe imported from another site", async () => {
  vi.stubEnv("NEXT_PUBLIC_ADSENSE_SLOT_RECIPE", "1234567890");
  const page = (await ImportPage({
    searchParams: Promise.resolve({ url: "https://recipes.example/dal" }),
  })) as ReactElement<{ recipe: { title: string }; adSlot?: string }>;
  expect(page.props.recipe.title).toBe("Dal");
  expect(page.props.adSlot).toBeUndefined();
});
