import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";

const HOUR = 60 * 60 * 1000;
const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

type Load = typeof import("@/lib/mealdb");
let db: Load;
let fetchMock: Mock<(url: string) => Promise<Response>>;
let titles: (letter: string) => string[];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T08:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("BITEBOX_SAMPLE_DATA", "");
  titles = (letter) => (letter === "a" ? ["Apple pie"] : []);
  fetchMock = vi.fn(async (url: string) => {
    const letter = new URL(url).searchParams.get("f") ?? "";
    const meals = titles(letter).map((strMeal, i) => ({
      idMeal: String(1000 + i),
      strMeal,
      strMealThumb: "https://x/y.jpg",
    }));
    return reply({ meals: meals.length ? meals : null });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  db = await import("@/lib/mealdb");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const names = async () =>
  (await db.getCatalog()).records.map((r) => r.summary.title).filter((t) => /pie|cake/i.test(t));

describe("loading the recipe library", () => {
  it("loads once for visitors who arrive together", async () => {
    await Promise.all([db.getCatalog(), db.getCatalog(), db.getCatalog()]);
    expect(fetchMock).toHaveBeenCalledTimes(36);
  });

  it("after an hour, answers at once with what it has while one reload runs", async () => {
    expect(await names()).toEqual(["Apple pie"]);
    titles = (letter) => (letter === "a" ? ["Apple cake"] : []);
    vi.setSystemTime(Date.now() + HOUR + 1000);
    // Three visitors at once: nobody waits for the new library, and it's only fetched once more.
    expect(await Promise.all([names(), names(), names()])).toEqual([["Apple pie"], ["Apple pie"], ["Apple pie"]]);
    await vi.waitFor(async () => expect(await names()).toEqual(["Apple cake"]));
    expect(fetchMock).toHaveBeenCalledTimes(72);
  });

  it("keeps the recipes it has when a reload fails, and tries again after five minutes", async () => {
    await names();
    fetchMock.mockRejectedValue(new Error("down"));
    vi.setSystemTime(Date.now() + HOUR + 1000);
    expect(await names()).toEqual(["Apple pie"]);
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    const calls = fetchMock.mock.calls.length;
    expect(await names()).toEqual(["Apple pie"]);
    expect(fetchMock.mock.calls.length).toBe(calls);
    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    await names();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
  });

  it("doesn't replace a complete library with one that has gaps", async () => {
    await names();
    const working = fetchMock.getMockImplementation()!;
    titles = (letter) => (letter === "c" ? ["Carrot cake"] : []);
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith("f=a")) throw new Error("timeout");
      return working(url);
    });
    vi.setSystemTime(Date.now() + HOUR + 1000);
    await names();
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    expect(await names()).toEqual(["Apple pie"]);
  });

  it("fails when nothing was ever loaded, and works again once the library is back", async () => {
    const working = fetchMock.getMockImplementation()!;
    fetchMock.mockRejectedValue(new Error("down"));
    await expect(db.getCatalog()).rejects.toThrow(/unavailable/);
    fetchMock.mockImplementation(working);
    expect(await names()).toEqual(["Apple pie"]);
  });
});

describe("today's picks", () => {
  beforeEach(() => {
    titles = (letter) => (letter === "a" ? Array.from({ length: 60 }, (_, i) => `Apple pie ${i}`) : []);
  });

  it("always has the number of world recipes the page asks for", async () => {
    for (let day = 0; day < 120; day++) {
      const picks = await db.getDailyPicks(8, new Date(Date.UTC(2026, 0, 1 + day)));
      expect(picks).toHaveLength(8);
      expect(picks.some((p) => p.cuisine === "Pakistan")).toBe(false);
    }
  });

  it("stays the same all day and changes the next", async () => {
    const ids = async (iso: string) => (await db.getDailyPicks(8, new Date(iso))).map((p) => p.id).join();
    expect(await ids("2026-12-24T01:00:00Z")).toBe(await ids("2026-12-24T22:00:00Z"));
    expect(await ids("2026-12-24T01:00:00Z")).not.toBe(await ids("2026-12-25T01:00:00Z"));
  });
});
