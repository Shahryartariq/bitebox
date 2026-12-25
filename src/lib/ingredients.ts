import { INGREDIENT_SPELLINGS } from "./spelling";
import { normalize, respell } from "./text";
import type { Ingredient } from "./types";

const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅕": 1 / 5,
  "⅖": 2 / 5,
  "⅗": 3 / 5,
  "⅘": 4 / 5,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};
const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join("");

// One number: "1/2", "1,000", "1", "1.5", "1,5", "½", "1½", "1 1/2", "1 ½", "1 and 1/2" (plain fractions first so "3/4" isn't read as 3).
const NUMBER = `(?:\\d+\\/\\d+|\\d{1,3}(?:,\\d{3})+(?!\\d)|\\d+(?:[.,]\\d+)?(?:\\s*[${FRACTION_CHARS}]|\\s+(?:and\\s+)?(?:\\d+\\/\\d+|[${FRACTION_CHARS}]))?|[${FRACTION_CHARS}])`;
// A quantity: one number, a mixed number written with a dash ("2-1/2", "1-⅓"), or a range ("2-3", "2 to 3").
const QUANTITY = new RegExp(`^\\s*(${NUMBER})(?:\\s*(?:-|–|to)\\s*(${NUMBER}))?`, "i");

export function parseNumber(raw: string): number | undefined {
  const typed = raw.trim().replace(/\s+and\s+/i, " ");
  // "1,000" is a thousand; "1,5" is one and a half.
  const s = /^\d{1,3}(?:,\d{3})+$/.test(typed) ? typed.replaceAll(",", "") : typed.replace(",", ".");
  const plain = /^(\d+)\/(\d+)$/.exec(s);
  if (plain) return Number(plain[2]) ? Number(plain[1]) / Number(plain[2]) : undefined;
  let total = 0;
  let matched = false;
  const mixed = /^(\d+(?:\.\d+)?)\s*(.*)$/.exec(s);
  let rest = s;
  if (mixed) {
    total += Number(mixed[1]);
    rest = (mixed[2] ?? "").trim();
    matched = true;
  }
  if (rest) {
    const frac = /^(\d+)\/(\d+)$/.exec(rest);
    if (frac) {
      const d = Number(frac[2]);
      if (!d) return undefined;
      total += Number(frac[1]) / d;
      matched = true;
    } else if (rest.length === 1 && UNICODE_FRACTIONS[rest] !== undefined) {
      total += UNICODE_FRACTIONS[rest] ?? 0;
      matched = true;
    } else {
      return undefined;
    }
  }
  return matched ? total : undefined;
}

function isFractionOnly(raw: string): boolean {
  return /^\d+\/\d+$/.test(raw.trim()) || (raw.trim().length === 1 && FRACTION_CHARS.includes(raw.trim()));
}

export interface ParsedQuantity {
  low: number;
  high?: number;
  /** Text after the quantity. */
  rest: string;
}

export function parseQuantity(measure: string): ParsedQuantity | undefined {
  const m = QUANTITY.exec(measure);
  if (!m || !m[1]) return undefined;
  const first = parseNumber(m[1]);
  if (first === undefined) return undefined;
  const rest = measure.slice(m[0].length);
  if (m[2]) {
    const second = parseNumber(m[2]);
    if (second === undefined) return { low: first, rest: measure.slice(m[1].length + (m.index ?? 0)) };
    // "2-1/2 cups" and "1-⅓ cups" are mixed numbers, not ranges.
    if (isFractionOnly(m[2]) && Number.isInteger(first) && second < 1) {
      return { low: first + second, rest };
    }
    return { low: first, high: second, rest };
  }
  return { low: first, rest };
}

const NICE_FRACTIONS: Array<[number, string]> = [
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [3 / 8, "⅜"],
  [1 / 2, "½"],
  [5 / 8, "⅝"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [7 / 8, "⅞"],
];

export function formatNumber(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 20) return String(Math.round(n));
  const whole = Math.floor(n);
  const frac = n - whole;
  if (frac < 1 / 16) return String(whole || "⅛");
  if (frac > 15 / 16) return String(whole + 1);
  let best = NICE_FRACTIONS[0]!;
  for (const candidate of NICE_FRACTIONS) {
    if (Math.abs(candidate[0] - frac) < Math.abs(best[0] - frac)) best = candidate;
  }
  return whole ? `${whole}${best[1]}` : best[1];
}

