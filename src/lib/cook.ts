import { ingredientWords, parseNumber } from "./ingredients";
import type { Ingredient } from "./types";

/**
 * Helpers for cook mode: which ingredients a step uses, and the cooking times a step mentions.
 * Both work on plain recipe text, so they're guesses; they only add help, never hide the step.
 */

/** Words that say how an ingredient is cut or which part it is, not what it is. */
const SOFT = new Set([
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
  "finely",
  "roughly",
  "grated",
  "peeled",
  "boneless",
  "skinless",
  "extra",
  "virgin",
  "optional",
  "thinly",
  "crushed",
  "toasted",
  "roasted",
  "seed",
  "leaf",
  "leave",
  "clove",
  "stick",
  "sprig",
  "pod",
  "piece",
  "breast",
  "thigh",
  "fillet",
  "strip",
  "cube",
  "slice",
  "bulb",
  "handful",
  "pinch",
  "can",
  "tin",
  "cut",
  "into",
  "of",
  "and",
  "to",
  "taste",
  "the",
  "a",
  "for",
  "serving",
  "garnish",
]);

/** Colours and kinds: they tell two ingredients apart, but steps often leave them out. */
const QUALIFIERS = new Set([
  "red",
  "green",
  "black",
  "white",
  "brown",
  "yellow",
  "sweet",
  "hot",
  "smoked",
  "light",
  "dark",
]);

interface Alternative {
  /** Words the step must mention. */
  key: string[];
  /** Every word of the name, for telling close matches apart. */
  all: string[];
}

/** "oil or ghee" → two alternatives; "chicken, bone-in, cut into pieces" → "chicken". */
function alternatives(name: string): Alternative[] {
  const head = name.replace(/\([^)]*\)/g, " ").split(",")[0] ?? "";
  return head
    .split(/\s+or\s+|\//i)
    .map((part) => {
      const all = ingredientWords(part).filter((w) => w.length > 1);
      const key = all.filter((w) => !SOFT.has(w) && !QUALIFIERS.has(w));
      return { key, all };
    })
    .filter((alt) => alt.key.length > 0);
}

interface Match {
  index: number;
  key: string;
  keyWords: string[];
  score: number;
}

/**
 * For each step, the indexes of the ingredients it mentions. Steps are read in order so that when
 * two ingredients fit equally well ("ground coriander" and "fresh coriander" for "the coriander"),
 * the one not used yet wins.
 */
export function ingredientsForSteps(steps: string[], ingredients: Ingredient[]): number[][] {
  const options = ingredients.map((ing) => alternatives(ing.name));
  const used = new Set<number>();
  return steps.map((step) => {
    const list = ingredientWords(step);
    // "corn starch" in a step should find "cornstarch" in the list.
    const words = new Set([...list, ...list.slice(1).map((w, i) => `${list[i]}${w}`)]);
    const matches: Match[] = [];
    options.forEach((alts, index) => {
      let best: Match | null = null;
      for (const alt of alts) {
        if (!alt.key.every((w) => words.has(w))) continue;
        const score = alt.all.filter((w) => words.has(w)).length;
        if (!best || score > best.score) best = { index, key: alt.key.join(" "), keyWords: alt.key, score };
      }
      if (best) matches.push(best);
    });

    // "ginger" when the step says "ginger paste" and the list also has "ginger paste": keep the paste.
    const specific = matches.filter(
      (m) =>
        !matches.some(
          (other) =>
            other !== m &&
            other.keyWords.length > m.keyWords.length &&
            m.keyWords.every((w) => other.keyWords.includes(w)),
        ),
    );

    // Same key words: keep the closest, then prefer ones not used in an earlier step.
    const groups = new Map<string, Match[]>();
    for (const m of specific) groups.set(m.key, [...(groups.get(m.key) ?? []), m]);
    const chosen: number[] = [];
    for (const group of groups.values()) {
      const top = Math.max(...group.map((m) => m.score));
      let keep = group.filter((m) => m.score === top);
      const fresh = keep.filter((m) => !used.has(m.index));
      if (fresh.length && fresh.length < keep.length) keep = fresh;
      chosen.push(...keep.map((m) => m.index));
    }
    chosen.sort((a, b) => a - b);
    for (const i of chosen) used.add(i);
    return chosen;
  });
}

