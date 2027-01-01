"use client";

import Link from "next/link";
import { useRecent } from "@/lib/client/storage";
import { useHydrated } from "@/lib/client/use-hydrated";
import { responsiveImage } from "@/lib/images";
import { ROW_ITEM, RecipeRow } from "./recipe-card";

/** Recipes this browser opened lately, so people can get back to the one they were cooking. */
export function RecentRow({ className = "", limit = 8 }: { className?: string; limit?: number }) {
  const { recent, clear } = useRecent();
  const mounted = useHydrated();
  if (!mounted || !recent.length) return null;
  return (
    <section aria-labelledby="recent-title" className={className}>
      <div className="mb-5 flex items-end justify-between gap-3">
        <h2 id="recent-title" className="section-title">
          Recently viewed
        </h2>
        <button
          type="button"
          onClick={clear}
          className="py-1 text-sm font-semibold text-muted underline hover:text-ink"
          aria-label="Clear recently viewed"
        >
          Clear
        </button>
      </div>
      <RecipeRow label="Recently viewed">
        {recent.slice(0, limit).map((r) => {
          const image = responsiveImage(r.image, "card");
          return (
            <li key={r.key} className={`group relative flex flex-col ${ROW_ITEM}`}>
              <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-surface-3">
                {image ? (
                  <img
                    src={image.src}
                    srcSet={image.srcSet}
                    sizes={image.sizes}
                    alt=""
                    width={600}
                    height={450}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                ) : (
                  <span className="grid size-full place-items-center text-sm font-semibold text-muted">
                    {r.key.startsWith("ai:")
                      ? "Written by AI"
                      : r.key.startsWith("own:")
                        ? "Pasted by you"
                        : "No photo"}
                  </span>
                )}
              </div>
              <h3 className="mt-2.5 text-base leading-snug sm:text-lg">
                <Link href={r.href} className="after:absolute after:inset-0 group-hover:text-brand">
                  {r.title}
                </Link>
              </h3>
            </li>
          );
        })}
      </RecipeRow>
    </section>
  );
}
