"use client";

import { useSaved } from "@/lib/client/storage";
import { useHydrated } from "@/lib/client/use-hydrated";
import { PasteRecipe } from "./paste-recipe";
import { RecipeView } from "./recipe-view";

/**
 * A link that can't be imported right now. If this browser saved the recipe earlier it has a copy,
 * so the cook still gets their recipe; otherwise the page explains and offers to read pasted text.
 */
export function ImportFallback({ url, children }: { url: string; children: React.ReactNode }) {
  const { saved } = useSaved();
  const hydrated = useHydrated();
  const copy = hydrated ? saved.find((s) => s.key === `web:${url}`)?.recipe : undefined;

  if (copy) {
    return (
      <>
        <p role="status" className="mx-auto mt-6 max-w-6xl px-4 sm:px-6">
          <span className="block rounded-xl bg-brand-soft px-4 py-3 font-semibold">
            The site isn&apos;t sending this page right now, so this is the copy you saved.
          </span>
        </p>
        <RecipeView recipe={copy} />
      </>
    );
  }
  return (
    <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
      {children}
      <PasteRecipe heading="Have the page open? Paste the recipe text" />
    </div>
  );
}
