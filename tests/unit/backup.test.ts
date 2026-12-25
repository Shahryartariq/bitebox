import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeBackup, restoreBackup } from "@/lib/client/backup";

/** One browser's storage; `openBrowser` switches to another one. */
let local: Map<string, string>;
function openBrowser(data: Record<string, unknown> = {}) {
  local = new Map(Object.entries(data).map(([k, v]) => [`bitebox:${k}`, JSON.stringify(v)]));
}
const stored = (key: string) => JSON.parse(local.get(`bitebox:${key}`) ?? "null");

beforeEach(() => {
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => local.set(k, v) },
    dispatchEvent: () => true,
  });
  vi.stubGlobal("StorageEvent", class extends Event {});
});

const card = (n: number) => ({ key: `mealdb:${n}`, title: `Dish ${n}`, href: `/recipe/${n}-dish`, savedAt: n });
const item = (id: string, done = false) => ({ id, text: `1 ${id}`, name: id, done, addedAt: 1 });
const full = {
  saved: [card(1), card(2)],
  notes: { "mealdb:1": { text: "Less salt", updatedAt: 5 } },
  cooked: { "mealdb:1": { count: 3, last: 5 } },
  list: [item("lemon"), item("rice", true)],
  pantry: ["onion"],
};

describe("backup file", () => {
  it("moves everything to an empty browser", () => {
    openBrowser(full);
    const file = makeBackup();
    openBrowser();
    expect(restoreBackup(file)).toEqual({ recipes: 2, items: 2 });
    for (const [key, value] of Object.entries(full)) expect(stored(key), key).toEqual(value);
  });

  it("changes nothing when restored into the browser it came from, however often", () => {
    openBrowser(full);
    const file = makeBackup();
    expect(restoreBackup(file)).toEqual({ recipes: 0, items: 0 });
    expect(restoreBackup(file)).toEqual({ recipes: 0, items: 0 });
    for (const [key, value] of Object.entries(full)) expect(stored(key), key).toEqual(value);
  });

  it("adds to what's there and keeps the newer note and the higher count", () => {
    openBrowser(full);
    const file = makeBackup();
    openBrowser({
      saved: [card(2), card(9)],
      notes: { "mealdb:1": { text: "More salt", updatedAt: 9 }, "mealdb:9": { text: "Good", updatedAt: 1 } },
      cooked: { "mealdb:1": { count: 1, last: 9 } },
      list: [item("milk")],
      pantry: ["rice"],
    });
    expect(restoreBackup(file)).toEqual({ recipes: 1, items: 2 });
    expect(stored("saved").map((s: { key: string }) => s.key)).toEqual(["mealdb:2", "mealdb:9", "mealdb:1"]);
    expect(stored("notes")["mealdb:1"].text).toBe("More salt");
    expect(stored("notes")["mealdb:9"].text).toBe("Good");
    expect(stored("cooked")["mealdb:1"].count).toBe(3);
    expect(stored("list").map((i: { id: string }) => i.id)).toEqual(["milk", "lemon", "rice"]);
    expect(stored("pantry")).toEqual(["rice", "onion"]);
  });

  it("never drops this browser's own list items when both lists are long", () => {
    openBrowser({ list: Array.from({ length: 200 }, (_, i) => item(`theirs-${i}`)) });
    const file = makeBackup();
    openBrowser({ list: Array.from({ length: 200 }, (_, i) => item(`mine-${i}`)) });
    expect(restoreBackup(file)).toEqual({ recipes: 0, items: 100 });
    expect(stored("list").filter((i: { id: string }) => i.id.startsWith("mine"))).toHaveLength(200);
  });

  it("refuses files that aren't a backup and changes nothing", () => {
    for (const text of ["", "hello", "null", "[]", "{}", '{"format":"bitebox-backup"}', '{"format":"x","data":{}}']) {
      openBrowser(full);
      expect(restoreBackup(text), text).toBeNull();
      expect(stored("saved")).toEqual(full.saved);
    }
  });

  it("leaves out damaged or dangerous entries", () => {
    openBrowser();
    const saved = [card(1), { ...card(2), href: "javascript:alert(1)" }, { ...card(3), href: "//evil.example" }, null];
    const data = { "bitebox:saved": saved, "bitebox:list": "x", "bitebox:theme": "dark" };
    expect(restoreBackup(JSON.stringify({ format: "bitebox-backup", version: 1, data }))).toEqual({
      recipes: 1,
      items: 0,
    });
    expect(stored("saved")).toEqual([card(1)]);
    expect(local.has("bitebox:theme")).toBe(false);
  });
});
