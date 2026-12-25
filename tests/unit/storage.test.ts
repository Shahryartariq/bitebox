import { beforeEach, describe, expect, it, vi } from "vitest";

/** Just enough of a browser for the storage module. */
class FakeStorage {
  data = new Map<string, string>();
  full = false;
  getItem = (k: string) => this.data.get(k) ?? null;
  setItem = (k: string, v: string) => {
    if (this.full) throw new DOMException("full", "QuotaExceededError");
    this.data.set(k, v);
  };
}

let local: FakeStorage;
let storage: typeof import("@/lib/client/storage");
let timers: typeof import("@/lib/client/timers");

beforeEach(async () => {
  local = new FakeStorage();
  const target = new EventTarget();
  vi.stubGlobal("window", Object.assign(target, { localStorage: local }));
  vi.stubGlobal("StorageEvent", class extends Event {});
  vi.resetModules();
  storage = await import("@/lib/client/storage");
  timers = await import("@/lib/client/timers");
});

const card = { key: "mealdb:1", title: "Dal", href: "/recipe/1-dal", savedAt: 1 };
const recipe = {
  source: { kind: "ai", prompt: "soup" },
  title: "Soup",
  tags: [],
  ingredients: [{ measure: "1", name: "onion" }],
  steps: ["Cook it."],
};

describe("damaged browser storage", () => {
  const keys = ["saved", "pantry", "list", "recent", "notes", "cooked", "ai", "cooking", "timers"];
  const damage = [
    "null",
    "5",
    '"text"',
    "{}",
    "[]",
    "[null]",
    "[5]",
    '[{"x":1}]',
    "{bad",
    '{"a":null}',
    '{"a":{"x":1}}',
  ];

  it.each(keys)("nothing unusable comes out of %s", (name) => {
    for (const raw of damage) {
      local.data.set(`bitebox:${name}`, raw);
      const isRecord = ["notes", "cooked", "cooking"].includes(name);
      const value = storage.read<unknown>(`bitebox:${name}`, isRecord ? {} : []);
      if (isRecord) expect(value, raw).toEqual({});
      // A number isn't an ingredient, but nothing else in these samples is usable either.
      else expect(value, raw).toEqual([]);
    }
  });

  it("keeps the good entries next to a bad one", () => {
    local.data.set("bitebox:saved", JSON.stringify([null, card, { ...card, key: 7 }]));
    expect(storage.read("bitebox:saved", [])).toEqual([card]);
    local.data.set("bitebox:notes", JSON.stringify({ a: { text: "less salt", updatedAt: 1 }, b: 5 }));
    expect(storage.read("bitebox:notes", {})).toEqual({ a: { text: "less salt", updatedAt: 1 } });
  });

  it("never links outside the site", () => {
    const bad = ["javascript:alert(1)", "https://evil.test", "//evil.test", "/\\evil.test"];
    local.data.set("bitebox:saved", JSON.stringify(bad.map((href) => ({ ...card, href }))));
    expect(storage.read("bitebox:saved", [])).toEqual([]);
  });

  it("remembers a visit and an AI recipe on top of damaged data", () => {
    for (const raw of damage) {
      local.data.set("bitebox:recent", raw);
      local.data.set("bitebox:ai", raw);
      storage.recordView({ key: "a", title: "A", href: "/recipe/a" });
      storage.keepAi("soup|", recipe as never);
      expect(storage.read<unknown[]>("bitebox:recent", [])).toHaveLength(1);
      expect(storage.findKeptAi("soup|")?.title).toBe("Soup");
    }
  });

  it("the timer clock survives damaged timers", () => {
    for (const raw of damage) {
      local.data.set("bitebox:timers", raw);
      expect(timers.tickTimers(Date.now())).toBe(false);
    }
  });
});

describe("storage that can't be used", () => {
  it("keeps changes for this visit when it's full", () => {
    local.full = true;
    storage.write("bitebox:pantry", ["rice"]);
    expect(storage.read("bitebox:pantry", [])).toEqual(["rice"]);
    expect(local.data.size).toBe(0);
  });

  it("falls back when reading is blocked", () => {
    local.getItem = () => {
      throw new Error("blocked");
    };
    expect(storage.read("bitebox:pantry", ["none"])).toEqual(["none"]);
  });
});

describe("timers", () => {
  const timer = (endsAt: number) => ({
    id: `t${endsAt}`,
    step: 1,
    seconds: 60,
    endsAt,
    done: false,
    recipe: { title: "Dal", href: "/recipe/1-dal" },
  });

  it("rings for a minute, then stops, and forgets a timer after two hours", () => {
    const now = 1_000_000_000;
    local.data.set("bitebox:timers", JSON.stringify([timer(now)]));
    expect(timers.tickTimers(now - 1)).toBe(false);
    expect(timers.tickTimers(now + 1000)).toBe(true);
    expect(storage.read<Array<{ done: boolean }>>("bitebox:timers", [])[0]?.done).toBe(true);
    expect(timers.tickTimers(now + 61_000)).toBe(false);
    timers.tickTimers(now + 2 * 60 * 60 * 1000 + 1);
    expect(storage.read("bitebox:timers", [])).toEqual([]);
  });
});
