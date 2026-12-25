import { parseIngredientLine, splitSteps } from "../ingredients";
import { decodeEntities, formatDuration, hostname, plainText } from "../text";
import type { Recipe } from "../types";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const isObject = (v: Json | undefined): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);

function hasType(node: JsonObject, type: string): boolean {
  const t = node["@type"];
  if (typeof t === "string")
    return t.toLowerCase() === type.toLowerCase() || t.toLowerCase().endsWith(`/${type.toLowerCase()}`);
  if (Array.isArray(t)) return t.some((x) => typeof x === "string" && x.toLowerCase() === type.toLowerCase());
  return false;
}

/** Every JSON-LD block on the page, parsed. Broken blocks are skipped. */
export function jsonLdBlocks(html: string): Json[] {
  const blocks: Json[] = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(re)) {
    const raw = (match[1] ?? "")
      .replace(/^\s*<!--/, "")
      .replace(/-->\s*$/, "")
      .replace(/^\s*\/\/\s*<!\[CDATA\[/, "")
      .replace(/\/\/\s*\]\]>\s*$/, "")
      .trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw) as Json);
    } catch {
      // Some sites put raw newlines inside strings; try once more without them.
      try {
        blocks.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ")) as Json);
      } catch {
        /* skip */
      }
    }
  }
  return blocks;
}

/** Depth-first search for the first node with @type Recipe. */
export function findRecipeNode(value: Json, depth = 0): JsonObject | undefined {
  if (depth > 8 || value === null || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeNode(item, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  if (hasType(value, "Recipe")) return value;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"]) {
    const child = value[key];
    if (child !== undefined) {
      const found = findRecipeNode(child, depth + 1);
      if (found) return found;
    }
  }
  return undefined;
}

function text(value: Json | undefined): string | undefined {
  if (typeof value === "string") return plainText(value) || undefined;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return text(value.find((v) => typeof v === "string" || typeof v === "number"));
  if (isObject(value)) return text(value.name ?? value.text ?? value["@value"]);
  return undefined;
}

function imageUrl(value: Json | undefined, base: string): string | undefined {
  let candidate: string | undefined;
  if (typeof value === "string") candidate = value;
  else if (Array.isArray(value)) {
    // Prefer the last (usually largest) image.
    for (const item of [...value].reverse()) {
      const found = imageUrl(item, base);
      if (found) return found;
    }
  } else if (isObject(value))
    candidate =
      typeof value.url === "string" ? value.url : typeof value.contentUrl === "string" ? value.contentUrl : undefined;
  if (!candidate) return undefined;
  try {
    const url = new URL(decodeEntities(candidate), base);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString().replace(/^http:/, "https:")
      : undefined;
  } catch {
    return undefined;
  }
}

/** Text with every paragraph and list item on its own line. */
function linesOf(html: string): string[] {
  const text = plainText(html.replace(/<\/?(?:p|li|ol|ul|div|h[1-6]|section|tr)\b[^>]*>/gi, "<br>"));
  return splitNumbered(text)
    .split(/\n+/)
    .map((s) => s.replace(/^(?:step\s*\d+\s*[:.)-]?|\d+\s*[.)])\s*/i, "").trim())
    .filter(Boolean);
}

/** "1. Wash it. 2. Boil it." → one step per line. */
function splitNumbered(text: string): string {
  if (!/^1[.)]\s/.test(text)) return text;
  let out = "";
  let rest = text;
  for (let n = 2; ; n++) {
    const next = new RegExp(`\\s${n}[.)]\\s+(?=\\p{Lu})`, "u").exec(rest);
    if (!next) return out + rest;
    out += `${rest.slice(0, next.index)}\n`;
    rest = rest.slice(next.index + 1);
  }
}

function instructionLines(value: Json | undefined, depth = 0): string[] {
  if (value === undefined || value === null || depth > 5) return [];
  if (typeof value === "string") return linesOf(value);
  if (Array.isArray(value)) return value.flatMap((v) => instructionLines(v, depth + 1));
  if (isObject(value)) {
    if (hasType(value, "HowToSection") || value.itemListElement !== undefined) {
      return instructionLines(value.itemListElement ?? null, depth + 1);
    }
    return instructionLines(value.text ?? value.name ?? null, depth + 1);
  }
  return [];
}

