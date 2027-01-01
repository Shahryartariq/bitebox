import type { Recipe } from "../types";

/**
 * What the browser keeps can be damaged: an old version, a half-finished write, another program or a
 * backup file edited by hand. These checks keep the parts that fit and leave out the rest, so one bad
 * entry can't stop a page from working.
 */
type Fields = Record<string, unknown>;

const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const isTextList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

/** A page of this site ("/recipe/…"), never another site or a script. */
const isOwnPath = (v: unknown) => typeof v === "string" && /^\/(?![/\\])/.test(v);
const isRecipeLink = (v: unknown) => isObject(v) && typeof v.title === "string" && isOwnPath(v.href);
const isHttpUrl = (v: unknown) => typeof v === "string" && /^https?:\/\//i.test(v);

function isRecipeBody(v: Fields): boolean {
  return (
    isText(v.title) &&
    isTextList(v.steps) &&
    isTextList(v.tags) &&
    Array.isArray(v.ingredients) &&
    v.ingredients.every((i) => isObject(i) && typeof i.name === "string" && typeof i.measure === "string") &&
    optional(v.tips, isTextList) &&
    [v.summary, v.servings, v.totalTime, v.cuisine, v.category, v.author].every((t) =>
      optional(t, (x) => typeof x === "string"),
    ) &&
    optional(v.image, isHttpUrl)
  );
}

/** A recipe that only exists in this browser: written by AI, or pasted in by the cook. */
export function isAiRecipe(v: unknown): v is Recipe {
  return isObject(v) && isObject(v.source) && (v.source.kind === "ai" || v.source.kind === "pasted") && isRecipeBody(v);
}

/** A copy of an imported recipe, kept with the saved recipe in case its site stops sending it. */
export function isImportedRecipe(v: unknown): v is Recipe {
  return (
    isObject(v) &&
    isObject(v.source) &&
    v.source.kind === "web" &&
    isHttpUrl(v.source.url) &&
    typeof v.source.site === "string" &&
    isRecipeBody(v)
  );
}

const isKeptRecipe = (v: unknown) => isAiRecipe(v) || isImportedRecipe(v);

const isChatTurn = (v: unknown) =>
  isObject(v) && (v.role === "user" || v.role === "assistant") && typeof v.content === "string";

const list = (keep: (v: Fields) => boolean) => (value: unknown) =>
  Array.isArray(value) ? value.filter((v) => isObject(v) && keep(v)) : undefined;

const record = (keep: (v: Fields) => boolean) => (value: unknown) =>
  isObject(value)
    ? Object.fromEntries(Object.entries(value).filter(([key, v]) => key !== "__proto__" && isObject(v) && keep(v)))
    : undefined;

const isRecipeCard = (v: Fields) =>
  isText(v.key) && typeof v.title === "string" && isOwnPath(v.href) && optional(v.image, isHttpUrl);

const isSwap = (v: unknown) =>
  isObject(v) && typeof v.swap === "string" && typeof v.amount === "string" && isNumber(v.scale);

/** For each thing the browser keeps: the parts that fit, or undefined when nothing does. */
export const STORED_SHAPES: Record<string, (value: unknown) => unknown> = {
  "bitebox:saved": list((v) => isRecipeCard(v) && optional(v.recipe, isKeptRecipe)),
  "bitebox:recent": list(isRecipeCard),
  "bitebox:pantry": (value) => (Array.isArray(value) ? value.filter(isText) : undefined),
  "bitebox:list": list(
    (v) => isText(v.id) && isText(v.text) && typeof v.name === "string" && optional(v.recipe, isRecipeLink),
  ),
  "bitebox:notes": record((v) => isText(v.text)),
  "bitebox:cooked": record((v) => isNumber(v.count) && v.count > 0),
  "bitebox:ai": list((v) => typeof v.request === "string" && isAiRecipe(v.recipe)),
  "bitebox:chat": record((v) => isNumber(v.at) && Array.isArray(v.messages) && v.messages.every(isChatTurn)),
  "bitebox:cooking": record(
    (v) =>
      isNumber(v.at) &&
      [0.5, 1, 2, 3].includes(v.scale as number) &&
      isObject(v.ticks) &&
      isObject(v.swaps) &&
      Object.values(v.swaps).every(isSwap) &&
      isNumber(v.page),
  ),
  "bitebox:timers": list(
    (v) => isText(v.id) && isNumber(v.step) && isNumber(v.seconds) && isNumber(v.endsAt) && isRecipeLink(v.recipe),
  ),
};

/** The usable part of a stored value, or undefined when there isn't any. */
export function usablePart(key: string, value: unknown): unknown {
  const shape = STORED_SHAPES[key];
  return shape ? shape(value) : (value ?? undefined);
}
