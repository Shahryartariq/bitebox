"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { GeneratedRecipe } from "@/lib/ai/schemas";
import { AiError, fetchAiRecipe } from "@/lib/client/ai";
import { recipeFromLink } from "@/lib/client/share-link";
import { aiRequestId, findKeptAi, keepAi, recipeKey, useKeptAi, useSaved } from "@/lib/client/storage";
import { useHydrated } from "@/lib/client/use-hydrated";
import type { Recipe } from "@/lib/types";
import { RecipeView } from "./recipe-view";

function toRecipe(prompt: string, g: GeneratedRecipe): Recipe {
  return {
    source: { kind: "ai", prompt },
    title: g.title,
    summary: g.summary,
    cuisine: g.cuisine || undefined,
    servings: g.servings,
    totalTime: g.totalTime,
    tags: [],
    ingredients: g.ingredients,
    steps: g.steps,
    tips: g.tips,
  };
}

type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; recipe: Recipe }
  | { status: "error"; message: string };

function Writing({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="space-y-4">
      <p className="font-semibold">{children}</p>
      <div className="h-10 w-2/3 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-4 w-full animate-pulse rounded bg-surface-2" />
      <div className="h-4 w-5/6 animate-pulse rounded bg-surface-2" />
      <div className="h-4 w-4/6 animate-pulse rounded bg-surface-2" />
    </div>
  );
}

/** What a kept recipe is filed under: the request for an AI recipe, the title for a pasted one. */
const requestFor = (recipe: Recipe) =>
  aiRequestId(recipe.source.kind === "ai" ? recipe.source.prompt : recipe.title, []);

export function CreateRecipe({
  prompt,
  have,
  savedKey,
  shared,
}: {
  prompt: string;
  have: string[];
  savedKey?: string;
  /** A recipe someone shared, packed into the link. */
  shared?: string;
}) {
  const router = useRouter();
  const { saved } = useSaved();
  const kept = useKeptAi();
  const hydrated = useHydrated();
  const [state, setState] = useState<State>({ status: "idle" });
  const [draft, setDraft] = useState(prompt);
  const [attempt, setAttempt] = useState(0);
  const started = useRef<string | null>(null);
  /** undefined while the link is being read, null when it can't be. */
  const [sharedRecipe, setSharedRecipe] = useState<Recipe | null | undefined>(undefined);

  useEffect(() => {
    if (!shared) return;
    let current = true;
    void recipeFromLink(shared).then((recipe) => {
      if (!current) return;
      // Keep a copy, so the recipe is still here after a reload without the long link.
      if (recipe) keepAi(requestFor(recipe), recipe);
      setSharedRecipe(recipe);
    });
    return () => {
      current = false;
    };
  }, [shared]);

  // Opening an AI recipe again: it lives only in this browser, saved or among the last ones written.
  const savedRecipe = savedKey
    ? (saved.find((s) => s.key === savedKey)?.recipe ?? kept.find((k) => recipeKey(k.recipe) === savedKey)?.recipe)
    : undefined;
  const request = aiRequestId(prompt, have);

  // Un-saving a recipe while looking at it shouldn't make it disappear.
  useEffect(() => {
    if (savedRecipe && savedRecipe.source.kind !== "web") keepAi(requestFor(savedRecipe), savedRecipe);
  }, [savedRecipe]);

  useEffect(() => {
    if (savedKey || shared || !prompt) return;
    // Coming back to this page shows the recipe that was already written, not a new one.
    if (attempt === 0 && findKeptAi(request)) return;
    const runKey = `${request}|${attempt}`;
    if (started.current === runKey) return;
    started.current = runKey;
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAiRecipe(prompt, have, controller.signal)
      .then((g) => {
        const recipe = toRecipe(prompt, g);
        keepAi(request, recipe);
        setState({ status: "done", recipe });
      })
      .catch((error: Error) => {
        if (error.name === "AbortError") return;
        setState({
          status: "error",
          message: error instanceof AiError ? error.message : "A recipe couldn't be written.",
        });
      });
    return () => {
      controller.abort();
      started.current = null;
    };
    // have is part of request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prompt, request, savedKey, shared, attempt]);

  if (shared) {
    if (sharedRecipe) return <RecipeView key={recipeKey(sharedRecipe)} recipe={sharedRecipe} />;
    if (sharedRecipe === undefined) return <div className="h-[60dvh]" aria-hidden="true" />;
    return (
      <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
        <h1 className="text-4xl sm:text-5xl">This link is incomplete</h1>
        <p className="mt-4 text-muted">
          A shared recipe travels inside its link, and part of this one is missing. Ask for the link again, and copy all
          of it.
        </p>
        <Link href="/search" className="btn btn-quiet mt-6">
          Find a recipe
        </Link>
      </div>
    );
  }

  if (savedKey) {
    if (savedRecipe) return <RecipeView key={savedKey} recipe={savedRecipe} />;
    if (!hydrated) return <div className="h-[60dvh]" aria-hidden="true" />;
    return (
      <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
        <h1 className="text-4xl sm:text-5xl">Recipe not found</h1>
        <p className="mt-4 text-muted">
          AI and pasted recipes are kept only in the browser they were made in. This one isn&apos;t here. Ask whoever
          has it to tap Share, which sends a link with the whole recipe inside.
        </p>
        <Link href="/saved" className="btn btn-quiet mt-6">
          Back to saved recipes
        </Link>
      </div>
    );
  }

  const lastVersion = kept.find((k) => k.request === request)?.recipe;
  const recipe =
    state.status === "done"
      ? state.recipe
      : state.status === "idle" && attempt === 0 && prompt
        ? lastVersion
        : undefined;

  if (recipe) {
    return (
      <>
        <RecipeView key={recipeKey(recipe)} recipe={recipe} />
        <div className="mx-auto mt-10 max-w-6xl px-4 sm:px-6" data-print="hide">
          <button type="button" className="btn btn-quiet" onClick={() => setAttempt((n) => n + 1)}>
            Write a different version
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-12 sm:px-6">
      <h1 className="text-4xl sm:text-5xl">Write a recipe with AI</h1>
      <form
        className="mt-6 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          const q = draft.trim();
          if (q)
            router.push(
              `/create?q=${encodeURIComponent(q)}${have.length ? `&have=${encodeURIComponent(have.join(","))}` : ""}`,
            );
        }}
      >
        <label htmlFor="ai-prompt" className="sr-only">
          What do you want to cook?
        </label>
        <input
          id="ai-prompt"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Chicken karahi for 4, not too spicy"
          maxLength={140}
          className="field"
        />
        <button type="submit" className="btn btn-primary shrink-0" disabled={state.status === "loading"}>
          Write recipe
        </button>
      </form>
      {have.length ? (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Using what you have">
          {have.map((h) => (
            <li key={h} className="chip chip-have">
              {h}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-10" aria-live="polite">
        {state.status === "loading" ? (
          <Writing>
            Writing a recipe for “{prompt}”…{" "}
            <span className="font-normal text-muted">This can take up to half a minute.</span>
          </Writing>
        ) : null}
        {state.status === "error" ? (
          <div role="alert" className="rounded-xl border border-brand/50 p-5">
            <p>{state.message}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
              {lastVersion ? (
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() => setState({ status: "done", recipe: lastVersion })}
                >
                  Back to the last version
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        {state.status === "idle" && !prompt ? (
          <p className="max-w-prose text-muted">
            Describe a dish, a craving, or what&apos;s in your fridge. Your last 20 AI recipes are kept in this browser;
            save the ones you want for good.
          </p>
        ) : null}
      </div>
    </div>
  );
}
