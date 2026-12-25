/**
 * Responsive recipe photos. Unsplash resizes and crops on its CDN (w, h, q); TheMealDB serves
 * fixed copies at 350px ("/medium"), 500px ("/large") and the 700px original. A srcset lets the
 * browser pick the smallest copy that is sharp on the visitor's screen, and keeps the preload
 * hints Next sends for prefetched pages small.
 */

export interface ImageSources {
  src: string;
  srcSet?: string;
  sizes?: string;
}

type Preset = {
  /** Unsplash widths to offer. */
  widths: number[];
  /** Height divided by width when the photo should be cropped (Unsplash only). */
  ratio?: number;
  /** Unsplash quality, 1–100 (default 60). */
  quality?: number;
  /** TheMealDB copies to offer. */
  mealdb: Array<"small" | "medium" | "large" | "original">;
  sizes: string;
};

export const IMAGE_PRESETS = {
  /** Recipe cards in 1–4 column grids. */
  card: {
    widths: [400, 600, 800],
    ratio: 3 / 4,
    mealdb: ["medium", "large", "original"],
    // Phones show cards at 46vw. Asking for a little less gets the 350px copy, still sharp at that
    // size and a third of the bytes: 24 of these load on a search page.
    sizes: "(min-width: 1024px) 280px, (min-width: 640px) 46vw, 32vw",
  },
  /** The big photo at the top of a recipe page. */
  hero: {
    widths: [640, 900, 1200],
    ratio: 3 / 4,
    mealdb: ["large", "original"],
    sizes: "(min-width: 1152px) 540px, (min-width: 768px) 46vw, 76vw",
  },
  /** Wide banners on listing pages. */
  banner: {
    widths: [480, 720, 960, 1280, 1600],
    ratio: 1 / 3,
    // A decorative wide photo: a little more compression is invisible here.
    quality: 50,
    mealdb: ["original"],
    sizes: "(min-width: 1152px) 1104px, (min-width: 640px) 94vw, 90vw",
  },
  /** The photo collage next to the home page search box. */
  collage: {
    widths: [300, 450, 600],
    mealdb: ["original"],
    sizes: "(min-width: 1152px) 260px, (min-width: 1024px) 22vw, 31vw",
  },
  /** Small square thumbnails (saved recipes). */
  thumb: {
    widths: [200, 300],
    ratio: 1,
    mealdb: ["small", "medium"],
    sizes: "96px",
  },
} satisfies Record<string, Preset>;

export type ImagePreset = keyof typeof IMAGE_PRESETS;

const MEALDB_WIDTH = { small: 150, medium: 350, large: 500, original: 700 } as const;

export function isUnsplash(url: string): boolean {
  return url.startsWith("https://images.unsplash.com/");
}

export function mealdbBase(url: string): string | undefined {
  if (!/^https:\/\/www\.themealdb\.com\/images\//.test(url)) return undefined;
  return url.replace(/\/(small|medium|large)$/, "");
}

/**
 * TheMealDB stopped shrinking "/medium" in 2026: for photos uploaded since, it's the full-size file
 * (about 150 KB, three times "/large"). The upload time is at the end of the file name.
 */
const MEDIUM_WORKS_UNTIL = Date.UTC(2026, 0, 1) / 1000;

function mealdbCopies(base: string, wanted: Preset["mealdb"]): Preset["mealdb"] {
  const uploaded = Number(/(\d{10})\.\w+$/.exec(base)?.[1] ?? 0);
  if (uploaded < MEDIUM_WORKS_UNTIL) return wanted;
  return [...new Set(wanted.map((size) => (size === "medium" ? "large" : size)))];
}

/** An Unsplash photo at a given width (and crop), at a quality that looks good on food. */
export function unsplashAt(url: string, width: number, ratio?: number, quality = 60): string {
  try {
    const u = new URL(url);
    u.searchParams.set("auto", "format");
    u.searchParams.set("fit", "crop");
    u.searchParams.set("w", String(width));
    if (ratio) u.searchParams.set("h", String(Math.round(width * ratio)));
    else u.searchParams.delete("h");
    u.searchParams.set("q", String(quality));
    return u.toString();
  } catch {
    return url;
  }
}

/** src, srcSet and sizes for an <img>. Unknown hosts (imported recipes) get the plain URL. */
export function responsiveImage(
  url: string | undefined,
  preset: ImagePreset,
  ratio?: number,
): ImageSources | undefined {
  if (!url) return undefined;
  const p: Preset = IMAGE_PRESETS[preset];
  if (isUnsplash(url)) {
    const crop = ratio ?? p.ratio;
    const srcSet = p.widths.map((w) => `${unsplashAt(url, w, crop, p.quality)} ${w}w`).join(", ");
    return {
      src: unsplashAt(url, p.widths[Math.min(1, p.widths.length - 1)]!, crop, p.quality),
      srcSet,
      sizes: p.sizes,
    };
  }
  const base = mealdbBase(url);
  if (base) {
    const copy = (size: keyof typeof MEALDB_WIDTH) => (size === "original" ? base : `${base}/${size}`);
    const sizes = mealdbCopies(base, p.mealdb);
    const srcSet = sizes.map((size) => `${copy(size)} ${MEALDB_WIDTH[size]}w`).join(", ");
    return { src: copy(sizes[sizes.length - 1]!), srcSet, sizes: p.sizes };
  }
  return { src: url };
}
