import { afterEach, describe, expect, it, vi } from "vitest";
import { mockRecipe, mockSubstitute } from "@/lib/ai/mock";
import { AiError, askKitchenHelper, fetchAiRecipe, fetchSubstitutes, recentTurns } from "@/lib/client/ai";

const ref = { kind: "bitebox", id: "pk-chicken-karahi" } as const;
const ingredient = { measure: "1 cup", name: "cream" };
const answer = (body: BodyInit, status = 200) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status })),
  );

afterEach(() => vi.unstubAllGlobals());

describe("answers from the AI routes", () => {
  it("passes good answers on", async () => {
    answer(JSON.stringify(mockSubstitute("cream")));
    expect((await fetchSubstitutes(ref, ingredient)).options).toHaveLength(2);
    answer(JSON.stringify(mockRecipe("soup")));
    expect((await fetchAiRecipe("soup", undefined)).title).toBe("Quick soup");
  });

  it.each([
    "{}",
    "null",
    "[]",
    '"hi"',
    "<html>",
    '{"options":[]}',
    '{"options":[{}]}',
    '{"options":[null]}',
    '{"title":"x"}',
  ])("explains a half or odd answer instead of breaking the page: %s", async (body) => {
    answer(body);
    await expect(fetchSubstitutes(ref, ingredient)).rejects.toThrow(/incomplete/);
    await expect(fetchSubstitutes(ref, ingredient)).rejects.toBeInstanceOf(AiError);
    await expect(fetchAiRecipe("soup", undefined)).rejects.toThrow(/incomplete/);
  });

  it("shows the server's own message for errors, and a plain one when there's none", async () => {
    answer(JSON.stringify({ error: "Try again in 5 minutes." }), 429);
    await expect(fetchSubstitutes(ref, ingredient)).rejects.toMatchObject({
      message: "Try again in 5 minutes.",
      status: 429,
    });
    answer("<h1>Bad gateway</h1>", 502);
    await expect(fetchAiRecipe("soup", undefined)).rejects.toMatchObject({ message: /went wrong/, status: 502 });
  });

  it("says when the browser is offline, but not when the cook closed the dialog", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(fetchSubstitutes(ref, ingredient)).rejects.toThrow(/offline/);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("stop", "AbortError")));
    await expect(fetchSubstitutes(ref, ingredient)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("streams an answer, also when a letter is split between two pieces", async () => {
    const bytes = new TextEncoder().encode("نمک کم کریں");
    const pieces = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, 3));
        c.enqueue(bytes.slice(3));
        c.close();
      },
    });
    answer(pieces);
    const seen: string[] = [];
    const text = await askKitchenHelper(
      ref,
      [{ role: "user", content: "?" }],
      (t) => seen.push(t),
      new AbortController().signal,
    );
    expect(text).toBe("نمک کم کریں");
    expect(seen.at(-1)).toBe(text);
  });

  it("treats an empty answer as a failure", async () => {
    answer("  ");
    await expect(
      askKitchenHelper(ref, [{ role: "user", content: "?" }], () => {}, new AbortController().signal),
    ).rejects.toThrow(/didn't answer/);
  });

  it("sends the latest turns, starting with a question", () => {
    const turns = Array.from({ length: 14 }, (_, i) => ({
      role: i % 2 ? ("assistant" as const) : ("user" as const),
      content: `${i} ${"x".repeat(2000)}`,
    }));
    const sent = recentTurns([...turns, { role: "user", content: "last" }]);
    expect(sent[0]?.role).toBe("user");
    expect(sent.at(-1)?.content).toBe("last");
    expect(sent.length).toBeLessThanOrEqual(12);
    expect(Math.max(...sent.map((m) => m.content.length))).toBeLessThanOrEqual(1200);
  });
});
