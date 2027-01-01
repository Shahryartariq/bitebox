"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { aiRequestId, keepAi, recipeKey } from "@/lib/client/storage";
import { parsePastedRecipe, PASTE_MAX } from "@/lib/import/pasted";

/**
 * For recipes on sites that don't let Bitebox read their pages: paste the text and cook from it.
 * The text is read in the browser and kept there, like an AI recipe; it isn't sent anywhere.
 */
export function PasteRecipe({ heading = "Or paste the recipe text" }: { heading?: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");

  return (
    <form
      className="mt-10 max-w-2xl rounded-2xl border border-line p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const recipe = parsePastedRecipe(text);
        if (!recipe) {
          setProblem(
            "Bitebox couldn't tell the ingredients from the steps. Put the title first, then the ingredients one per line under “Ingredients”, then the steps under “Method”.",
          );
          return;
        }
        keepAi(aiRequestId(recipe.title, []), recipe);
        router.push(`/create?saved=${encodeURIComponent(recipeKey(recipe))}`);
      }}
    >
      <h2 className="text-xl">{heading}</h2>
      <p className="mt-2 text-muted">
        Copy the recipe from the page, title, ingredients and steps, and paste it here. It stays in this browser; save
        it to keep it.
      </p>
      <label htmlFor="paste-recipe" className="sr-only">
        Recipe text
      </label>
      <textarea
        id="paste-recipe"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setProblem("");
        }}
        rows={7}
        maxLength={PASTE_MAX}
        placeholder={"Masala chai\n\nIngredients\n2 cups water\n2 tsp tea leaves\n…\n\nMethod\n1. Boil the water…"}
        className="field mt-3 min-h-40 resize-y"
      />
      <p role="alert" className="mt-2 text-sm font-semibold empty:hidden">
        {problem}
      </p>
      <button type="submit" className="btn btn-primary mt-3" disabled={!text.trim()}>
        Read this recipe
      </button>
    </form>
  );
}
