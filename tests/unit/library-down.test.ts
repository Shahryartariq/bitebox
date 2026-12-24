import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const cached = vi.hoisted(() => ({ revalidate: [] as unknown[] }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => unknown, _keys: unknown, options: { revalidate: number }) => {
    return () => {
      cached.revalidate.push(options.revalidate);
      return fn();
    };
  },
}));

beforeEach(() => {
  vi.resetModules();
  cached.revalidate.length = 0;
  vi.stubEnv("BITEBOX_SAMPLE_DATA", "");
  vi.stubEnv("SITE_URL", "https://bitebox.test");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("while TheMealDB is down", () => {
  it("the sitemap still lists Bitebox's own recipes, and is made again soon", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const urls = (await sitemap()).map((p) => p.url);
    expect(urls).toContain("https://bitebox.test/recipe/pk-chicken-biryani");
    expect(urls).toContain("https://bitebox.test/cuisine/pakistan");
    expect(Math.max(...(cached.revalidate as number[]))).toBeLessThanOrEqual(300);
  });

  it("the cuisines page can still be built, and is made again soon", async () => {
    const { default: Page } = await import("@/app/cuisines/page");
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("/cuisine/pakistan");
    expect(html).toMatch(/isn(&#x27;|')t answering/);
    expect(cached.revalidate).toHaveLength(1);
  });
});
