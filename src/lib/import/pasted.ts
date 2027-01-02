import { parseIngredientLine, splitSteps } from "../ingredients";
import type { Recipe } from "../types";

/**
 * Reads a recipe someone pasted as plain text, for the sites that don't let Bitebox read their
 * pages. It looks for an "Ingredients" heading and a "Method" heading; without them it takes the
 * short lines that start with an amount as ingredients and the rest as the method.
 */
const INGREDIENTS = /^(?:ingredients?|what you(?:'|’)?ll need|you(?:'|’)?ll need|you will need)\b[\s:]*$/i;
const METHOD = /^(?:method|instructions?|directions?|steps?|preparation|how to make(?: it)?|to make)\b[\s:]*$/i;
const BULLET = /^\s*(?:[-•*▢☐□–]|\[\s?\])\s*/;
const STARTS_WITH_AMOUNT =
  /^(?:\d|[¼½¾⅓⅔⅛]|a\s+(?:pinch|handful|dash|few|knob|splash)\b|(?:pinch|handful|dash|salt|pepper)\b)/i;

export const PASTE_MAX = 20_000;

export function parsePastedRecipe(text: string): Recipe | null {
  const lines = text
    .slice(0, PASTE_MAX)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (lines.length < 3) return null;

  const at = lines.findIndex((l) => INGREDIENTS.test(l));
  const methodAt = lines.findIndex((l, i) => i > at && METHOD.test(l));
  let title: string | undefined;
  let ingredientLines: string[];
  let methodLines: string[];

  if (at >= 0 && methodAt > at) {
    title = lines.slice(0, at).find((l) => l.length <= 120);
    ingredientLines = lines.slice(at + 1, methodAt);
    methodLines = lines.slice(methodAt + 1);
  } else {
    // No headings: a title, then amounts, then sentences.
    const rest = lines.filter((l) => !INGREDIENTS.test(l) && !METHOD.test(l));
    title = rest[0] && !STARTS_WITH_AMOUNT.test(rest[0].replace(BULLET, "")) ? rest[0] : undefined;
    const body = title ? rest.slice(1) : rest;
    const isIngredient = (l: string) => l.length <= 90 && STARTS_WITH_AMOUNT.test(l.replace(BULLET, ""));
    const firstStep = body.findIndex((l, i) => !isIngredient(l) && body.slice(0, i).some(isIngredient));
    if (firstStep < 0) return null;
    ingredientLines = body.slice(0, firstStep).filter(isIngredient);
    methodLines = body.slice(firstStep);
  }

  const ingredients = ingredientLines
    .map((l) => l.replace(BULLET, "").trim())
    // "For the sauce:" is a heading inside the list, not something to buy.
    .filter((l) => l && !/:$/.test(l))
    .slice(0, 60)
    .map(parseIngredientLine);
  const steps = splitSteps(methodLines.join("\n")).slice(0, 60);
  if (ingredients.length < 2 || !steps.length) return null;

  return {
    source: { kind: "pasted" },
    title: (title ?? "My recipe").replace(/^(?:recipe(?: for)?|how to make)\s*:?\s*/i, "").slice(0, 120) || "My recipe",
    tags: [],
    ingredients,
    steps,
  };
}
