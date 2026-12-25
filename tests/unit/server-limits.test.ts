import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { isSameOrigin, limitResponse, readBody } from "@/lib/api";
import { checkAiLimits, LIMITS, MemoryStore, rateLimit, visitorKey } from "@/lib/ratelimit";

const db = vi.hoisted(() => ({
  queries: [] as Array<{ text: string; values: unknown[] }>,
  answer: (() => Promise.resolve([])) as (text: string) => Promise<unknown[]>,
}));
vi.mock("@neondatabase/serverless", () => ({
  neon:
    () =>
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join("?");
      db.queries.push({ text, values });
      return db.answer(text);
    },
}));

const visitor = (ip: string) => new Headers({ "x-real-ip": ip });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T10:00:00Z") });
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("BITEBOX_SAMPLE_DATA", "");
  db.queries.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("limits per visitor", () => {
  it("allows the set number, then refuses until the window ends", async () => {
    const hit = () => rateLimit("a", 2, 60);
    expect([(await hit()).ok, (await hit()).ok, (await hit()).ok]).toEqual([true, true, false]);
    vi.setSystemTime(Date.now() + 59_000);
    expect((await hit()).ok).toBe(false);
    vi.setSystemTime(Date.now() + 2_000);
    expect(await hit()).toMatchObject({ ok: true, remaining: 1 });
  });

  it("counts requests that arrive together", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => rateLimit("together", 4, 60)));
    expect(results.filter((r) => r.ok)).toHaveLength(4);
  });

  it("counts each visitor and each kind of request apart", async () => {
    for (let i = 0; i < LIMITS.recipe.max; i++)
      expect((await checkAiLimits(visitor("1.1.1.1"), "recipe")).ok).toBe(true);
    expect(await checkAiLimits(visitor("1.1.1.1"), "recipe")).toMatchObject({ ok: false, reason: "visitor" });
    expect((await checkAiLimits(visitor("1.1.1.1"), "ask")).ok).toBe(true);
    expect((await checkAiLimits(visitor("2.2.2.2"), "recipe")).ok).toBe(true);
  });

  it("stops everyone when the day's AI budget is used up, but not imports", async () => {
    vi.setSystemTime(new Date("2027-01-05T10:00:00Z"));
    vi.stubEnv("AI_DAILY_LIMIT", "1");
    expect((await checkAiLimits(visitor("3.3.3.3"), "ask")).ok).toBe(true);
    expect(await checkAiLimits(visitor("4.4.4.4"), "ask")).toMatchObject({ ok: false, reason: "daily" });
    expect((await checkAiLimits(visitor("4.4.4.4"), "import")).ok).toBe(true);
  });

  it("never keeps the address itself", () => {
    const key = visitorKey(visitor("203.0.113.9"));
    expect(key).not.toContain("203");
    expect(key).toBe(visitorKey(visitor("203.0.113.9")));
    expect(key).not.toBe(visitorKey(visitor("203.0.113.8")));
  });

  it("doesn't grow without end when many visitors come in one window", async () => {
    const store = new MemoryStore(100);
    await store.hit("regular", 600);
    for (let i = 0; i < 1000; i++) {
      await store.hit(`v${i}`, 600);
      if (i % 20 === 0) await store.hit("regular", 600);
    }
    expect(store.size).toBeLessThanOrEqual(100);
    // Someone who keeps asking isn't forgotten to make room.
    expect((await store.hit("regular", 600)).count).toBe(52);
  });
});

describe("limits kept in Postgres", () => {
  beforeEach(() => vi.stubEnv("DATABASE_URL", "postgres://test"));

  it("uses the shared count, and passes values as parameters", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    db.answer = async (text) => (text.includes("INSERT") ? [{ count: "3", reset_at: "2026-12-24T10:05:00Z" }] : []);
    expect(await rateLimit("k'; DROP", 2, 300)).toEqual({
      ok: false,
      remaining: 0,
      resetAt: Date.parse("2026-12-24T10:05:00Z"),
    });
    const insert = db.queries.find((q) => q.text.includes("INSERT"))!;
    expect(insert.values).toEqual(["k'; DROP", 300]);
    expect(insert.text).not.toContain("DROP");
  });

  it("falls back to this server's own count when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.answer = () => Promise.reject(new Error("down"));
    const results = [];
    for (let i = 0; i < 3; i++) results.push((await rateLimit("fallback", 2, 60)).ok);
    expect(results).toEqual([true, true, false]);
  });
});

describe("reading a request", () => {
  const schema = z.object({ text: z.string().min(1, "Type something.") });
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
    new Request("https://bitebox.test/api", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  const status = async (request: Request, max?: number) => {
    const result = await readBody(request, schema, max);
    return result.ok ? 200 : result.response.status;
  };

  it("accepts good input and explains bad input", async () => {
    expect(await readBody(post('{"text":"نمک"}'), schema)).toEqual({ ok: true, data: { text: "نمک" } });
    expect(await status(post("{nope"))).toBe(400);
    expect(await status(post(null))).toBe(400);
    expect(await status(post("null"))).toBe(400);
    const empty = await readBody(post('{"text":""}'), schema);
    expect(!empty.ok && (await empty.response.json())).toEqual({ error: "Type something." });
  });

  it("counts bytes, not letters", async () => {
    const urdu = JSON.stringify({ text: "ن".repeat(60) }); // 71 characters, 131 bytes
    expect(await status(post(urdu), 100)).toBe(413);
    expect(await status(post(urdu), 131)).toBe(200);
  });

  it("stops reading at the limit when the size isn't stated", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1000;
        if (sent > 1_000_000) c.close();
        else c.enqueue(new Uint8Array(1000).fill(32));
      },
    });
    expect(await status(post(endless), 5000)).toBe(413);
    expect(sent).toBeLessThan(20_000);
  });

  it("refuses other websites", async () => {
    const from = (origin: string) => post('{"text":"a"}', { origin, host: "bitebox.test" });
    expect(await status(from("https://bitebox.test"))).toBe(200);
    expect(await status(from("https://evil.test"))).toBe(403);
    expect(await status(from("null"))).toBe(403);
    expect(
      isSameOrigin(post("", { origin: "https://bitebox.test", "x-forwarded-host": "bitebox.test", host: "10.0.0.1" })),
    ).toBe(true);
  });
});

describe("too many requests", () => {
  const message = async (seconds: number, reason?: "daily") => {
    const res = limitResponse({ ok: false, remaining: 0, resetAt: Date.now() + seconds * 1000, reason });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(seconds));
    return ((await res.json()) as { error: string }).error;
  };
  it("says when to come back", async () => {
    expect(await message(40)).toContain("40 seconds");
    expect(await message(1)).toContain("1 second.");
    expect(await message(300)).toContain("5 minutes");
    expect(await message(3000, "daily")).toContain("tomorrow");
  });
});
