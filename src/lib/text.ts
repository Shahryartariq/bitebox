/** Lowercase, strip accents and punctuation, collapse spaces. */
export function normalize(input: string): string {
  return input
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

/** Very small English singularizer, good enough to match "tomatoes" with "tomato". */
export function singular(word: string): string {
  if (word.length <= 3) return word;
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

/** Spellings people use for the same dish or ingredient, mapped to one word for search. */
const SEARCH_SYNONYMS: Record<string, string> = {
  daal: "dal",
  dhal: "dal",
  dahl: "dal",
  kabab: "kebab",
  kabob: "kebab",
  kebabs: "kebab",
  kababs: "kebab",
  biriyani: "biryani",
  briyani: "biryani",
  yoghurt: "yogurt",
  eggplant: "aubergine",
  brinjal: "aubergine",
  baingan: "aubergine",
  zucchini: "courgette",
  cilantro: "coriander",
  shrimp: "prawn",
  shrimps: "prawn",
  garbanzo: "chickpea",
  chana: "chickpea",
  chole: "chickpea",
  chawal: "rice",
  murgh: "chicken",
  murghi: "chicken",
  mutton: "lamb",
  gosht: "lamb",
  bakra: "lamb",
  kadhai: "karahi",
  kadai: "karahi",
  karhai: "karahi",
  pulao: "pilaf",
  pulav: "pilaf",
  pilau: "pilaf",
  plov: "pilaf",
  // Roman Urdu names for ingredients, so "aloo" finds potato recipes and the other way round.
  aloo: "potato",
  alu: "potato",
  pyaz: "onion",
  piyaz: "onion",
  pyaaz: "onion",
  tamatar: "tomato",
  adrak: "ginger",
  lehsan: "garlic",
  lehsun: "garlic",
  lahsan: "garlic",
  dhaniya: "coriander",
  dhania: "coriander",
  haldi: "turmeric",
  mirch: "chilli",
  mirchi: "chilli",
  chili: "chilli",
  chile: "chilli",
  chillies: "chilli",
  chilies: "chilli",
  dahi: "yogurt",
  anda: "egg",
  anday: "egg",
  ande: "egg",
  palak: "spinach",
  gobi: "cauliflower",
  gobhi: "cauliflower",
  matar: "pea",
  mattar: "pea",
  gajar: "carrot",
  bhindi: "okra",
  machli: "fish",
  machhli: "fish",
  jhinga: "prawn",
  masoor: "lentil",
  moong: "lentil",
  namak: "salt",
  cheeni: "sugar",
  doodh: "milk",
  makhan: "butter",
  zeera: "cumin",
  jeera: "cumin",
  elaichi: "cardamom",
  darchini: "cinnamon",
  methi: "fenugreek",
  saunf: "fennel",
  imli: "tamarind",
  sabzi: "vegetable",
  pudina: "mint",
  podina: "mint",
  nimbu: "lemon",
  kaddu: "pumpkin",
  shaljam: "turnip",
  sooji: "semolina",
  suji: "semolina",
  seviyan: "vermicelli",
  sewaiyan: "vermicelli",
};

/** Every spelling search already understands; also used to correct typos. */
export const KNOWN_SPELLINGS: readonly string[] = Object.keys(SEARCH_SYNONYMS);

const GROUND_MEAT = /\b(?:minced|ground) (beef|lamb|mutton|goat|pork|chicken|turkey|veal|meat|gosht)\b/g;

/**
 * "ground beef", "minced beef", "beef mince" and "beef keema" are the same thing. Only for meat:
 * "ground cumin" and "minced garlic" are not keema, and neither are mince pies.
 */
function foldMince(text: string): string {
  return text.replace(GROUND_MEAT, "$1 keema").replace(/\b(?:mince|qeema|kheema)\b(?! pies?\b)/g, "keema");
}

export function tokens(input: string): string[] {
  return foldMince(normalize(input))
    .split(" ")
    .filter((t) => t && !STOP_WORDS.has(t))
    .map((t) => SEARCH_SYNONYMS[t] ?? t)
    .map(singular);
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
  return decodeEntities(input.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " "))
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