/** "Juice of 1", "Grated zest of 2", "Zest and juice of ½": the number comes after the words. */
const ZEST_OR_JUICE =
  /^\s*(?:(?:finely|freshly)\s+)?(?:grated\s+|squeezed\s+)?(?:zest|juice|rind)(?:\s+and\s+(?:zest|juice))?\s+of\s+/i;

const ABOUT = /^\s*(?:about|around|approx(?:\.|imately)?|roughly|at least|up to|~)\s*/i;
const WEIGHT_OR_VOLUME =
  "(?:cups?|tablespoons?|tbsps?|teaspoons?|tsps?|grams?|g|kg|kilograms?|ml|millilit(?:re|er)s?|l|lit(?:re|er)s?|oz|ounces?|fl\\.? ?oz|lbs?|pounds?|pints?|quarts?)(?![a-z])";
/** Units that are an amount in themselves, so a weight in brackets after them is the same amount again. */
const AMOUNT_UNIT = new RegExp(
  `^(\\s*(?:${WEIGHT_OR_VOLUME}|(?:rashers?|slices?|sticks?|cloves?|handfuls?|pieces?)(?![a-z]))\\.?\\s*)\\(([^)]*)\\)`,
  "i",
);
const EQUIVALENT = new RegExp(`(${NUMBER})(?:\\s*(?:-|–|to)\\s*(${NUMBER}))?(\\s*${WEIGHT_OR_VOLUME})`, "gi");
const SECOND_AMOUNT = new RegExp(`^(\\s*${WEIGHT_OR_VOLUME}\\.?\\s*/\\s*)(?=${NUMBER})`, "i");
const POUNDS_OUNCES = new RegExp(
  `^\\s*(${NUMBER})\\s*(?:lbs?|pounds?)\\.?\\s+(${NUMBER})\\s*(?:oz|ounces?)(?![a-z])`,
  "i",
);

/**
 * Scale the amount in a measure, and the same amount given again after a slash ("175g/6oz") or in
 * brackets ("3 cups (600 g)"). Package sizes like "1 (400g) tin" keep their size.
 */
export function scaleMeasure(measure: string, factor: number): string {
  if (factor === 1 || !measure.trim()) return measure;
  const lead = ZEST_OR_JUICE.exec(measure)?.[0] ?? ABOUT.exec(measure)?.[0];
  if (lead) return `${lead}${scaleMeasure(measure.slice(lead.length), factor)}`;
  const imperial = POUNDS_OUNCES.exec(measure);
  if (imperial) {
    const total = ((parseNumber(imperial[1]!) ?? 0) * 16 + (parseNumber(imperial[2]!) ?? 0)) * factor;
    const pounds = Math.floor(total / 16);
    const ounces = total - pounds * 16;
    const parts = [pounds ? `${pounds}lb` : "", ounces ? `${formatNumber(ounces)} oz` : ""].filter(Boolean);
    return `${parts.join(" ")}${measure.slice(imperial[0].length)}`;
  }
  const parsed = parseQuantity(measure);
  if (!parsed) return measure;
  const low = formatNumber(parsed.low * factor);
  const high = parsed.high !== undefined ? `–${formatNumber(parsed.high * factor)}` : "";
  let rest = parsed.rest;
  const second = SECOND_AMOUNT.exec(rest)?.[0];
  const bracket = AMOUNT_UNIT.exec(rest);
  if (second) {
    rest = `${second}${scaleMeasure(rest.slice(second.length), factor)}`;
  } else if (bracket && !/\beach\b/i.test(bracket[2]!)) {
    const same = bracket[2]!.replace(EQUIVALENT, (whole, from: string, to: string | undefined, unit: string) => {
      const numbers = [from, to].filter((n) => n !== undefined).map(parseNumber);
      if (numbers.some((n) => n === undefined)) return whole;
      return `${numbers.map((n) => formatNumber(n! * factor)).join("–")}${unit}`;
    });
    rest = `${bracket[1]}(${same})${rest.slice(bracket[0].length)}`;
  }
  return `${low}${high}${rest}`;
}

