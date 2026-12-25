import { APICallError } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/ai/ask/route";

type Turn = { words: string[]; error?: unknown; hang?: boolean };
const calls = vi.hoisted(() => ({ turns: [] as unknown[], models: [] as string[] }));

// Stands in for the AI SDK: like the real one, a failure mid-answer goes to onError and the text just ends.
vi.mock("ai", async (original) => ({
  ...(await original<typeof import("ai")>()),
  streamText: (options: { model: string; onError: (e: { error: unknown }) => void; abortSignal: AbortSignal }) => {
    const turn = calls.turns.shift() as Turn;
    calls.models.push(options.model);
    return {
      textStream: (async function* () {
        yield* turn.words;
        const signal = options.abortSignal;
        if (turn.hang && !signal.aborted) await new Promise((r) => signal.addEventListener("abort", r));
        if (turn.error) options.onError({ error: turn.error });
      })(),
    };
  },
}));
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: () => (id: string) => id }));

const apiError = (statusCode: number) =>
  new APICallError({ message: "no", url: "https://x", requestBodyValues: {}, statusCode });

const ask = () =>
  POST(
    new Request("http://localhost/api/ai/ask", {
      method: "POST",
      headers: { "x-real-ip": "198.51.100.7" },
      body: JSON.stringify({
        recipe: { kind: "bitebox", id: "pk-chicken-karahi" },
        messages: [{ role: "user", content: "Spicier?" }],
      }),
    }),
  );

beforeEach(() => {
  calls.turns.length = 0;
  calls.models.length = 0;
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

describe("POST /api/ai/ask", () => {
  it("streams the whole answer", async () => {
    calls.turns.push({ words: ["Add ", "chilli."] });
    const res = await ask();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("Add chilli.");
  });

  it("breaks the connection when the answer stops halfway, so it isn't taken for a full one", async () => {
    calls.turns.push({ words: ["Add "], error: new Error("lost") });
    const res = await ask();
    await expect(res.text()).rejects.toThrow();
  });

  it("does the same when time runs out", async () => {
    const stop = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(stop.signal);
    calls.turns.push({ words: ["Add "], hang: true });
    const res = await ask();
    const text = res.text();
    stop.abort(new DOMException("slow", "TimeoutError"));
    await expect(text).rejects.toThrow();
  });

  it("moves to the backup model when the main one is busy", async () => {
    calls.turns.push({ words: [], error: apiError(503) }, { words: ["Hello"] });
    expect(await (await ask()).text()).toBe("Hello");
    expect(calls.models).toEqual(["main", "backup"]);
  });

  it("drops the thinking setting when a model refuses it", async () => {
    calls.turns.push({ words: [], error: apiError(400) }, { words: ["Hello"] });
    expect(await (await ask()).text()).toBe("Hello");
    expect(calls.models).toEqual(["main", "main"]);
  });

  it("explains when no model answers", async () => {
    calls.turns.push({ words: [], error: apiError(503) }, { words: [], error: apiError(503) });
    const res = await ask();
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toMatch(/couldn't answer/);
  });
});
