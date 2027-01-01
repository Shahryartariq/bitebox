"use client";

import type { CookingInput, GeneratedRecipe, RecipeRef, SubstituteResult } from "../ai/schemas";
import type { Ingredient } from "../types";

export class AiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null;
const allText = (v: Fields, keys: string[]) => keys.every((k) => typeof v[k] === "string");

function isSubstituteResult(v: unknown): v is SubstituteResult {
  if (!isObject(v) || !Array.isArray(v.options) || !v.options.length) return false;
  return v.options.every((o) => isObject(o) && allText(o, ["swap", "amount", "how", "effect", "fit"]));
}

function isGeneratedRecipe(v: unknown): v is GeneratedRecipe {
  if (!isObject(v) || !allText(v, ["title", "summary", "servings", "totalTime"])) return false;
  const { ingredients, steps, tips } = v;
  if (!Array.isArray(ingredients) || !Array.isArray(steps) || !Array.isArray(tips)) return false;
  return (
    ingredients.every((i) => isObject(i) && allText(i, ["measure", "name"])) &&
    [...steps, ...tips].every((s) => typeof s === "string")
  );
}

/**
 * The answer, checked: a proxy page or a cut-off reply must end in a message, not a broken page.
 * (No zod here, to keep it out of the browser bundle.)
 */
async function checkedJson<T>(res: Response, isRight: (v: unknown) => v is T): Promise<T> {
  let data: unknown;
  try {
    data = await res.json();
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
  }
  if (!isRight(data)) throw new AiError("The answer came back incomplete. Please try again.", 502);
  return data;
}

async function errorFrom(res: Response): Promise<AiError> {
  let message = "Something went wrong. Please try again.";
  try {
    const data = (await res.json()) as { error?: string };
    if (data.error) message = data.error;
  } catch {
    /* not JSON */
  }
  return new AiError(message, res.status);
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** What goes to the AI: the latest turns, starting with a question, each within the server's limits. */
export function recentTurns(messages: ChatMessage[]): ChatMessage[] {
  const recent = messages.slice(-9);
  const start = recent.findIndex((m) => m.role === "user");
  return recent.slice(Math.max(0, start)).map((m) => ({ ...m, content: m.content.slice(0, 1200).trim() }));
}

/**
 * Post a question about a recipe. An imported recipe is loaded again on the server; when its site
 * no longer sends the page (404), ask once more with the copy this browser already has.
 */
async function postAbout(
  path: string,
  recipe: RecipeRef,
  rest: Record<string, unknown>,
  signal: AbortSignal | undefined,
  copy?: RecipeRef,
): Promise<Response> {
  const send = (ref: RecipeRef) =>
    fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ recipe: ref, ...rest }),
      signal,
    });
  try {
    const res = await send(recipe);
    return res.status === 404 && copy ? await send(copy) : res;
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new AiError("You seem to be offline. Check your connection and try again.", 0);
  }
}

/** Stream an answer; `onText` gets the whole answer so far each time more arrives. */
export async function askKitchenHelper(
  recipe: RecipeRef,
  messages: ChatMessage[],
  onText: (text: string) => void,
  signal: AbortSignal,
  cooking?: CookingInput,
  copy?: RecipeRef,
): Promise<string> {
  const res = await postAbout("/api/ai/ask", recipe, { messages: recentTurns(messages), cooking }, signal, copy);
  if (!res.ok || !res.body) throw await errorFrom(res);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    onText(text);
  }
  text += decoder.decode();
  if (!text.trim()) throw new AiError("The kitchen helper didn't answer. Please try again.", 502);
  onText(text);
  return text;
}

export async function fetchSubstitutes(
  recipe: RecipeRef,
  ingredient: Ingredient,
  signal?: AbortSignal,
  cooking?: CookingInput,
  copy?: RecipeRef,
): Promise<SubstituteResult> {
  const res = await postAbout(
    "/api/ai/substitute",
    recipe,
    { ingredient: { measure: ingredient.measure.slice(0, 60), name: ingredient.name.slice(0, 100) }, cooking },
    signal,
    copy,
  );
  if (!res.ok) throw await errorFrom(res);
  return checkedJson(res, isSubstituteResult);
}

export async function fetchAiRecipe(
  prompt: string,
  have: string[] | undefined,
  signal?: AbortSignal,
): Promise<GeneratedRecipe> {
  const res = await fetch("/api/ai/recipe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, have: have?.length ? have : undefined }),
    signal,
  }).catch((error: Error) => {
    if (error.name === "AbortError") throw error;
    throw new AiError("You seem to be offline. Check your connection and try again.", 0);
  });
  if (!res.ok) throw await errorFrom(res);
  return checkedJson(res, isGeneratedRecipe);
}