const UNIT_WORDS = [
  "cups?",
  "c\\.",
  "tablespoons?",
  "tbsps?\\.?",
  "tbs\\.?",
  "tblsp",
  "tsps?\\.?",
  "teaspoons?",
  "grams?",
  "g",
  "kg",
  "kilograms?",
  "mg",
  "ml",
  "millilitres?",
  "milliliters?",
  "l",
  "litres?",
  "liters?",
  "oz\\.?",
  "ounces?",
  "fl\\.? oz",
  "lbs?\\.?",
  "pounds?",
  "pints?",
  "quarts?",
  "cloves?",
  "pinch(?:es)?",
  "dash(?:es)?",
  "cans?",
  "tins?",
  "jars?",
  "packets?",
  "packs?",
  "sticks?",
  "slices?",
  "handfuls?",
  "bunch(?:es)?",
  "sprigs?",
  "pieces?",
  "heads?",
  "stalks?",
  "sheets?",
  "drops?",
  "knobs?",
  "pkg\\.?",
];
const UNIT = new RegExp(`^\\s*(?:\\([^)]*\\)\\s*)?(?:${UNIT_WORDS.join("|")})(?![a-z])\\.?`, "i");

/** "Chicken 1 kg", "Cooking oil ¼ cup": some sites put the amount after the name. */
const TRAILING_AMOUNT = new RegExp(
  `^(\\D+?)[\\s:–-]+(${NUMBER}(?:\\s*(?:-|–|to)\\s*${NUMBER})?\\s*(?:${UNIT_WORDS.join("|")}))$`,
  "i",
);

/** Split "2 cups plain flour, sifted" into { measure: "2 cups", name: "plain flour, sifted" }. */
export function parseIngredientLine(line: string): Ingredient {
  const text = line.replace(/\s+/g, " ").trim();
  const q = QUANTITY.exec(text);
  if (!q || q[0].trim() === "") {
    // Lines like "Pinch of salt" or "Salt and pepper, to taste".
    const lead = /^(a\s+)?(pinch|dash|handful|knob|splash|few)\s+(of\s+)?/i.exec(text);
    if (lead) return { measure: lead[0].replace(/\s+of\s*$/i, "").trim(), name: text.slice(lead[0].length) };
    // "Juice of 1 lemon" → "Juice of 1" + "lemon", so the amount can be scaled.
    const zest = ZEST_OR_JUICE.exec(text)?.[0];
    if (zest) {
      const inner = parseIngredientLine(text.slice(zest.length));
      if (inner.measure && inner.name !== inner.measure)
        return { measure: `${zest}${inner.measure}`, name: inner.name };
    }
    const trailing = TRAILING_AMOUNT.exec(text);
    if (trailing) return { measure: trailing[2]!.trim(), name: trailing[1]!.trim() };
    return { measure: "", name: text };
  }
  let measure = q[0];
  let rest = text.slice(q[0].length);
  const unit = UNIT.exec(rest);
  if (unit) {
    measure += unit[0];
    rest = rest.slice(unit[0].length);
    // "3 cups (600 g) flour": the bracket is part of the amount.
    const same = /^\s*\([^)]*\)/.exec(rest)?.[0];
    if (same && same.search(EQUIVALENT) >= 0) {
      measure += same;
      rest = rest.slice(same.length);
    }
  }
  rest = rest.replace(/^\s*of\s+/i, "").trim();
  return { measure: measure.trim(), name: rest || measure.trim() };
}