export interface StepTimer {
  /** The words in the step, e.g. "8–10 minutes". */
  label: string;
  /** Seconds to count down: the short end of a range, so the cook checks early. */
  seconds: number;
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  "forty-five": 45,
  fifty: 50,
  sixty: 60,
  ninety: 90,
};

const NUM = String.raw`(?:\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔]|\s+\d\/\d)?|[½¼¾⅓⅔]|\d\/\d|forty-five|${Object.keys(WORD_NUMBERS)
  .filter((w) => w !== "forty-five")
  .join("|")})`;
const UNIT = String.raw`(seconds?|secs?|minutes?|mins?|hours?|hrs?)`;
const HOURS_AND_MINUTES = new RegExp(
  String.raw`\b(${NUM})\s*(?:hours?|hrs?)\s*(?:and\s+)?(${NUM})\s*(?:minutes?|mins?)\b`,
  "gi",
);
const SIMPLE = new RegExp(
  String.raw`\b(${NUM})(?:\s*(?:-|–|to|or)\s*(${NUM}))?\s*(?:more\s+|extra\s+|further\s+)?${UNIT}\b`,
  "gi",
);
const HALF_HOUR = /\bhalf an hour\b/gi;

function toNumber(raw: string): number | undefined {
  const word = WORD_NUMBERS[raw.toLowerCase()];
  if (word !== undefined) return word;
  return parseNumber(raw.replace(/\s+/g, " "));
}

function unitSeconds(unit: string): number {
  const u = unit.toLowerCase();
  if (u.startsWith("h")) return 3600;
  if (u.startsWith("m")) return 60;
  return 1;
}

/** Cooking times a step mentions, in the order they appear. Nothing over a day ("marinate overnight" isn't a timer). */
export function findTimers(step: string): StepTimer[] {
  const found: Array<StepTimer & { at: number; end: number }> = [];
  const taken = (at: number, end: number) => found.some((f) => at < f.end && end > f.at);

  for (const m of step.matchAll(HOURS_AND_MINUTES)) {
    const hours = toNumber(m[1] ?? "");
    const minutes = toNumber(m[2] ?? "");
    if (hours === undefined || minutes === undefined) continue;
    const at = m.index ?? 0;
    found.push({ label: m[0].trim(), seconds: Math.round(hours * 3600 + minutes * 60), at, end: at + m[0].length });
  }
  for (const m of step.matchAll(HALF_HOUR)) {
    const at = m.index ?? 0;
    if (!taken(at, at + m[0].length)) found.push({ label: m[0], seconds: 1800, at, end: at + m[0].length });
  }
  for (const m of step.matchAll(SIMPLE)) {
    const at = m.index ?? 0;
    const end = at + m[0].length;
    if (taken(at, end)) continue;
    const low = toNumber(m[1] ?? "");
    if (low === undefined || low <= 0) continue;
    const seconds = Math.round(low * unitSeconds(m[3] ?? ""));
    if (seconds < 10 || seconds > 24 * 3600) continue;
    found.push({ label: m[0].trim(), seconds, at, end });
  }
  return found.sort((a, b) => a.at - b.at).map(({ label, seconds }) => ({ label, seconds }));
}

/**
 * Roughly how long a recipe takes, from the times its steps mention plus a few minutes of getting
 * ready for each ingredient. Undefined when the steps name no times, because then it's only a guess.
 * A range counts at its short end, so this leans low; it's shown as "about".
 */
export function estimateMinutes(steps: string[], ingredientCount: number): number | undefined {
  let seconds = 0;
  for (const step of steps) for (const timer of findTimers(step)) seconds += timer.seconds;
  if (!seconds) return undefined;
  const total = seconds / 60 + Math.min(20, 5 + ingredientCount);
  return Math.max(5, Math.round(total / 5) * 5);
}

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** 480 → "8 min", 90 → "1 min 30 sec", 3600 → "1 hr". */
export function formatSpan(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : "", s ? `${s} sec` : ""].filter(Boolean).join(" ") || "0 sec";
}
