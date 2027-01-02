import Link from "next/link";
import { responsiveImage } from "@/lib/images";
import { FirstPhoto } from "./first-photo";
import { formatMinutes } from "@/lib/text";
import type { RecipeSummary } from "@/lib/types";

export function RecipeCard({
  recipe,
  have,
  missing,
  priority = false,
  className = "",
}: {
  recipe: RecipeSummary;
  have?: string[];
  missing?: string[];
  priority?: boolean;
  className?: string;
}) {
  const image = responsiveImage(recipe.image, "card");
  const Photo = priority ? FirstPhoto : "img";
  const needed = have && missing ? have.length + missing.length : 0;
  return (
    <li className={`group relative flex flex-col ${className}`}>
      <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-surface-3">
        {image ? (
          <Photo
            src={image.src}
            srcSet={image.srcSet}
            sizes={image.sizes}
            alt=""
            width={600}
            height={450}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : null}
      </div>
      <h3 className="mt-2.5 text-base leading-snug sm:mt-3 sm:text-lg">
        <Link href={`/recipe/${recipe.slug}`} className="after:absolute after:inset-0 group-hover:text-brand">
          {recipe.title}
        </Link>
      </h3>
      <p className="mt-0.5 flex flex-wrap gap-x-2.5 text-[0.8rem] text-muted sm:mt-1 sm:gap-x-3 sm:text-sm">
        {recipe.minutes ? (
          <span className="font-semibold text-ink">
            {recipe.minutesEstimated ? "About " : ""}
            {formatMinutes(recipe.minutes)}
          </span>
        ) : null}
        {recipe.cuisine ? <span>{recipe.cuisine}</span> : null}
        {recipe.category ? <span>{recipe.category}</span> : null}
      </p>
      {have && missing ? (
        <p className="mt-1.5 text-[0.85rem] leading-snug sm:text-sm">
          <span className="font-bold text-basil">
            You have {have.length} of {needed}
          </span>
          {missing.length ? (
            <span className="block text-muted">
              Need:{" "}
              {missing
                .slice(0, 3)
                .map((name) => (name.split(",")[0] ?? name).trim())
                .join(", ")
                .toLowerCase()}
              {missing.length > 3 ? ` and ${missing.length - 3} more` : ""}
            </span>
          ) : (
            <span className="block text-muted">Nothing else to buy.</span>
          )}
        </p>
      ) : null}
    </li>
  );
}

/** Two cards across on phones, three or four on wider screens. */
export function RecipeGrid({
  children,
  label,
  columns = 3,
}: {
  children: React.ReactNode;
  label?: string;
  columns?: 3 | 4;
}) {
  return (
    <ul
      aria-label={label}
      className={`grid grid-cols-2 gap-x-3 gap-y-7 sm:gap-x-6 sm:gap-y-9 ${columns === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
    >
      {children}
    </ul>
  );
}

/** A row you swipe through on phones; a normal grid from tablets up. */
export function RecipeRow({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <ul
      aria-label={label}
      className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-x-6 sm:gap-y-9 sm:overflow-visible sm:px-0 lg:grid-cols-4 [&::-webkit-scrollbar]:hidden"
    >
      {children}
    </ul>
  );
}

/** Class for a card inside a RecipeRow. */
export const ROW_ITEM = "w-[42%] shrink-0 snap-start sm:w-auto";