/** Numbering, "STEP 1", bullets and checkboxes in front of a step. */
const STEP_LABEL = /^(?:step\s*\d+\s*[:.)–-]*|\d+\s*[.)](?!\d)|[•▪●▢☐□*-])\s*/i;
/** Headings recipe sites put on a line of their own, with no colon to give them away. */
const HEADING =
  /^(?:(?:pro\s+)?tips?|notes?|equipment|serving|cooking|baking|cooling|glaze|assembly|prep(?:aration)?|topping|filling|variations?|to serve)$/i;
/** Headings that only say "here come the steps". */
const EMPTY_HEADING = /^(?:(?:cooking\s+)?instructions?|directions?|method|steps?)$/i;
const LETTER = /\p{L}/u;

const isShouting = (line: string) => LETTER.test(line) && line === line.toUpperCase();

/** The heading's text when a line is a heading for what follows ("For the sauce:"), otherwise undefined. */
function headingText(line: string, next: string | undefined): string | undefined {
  if (line.length > 60) return undefined;
  const text = line.replace(/\s*:$/, "");
  const shouted = isShouting(text) && !/[.!?]$/.test(text) && next !== undefined && !isShouting(next);
  if (text === line && !HEADING.test(line) && !EMPTY_HEADING.test(line) && !shouted) return undefined;
  if (EMPTY_HEADING.test(text)) return "";
  return isShouting(text) ? text.charAt(0) + text.slice(1).toLowerCase() : text;
}

/** Turn a block of instructions into steps. */
export function splitSteps(instructions: string): string[] {
  const lines = instructions
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) =>
      l
        .replace(/\u00ad/g, "-")
        .replace(/[\u200b\u2060\ufeff]/g, "")
        .trim()
        .replace(STEP_LABEL, "")
        .trim(),
    )
    // A bare "STEP 1", "2" or "▢" isn't a step.
    .filter((l) => LETTER.test(l));

  const merged: string[] = [];
  let heading = "";
  lines.forEach((line, i) => {
    const title = headingText(line, lines[i + 1]);
    if (title !== undefined) {
      if (title) heading += `${title}: `;
      return;
    }
    const prev = merged[merged.length - 1];
    if (heading) {
      merged.push(`${heading}${line}`);
      heading = "";
    } else if (prev && !/[.!?:)]$/.test(prev) && /^[a-z(]/.test(line)) {
      // Hard-wrapped lines: previous line ends mid-sentence and this one carries on in lowercase.
      merged[merged.length - 1] = `${prev} ${line}`;
    } else {
      merged.push(line);
    }
  });
  // Nothing but headings: better to show them than an empty method.
  if (!merged.length) merged.push(...lines);

  // One big paragraph: split it into steps of about two sentences.
  if (merged.length === 1 && merged[0]!.length > 320) {
    const sentences = merged[0]!.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((s) => s.trim()) ?? [];
    const steps: string[] = [];
    let current = "";
    for (const sentence of sentences) {
      current = current ? `${current} ${sentence}` : sentence;
      if (current.length > 140) {
        steps.push(current);
        current = "";
      }
    }
    if (current) steps.push(current);
    return steps;
  }
  return merged;
}

const PANTRY_SPELLINGS: Record<string, string> = {
  ...INGREDIENT_SPELLINGS,
  mince: "minced",
  ground: "minced",
  keema: "minced beef",
  qeema: "minced beef",
};

/** Words that describe an ingredient but don't change what it is. */
const DESCRIPTORS = new Set([
  "fresh",
  "freshly",
  "chopped",
  "sliced",
  "diced",
  "minced",
  "large",
  "small",
  "medium",
  "whole",
  "raw",
  "cooked",
  "dried",
  "ground",
  "finely",
  "roughly",
  "grated",
  "peeled",
  "boneless",
  "skinless",
  "extra",
  "virgin",
  "free",
  "range",
  "organic",
  "plain",
  "beaten",
  "cubed",
  "shredded",
  "frozen",
  "tinned",
  "canned",
  "baby",
  "lean",
  "hot",
  "cold",
  "warm",
  "thinly",
  "crushed",
  "toasted",
  "unsalted",
  "salted",
  "of",
]);

