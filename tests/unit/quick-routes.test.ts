import { APICallError } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as writeRecipe } from "@/app/api/ai/recipe/route";
import { POST as substitute } from "@/app/api/ai/substitute/route";

type Call = { model: string; prompt: string; providerOptions?: unknown };
const ai = vi.hoisted(() => ({ answers: [] as unknown[], calls: [] as unknown[] }));

// Stands in for Google: each answer is an object to return or an error to throw.
vi.mock("ai", async (original) => ({
  ...(await original<typeof import("ai")>()),
  generateText: async (options: Call) => {
    ai.calls.push(options);
    const answer = ai.answers.shift();
    if (answer instanceof Error) throw answer;
    return { output: answer };
  },
}));
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => (id: string) => id }));

const calls = ai.calls as Call[];
const apiError = (statusCode: number) =>
  new APICallError({ message: "no", url: "https://x", requestBodyValues: {}, statusCode });
const timeout = () => new DOMException("too slow", "TimeoutError");

let visitor = 0;
function post(handler: (r: Request) => Promise<Response>, body: unknown, ip = `198.51.100.${++visitor}`) {
  const headers = { "x-real-ip": ip };
  return handler(new Request("http://localhost/api", { method: "POST", headers, body: JSON.stringify(body) }));
}

const swapBody = {
  recipe: { kind: "bitebox", id: "pk-chicken-karahi" },
  ingredient: { measure: "4 tbsp", name: "oil" },
};
const swaps = { options: [{ swap: "Ghee", amount: "4 tbsp", how: "Melt it.", effect: "Richer.", fit: "best" }] };
const dish = {
  title: "Soup",
  summary: "Warm.",
  servings: "2 servings",
  totalTime: "20 min",
  ingredients: [
    { measure: "1", name: "onion" },
    { measure: "1 l", name: "water" },
  ],
  steps: ["Chop.", "Boil."],
  tips: [],
};

beforeEach(() => {
  ai.answers.length = 0;
  ai.calls.length = 0;
  vi.stubEnv("BITEBOX_AI_MOCK", "");
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("GEMINI_API_KEY", "test");
  vi.stubEnv("GEMINI_MODEL", "main");
  vi.stubEnv("GEMINI_FALLBACK_MODEL", "backup");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const routes = [
  { name: "swaps", handler: substitute, body: swapBody, answer: swaps },
  { name: "a new recipe", handler: writeRecipe, body: { prompt: "soup", have: ["onion"] }, answer: dish },
];

describe.each(routes)("asking AI for $name", ({ handler, body, answer }) => {
  it("returns the answer and never caches it", async () => {
    ai.answers.push(answer);
    const res = await post(handler, body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(answer);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it.each([429, 500, 503])("uses the backup model when the main one answers %i", async (status) => {
    ai.answers.push(apiError(status), answer);
    expect((await post(handler, body)).status).toBe(200);
    expect(calls.map((c) => c.model)).toEqual(["main", "backup"]);
  });

  it("asks again without the thinking setting when a model rejects it", async () => {
    ai.answers.push(apiError(400), answer);
    expect((await post(handler, body)).status).toBe(200);
    expect(calls.map((c) => [c.model, Boolean(c.providerOptions)])).toEqual([
      ["main", true],
      ["main", false],
    ]);
  });

  it("explains a timeout, a refusal and an incomplete answer in plain words", async () => {
    for (const [reply, status] of [
      [timeout(), 504],
      [apiError(403), 502],
      [{ ...answer, options: [], steps: [] }, 502],
    ] as const) {
      ai.answers.push(reply);
      const res = await post(handler, body);
      expect(res.status).toBe(status);
      expect((await res.json()).error).toMatch(/Please try again\.$/);
    }
    // None of these is a busy model, so nothing is asked twice.
    expect(calls).toHaveLength(3);
  });

  it("says AI is off when a live site has no key, without counting the visitor", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect((await post(handler, body)).status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("stops one visitor after a while and tells them when to come back", async () => {
    let last = new Response();
    let asked = 0;
    for (; asked < 60 && last.status !== 429; asked++) {
      ai.answers.push(answer);
      last = await post(handler, body, `203.0.113.${handler === substitute ? 1 : 2}`);
      ai.answers.length = 0;
    }
    expect(last.status).toBe(429);
    expect(Number(last.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(calls).toHaveLength(asked - 1);
    // Someone else isn't affected.
    ai.answers.push(answer);
    expect((await post(handler, body)).status).toBe(200);
  });

  it("rejects malformed requests before asking AI", async () => {
    for (const bad of [null, [], {}, "x", { ...body, prompt: " ", ingredient: { measure: "", name: "" } }])
      expect((await post(handler, bad)).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

it("tells AI about the amounts and swaps the cook sees", async () => {
  ai.answers.push(swaps);
  await post(substitute, {
    ...swapBody,
    cooking: { scale: 2, swaps: [{ from: "yogurt (optional)", to: "sour cream" }] },
  });
  expect(calls[0]!.prompt).toContain("sour cream");
});

it("answers 404 for swaps on a recipe that doesn't exist", async () => {
  const res = await post(substitute, { ...swapBody, recipe: { kind: "bitebox", id: "pk-nope" } });
  expect(res.status).toBe(404);
  expect(calls).toHaveLength(0);
});