function instructionSteps(value: Json | undefined): string[] {
  const lines = instructionLines(value);
  // Some sites publish the whole method as one paragraph.
  return lines.length === 1 ? splitSteps(lines[0]!) : lines;
}

function list(value: Json | undefined): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap((v) => list(v));
  if (typeof value === "string")
    return value
      .split(",")
      .map((s) => plainText(s))
      .filter(Boolean);
  const t = text(value);
  return t ? [t] : [];
}

/**
 * Ingredient lines. Each array item is one ingredient, even when it contains commas
 * ("chicken thighs (boneless, skinless), cut into cubes"). A single string is split by line.
 */
function ingredientLines(value: Json | undefined): string[] {
  if (value === undefined || value === null) return [];
  const items = Array.isArray(value) ? value : [value];
  return items
    .flatMap((item) => {
      if (typeof item === "string") return plainText(item).split(/\n+/);
      const t = text(item);
      return t ? [t] : [];
    })
    .map(tidyIngredient)
    .filter(Boolean);
}

/** Clean up the doubled brackets and stray commas some recipe plugins write: "garlic ((, minced))". */
export function tidyIngredient(line: string): string {
  let out = line.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 3; i++) out = out.replace(/\(\(([^()]*)\)\)/g, "($1)");
  return out
    .replace(/\(\s*[,;]\s*/g, "(")
    .replace(/\s*[,;]\s*\)/g, ")")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+,/g, ",")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function yieldText(value: Json | undefined): string | undefined {
  const values = (Array.isArray(value) ? value : [value]).map((v) => text(v ?? null)).filter(Boolean) as string[];
  // Many sites give ["4", "4 servings"]; take the most descriptive one.
  const best = values.sort((a, b) => b.length - a.length)[0];
  if (!best) return undefined;
  return /^\d+$/.test(best) ? `${best} servings` : best;
}

/** Read a schema.org Recipe from a page's HTML. Returns null when the page has none. */
export function extractRecipe(html: string, pageUrl: string): Recipe | null {
  let node: JsonObject | undefined;
  for (const block of jsonLdBlocks(html)) {
    node = findRecipeNode(block);
    if (node) break;
  }
  if (!node) return null;

  const title = text(node.name ?? node.headline ?? null);
  const ingredients = ingredientLines(node.recipeIngredient ?? node.ingredients ?? null);
  const steps = instructionSteps(node.recipeInstructions ?? null);
  if (!title || (!ingredients.length && !steps.length)) return null;

  const author = isObject(node.author)
    ? text(node.author.name ?? null)
    : Array.isArray(node.author)
      ? text(node.author.map((a) => (isObject(a) ? (a.name ?? null) : a)))
      : text(node.author ?? null);

  const site = hostname(pageUrl);
  return {
    source: { kind: "web", url: pageUrl, site },
    title,
    summary: text(node.description ?? null),
    image: imageUrl(node.image ?? node.thumbnailUrl ?? null, pageUrl),
    cuisine: list(node.recipeCuisine ?? null)[0],
    category: list(node.recipeCategory ?? null)[0],
    tags: list(node.keywords ?? null).slice(0, 8),
    ingredients: ingredients.slice(0, 60).map(parseIngredientLine),
    steps: steps.slice(0, 60),
    servings: yieldText(node.recipeYield ?? null),
    totalTime: formatDuration(text(node.totalTime ?? null)) ?? formatDuration(text(node.cookTime ?? null)),
    sourceUrl: pageUrl,
    author,
  };
}

/** The page's title, used to offer an AI version when a page has no recipe data. */
export function pageTitle(html: string): string | undefined {
  const meta = html.match(/<meta\b[^>]*>/gi)?.find((tag) => /\bproperty\s*=\s*["']?og:title\b/i.test(tag));
  const content = meta && /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(meta);
  const og = content ? (content[1] ?? content[2]) : undefined;
  const title = og || /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1];
  return title ? plainText(title).slice(0, 120) : undefined;
}
