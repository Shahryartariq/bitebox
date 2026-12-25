import { INGREDIENT_SPELLINGS, readUrdu } from "./spelling";

/** Lowercase, strip accents and punctuation, collapse spaces. Urdu words become the English or Roman ones. */
export function normalize(input: string): string {
  return readUrdu(input)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function slugify(input: string): string {
  return normalize(input).replace(/\s+/g, "-").slice(0, 80) || "recipe";
}

/** Plurals the rules below would cut in the wrong place. */
const IRREGULAR: Record<string, string> = {
  brioches: "brioche",
  brownies: "brownie",
  calves: "calf",
  ceviches: "ceviche",
  cookies: "cookie",
  halves: "half",
  leaves: "leaf",
  loaves: "loaf",
  molasses: "molasses",
  quiches: "quiche",
  shoes: "shoe",
  smoothies: "smoothie",
  veggies: "veggie",
};

/** Very small English singularizer, good enough to match "tomatoes" with "tomato". */
export function singular(word: string): string {
  if (word.length <= 3) return word;
  if (Object.hasOwn(IRREGULAR, word)) return IRREGULAR[word]!;
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(oes|ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1);
  return word;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "the",
  "of",
  "with",
  "in",
  "on",
  "for",
  "to",
  "or",
  "my",
  "some",
  "recipe",
  "recipes",
  "how",
  "make",
  "easy",
  "best",
  "quick",
]);

/** Spellings people use for the same dish, on top of the ingredient names. */
const SEARCH_SPELLINGS: Record<string, string> = {
  ...INGREDIENT_SPELLINGS,
  daal: "dal",
  dhal: "dal",
  dahl: "dal",
  kabab: "kebab",
  kabob: "kebab",
  biriyani: "biryani",
  briyani: "biryani",
  kadhai: "karahi",
  kadai: "karahi",
  karhai: "karahi",
  pulao: "pilaf",
  pulav: "pilaf",
  pilau: "pilaf",
  plov: "pilaf",
};

/** The word Bitebox uses for one that has other spellings, singular or plural. */
export function respell(word: string, spellings: Record<string, string>): string {
  if (Object.hasOwn(spellings, word)) return spellings[word]!;
  const one = singular(word);
  return Object.hasOwn(spellings, one) ? spellings[one]! : one;
}

/** Every spelling search already understands; also used to correct typos. */
export const KNOWN_SPELLINGS: readonly string[] = Object.keys(SEARCH_SPELLINGS);

const GROUND_MEAT = /\b(?:minced|ground) (beef|lamb|mutton|goat|pork|chicken|turkey|veal|meat|gosht)\b/g;

/**
 * "ground beef", "minced beef", "beef mince" and "beef keema" are the same thing. Only for meat:
 * "ground cumin" and "minced garlic" are not keema, and neither are mince pies.
 */
function foldMince(text: string): string {
  return text.replace(GROUND_MEAT, "$1 keema").replace(/\b(?:mince|qeema|kheema)\b(?! pies?\b)/g, "keema");
}

/** Someone who searches only for "quick" or "easy recipes" wants something fast. */
export function wantsQuick(input: string): boolean {
  return !tokens(input).length && /\b(?:quick|easy)\b/.test(normalize(input));
}

export function tokens(input: string): string[] {
  return foldMince(normalize(input))
    .split(" ")
    .filter((t) => t && !STOP_WORDS.has(t))
    .flatMap((t) => respell(t, SEARCH_SPELLINGS).split(" "));
}

/** True when the text looks like a web address the user pasted. */
export function looksLikeUrl(input: string): boolean {
  const value = input.trim();
  if (/\s/.test(value)) return false;
  return /^https?:\/\//i.test(value) || /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*/i.test(value);
}

/**
 * The link in what someone pasted. Phones often share a title and a link together
 * ("Chicken karahi https://…"), so a full address inside other text counts too.
 */
export function findUrl(input: string): string | undefined {
  if (looksLikeUrl(input)) return toUrl(input);
  return /https?:\/\/[^\s<>"]+/i.exec(input)?.[0].replace(/[).,;!?]+$/, "");
}

export function toUrl(input: string): string {
  const value = input.trim();
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** Decode the HTML entities that show up in recipe text from web pages. */
export function decodeEntities(input: string): string {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
    frac12: "½",
    frac14: "¼",
    frac34: "¾",
    deg: "°",
    ndash: "–",
    mdash: "—",
    rsquo: "’",
    lsquo: "‘",
    rdquo: "”",
    ldquo: "“",
    hellip: "…",
    eacute: "é",
    egrave: "è",
    ccedil: "ç",
    ntilde: "ñ",
    uuml: "ü",
    ouml: "ö",
    auml: "ä",
    times: "×",
  };
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+[0-9]*);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : match;
    }
    return named[code.toLowerCase()] ?? match;
  });
}

/** Strip tags and decode entities; collapse whitespace. */
export function plainText(input: string): string {
  return decodeEntities(
    input
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/(?:<[^>]*>)+(?=[.,;:!?)])/g, "")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/[ \t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** "PT1H20M" → "1 hr 20 min". Returns undefined for anything it can't read. */
export function formatDuration(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+(?:\.\d+)?S)?)?$/i.exec(iso.trim());
  if (!m) return undefined;
  const days = Number(m[1] ?? 0);
  const hours = Number(m[2] ?? 0) + days * 24;
  const minutes = Number(m[3] ?? 0);
  const totalMinutes = hours * 60 + minutes;
  if (totalMinutes <= 0) return undefined;
  const h = Math.floor(totalMinutes / 60);
  const min = totalMinutes % 60;
  return [h ? `${h} hr` : "", min ? `${min} min` : ""].filter(Boolean).join(" ");
}

export function truncate(input: string, max: number): string {
  return input.length <= max ? input : `${input.slice(0, max - 1).trimEnd()}…`;
}

/** A dish name guessed from a recipe link: ".../recipe/16354/easy-meatloaf/" → "Easy meatloaf". */
export function titleFromUrl(url: string): string | undefined {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    for (const part of parts.reverse()) {
      const words = decodeURIComponent(part)
        .replace(/\.[a-z]{2,5}$/i, "")
        .split(/[-_+]+/)
        .filter((w) => /[a-z]/i.test(w) && !/^\d+$/.test(w) && !/^(recipes?|index|amp)$/i.test(w));
      if (words.length >= 1 && words.join(" ").length >= 4) {
        const text = words.join(" ").toLowerCase().slice(0, 80);
        return text.charAt(0).toUpperCase() + text.slice(1);
      }
    }
  } catch {
    /* not a URL */
  }
  return undefined;
}

/** 45 → "45 min", 90 → "1 hr 30 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
}
