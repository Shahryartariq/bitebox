import type { Recipe } from "../types";
import { isAiRecipe } from "./stored-shapes";

/**
 * AI and pasted recipes only exist in one browser, so a link to them can't be looked up anywhere.
 * Instead the recipe itself travels in the link, squeezed small. Whoever opens it gets their own copy.
 */
const MAX_LINK = 6000;
const MAX_RECIPE = 40_000;

interface Packed {
  k: "ai" | "pasted";
  t: string;
  s?: string;
  c?: string;
  v?: string;
  m?: string;
  i: Array<[string, string]>;
  p: string[];
  x?: string[];
}

function pack(recipe: Recipe): Packed {
  return {
    k: recipe.source.kind === "pasted" ? "pasted" : "ai",
    t: recipe.title,
    s: recipe.summary,
    c: recipe.cuisine,
    v: recipe.servings,
    m: recipe.totalTime,
    i: recipe.ingredients.map((i) => [i.measure, i.name]),
    p: recipe.steps,
    x: recipe.tips?.length ? recipe.tips : undefined,
  };
}

function unpack(value: unknown): Recipe | null {
  const p = value as Partial<Packed> | null;
  if (!p || typeof p !== "object" || !Array.isArray(p.i) || !Array.isArray(p.p)) return null;
  const recipe = {
    source: p.k === "pasted" ? { kind: "pasted" } : { kind: "ai", prompt: typeof p.t === "string" ? p.t : "" },
    title: p.t,
    summary: p.s,
    cuisine: p.c,
    servings: p.v,
    totalTime: p.m,
    tags: [],
    ingredients: p.i.map((pair) => (Array.isArray(pair) ? { measure: pair[0], name: pair[1] } : pair)),
    steps: p.p,
    tips: p.x,
  };
  // The same check as everything else read back from the browser: a made-up link can't break the page.
  return isAiRecipe(recipe) && recipe.steps.length <= 60 && recipe.ingredients.length <= 60 ? recipe : null;
}

const toBase64Url = (bytes: Uint8Array) => {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64Url = (text: string) => {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
};

async function through(stream: CompressionStream | DecompressionStream, bytes: Uint8Array): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** The part of a link that carries the recipe, or null when the recipe is too long for a link. */
export async function recipeToLink(recipe: Recipe): Promise<string | null> {
  const bytes = new TextEncoder().encode(JSON.stringify(pack(recipe)));
  let code: string;
  try {
    code = `z${toBase64Url(await through(new CompressionStream("deflate-raw"), bytes))}`;
  } catch {
    // An older browser: send it as it is.
    code = `j${toBase64Url(bytes)}`;
  }
  return code.length <= MAX_LINK ? code : null;
}

export async function recipeFromLink(code: string): Promise<Recipe | null> {
  if (!code || code.length > MAX_LINK) return null;
  try {
    const raw = fromBase64Url(code.slice(1));
    const bytes = code[0] === "z" ? await through(new DecompressionStream("deflate-raw"), raw) : raw;
    if (bytes.byteLength > MAX_RECIPE) return null;
    return unpack(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}