const STEP_AMOUNT = new RegExp(
  `${NUMBER}\\s*(?:cups?|tablespoons?|tbsps?|teaspoons?|tsps?|grams?|g|kg|ml|litres?|liters?|l|oz|ounces?|lbs?|pounds?|pints?)(?![a-z])`,
  "i",
);

/** Does a step spell out an amount ("add 200ml stock")? Those don't follow Half/Double/Triple. */
export function mentionsAmount(step: string): boolean {
  return STEP_AMOUNT.test(step);
}

export function ingredientWords(name: string): string[] {
  return normalize(name.replace(/\([^)]*\)/g, " "))
    .split(" ")
    .filter(Boolean)
    .flatMap((w) => respell(w, PANTRY_SPELLINGS).split(" "));
}

/**
 * Words that turn an ingredient into a different product: having chicken doesn't mean having
 * chicken stock, and having garlic doesn't mean having garlic powder.
 */
const PRODUCT_WORDS = new Set([
  "stock",
  "broth",
  "bouillon",
  "vinegar",
  "wine",
  "sauce",
  "ketchup",
  "extract",
  "essence",
  "liqueur",
  "powder",
  "granule",
  "seasoning",
  "noodle",
  "flour",
  "starch",
  "syrup",
  "oil",
  "puree",
  "jam",
]);

const MEAT = ["beef", "lamb", "goat", "pork", "chicken", "turkey", "veal", "meat"];

/** What matching needs to know about one ingredient, worked out once. */
export interface IngredientFacts {
  name: string;
  words: Set<string>;
  /** Product words in the name ("stock" in "chicken stock"). */
  products: string[];
  /** Water, salt, pepper or cooking oil: never "still to buy". */
  assumed: boolean;
}

export function ingredientFacts(name: string): IngredientFacts {
  const words = ingredientWords(name);
  return {
    name,
    words: new Set(words),
    products: words.filter((w) => PRODUCT_WORDS.has(w)),
    assumed: areFree(words) || areBasic(words),
  };
}

/** Returns a check for whether a pantry item ("chicken") covers a recipe ingredient ("chicken breasts"). */
export function pantryMatcher(pantryItem: string): (ingredient: IngredientFacts) => boolean {
  const said = ingredientWords(pantryItem);
  const want = [...new Set(said.filter((w) => !DESCRIPTORS.has(w)))];
  if (!want.length) {
    // "Mince" on its own is any minced meat.
    if (!said.includes("minced")) return () => false;
    return ({ words }) => words.has("minced") && MEAT.some((m) => words.has(m));
  }
  return ({ words, products }) => want.every((w) => words.has(w)) && products.every((w) => want.includes(w));
}

/** Does a pantry item ("chicken") cover a recipe ingredient ("chicken breasts")? */
export function pantryCovers(pantryItem: string, ingredientName: string): boolean {
  return pantryMatcher(pantryItem)(ingredientFacts(ingredientName));
}

const BASIC_WORDS = new Set([
  "salt",
  "pepper",
  "black",
  "sea",
  "kosher",
  "table",
  "water",
  "ice",
  "oil",
  "olive",
  "vegetable",
  "cooking",
  "sunflower",
  "canola",
  "rapeseed",
  "neutral",
  "and",
  "to",
  "taste",
]);

/** Salt, pepper, cooking oil and water: most kitchens have them, so they're never "still to buy". */
export function isBasicIngredient(name: string): boolean {
  return areBasic(ingredientWords(name));
}

function areBasic(all: string[]): boolean {
  const words = all.filter((w) => !DESCRIPTORS.has(w));
  return (
    words.length > 0 &&
    words.every((w) => BASIC_WORDS.has(w)) &&
    words.some((w) => w === "salt" || w === "pepper" || w === "water" || w === "ice" || w === "oil")
  );
}

/** Ingredients nobody needs to shop for. */
export function isFreeIngredient(name: string): boolean {
  return areFree(ingredientWords(name));
}

function areFree(all: string[]): boolean {
  const words = all.filter((w) => !DESCRIPTORS.has(w));
  return words.length > 0 && words.every((w) => w === "water" || w === "ice" || w === "boiling");
}
