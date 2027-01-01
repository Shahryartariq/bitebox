"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Scale } from "@/lib/ai/quick-asks";
import { compactRecipe } from "@/lib/ai/compact";
import type { CookingInput, RecipeRef } from "@/lib/ai/schemas";
import { closeLayer, openLayer, setRecipeOnPage, useLayer } from "@/lib/client/layers";
import { recipeToLink } from "@/lib/client/share-link";
import {
  forgetOldSessions,
  recipeKey,
  recordView,
  useCooked,
  useCookSession,
  useNotes,
  usePantry,
  useSaved,
  useShoppingList,
} from "@/lib/client/storage";
import { ingredientsForSteps } from "@/lib/cook";
import { responsiveImage } from "@/lib/images";
import { isBasicIngredient, isFreeIngredient, mentionsAmount, pantryCovers, scaleMeasure } from "@/lib/ingredients";
import { previewName, previewParts, photoNames } from "@/lib/preview";
import { shoppingText } from "@/lib/shopping";
import { hasAmount, isLeftOut, LEFT_OUT, swapItem, swapText } from "@/lib/swaps";
import { hostname, slugify } from "@/lib/text";
import type { Ingredient, Recipe } from "@/lib/types";
import { AdSlot } from "./ad-slot";
import { CookMode } from "./cook-mode";
import { AskSheet, KitchenHelper, useKitchenHelper } from "./kitchen-helper";
import { RecipePreview } from "./recipe-preview";
import { SwapDialog } from "./swap-dialog";

const SCALES: Array<{ value: Scale; label: string }> = [
  { value: 0.5, label: "Half" },
  { value: 1, label: "Normal" },
  { value: 2, label: "Double" },
  { value: 3, label: "Triple" },
];

function toRef(recipe: Recipe): RecipeRef {
  const source = recipe.source;
  if (source.kind === "mealdb") return { kind: "mealdb", id: source.id };
  if (source.kind === "bitebox") return { kind: "bitebox", id: source.id };
  if (source.kind === "web") return { kind: "web", url: source.url };
  // AI and pasted recipes only exist here, so the recipe itself goes with the question.
  return { kind: "ai", recipe: compactRecipe(recipe) };
}

/** An imported recipe as this browser has it, for when its site stops sending the page. */
function toCopy(recipe: Recipe): RecipeRef | undefined {
  const source = recipe.source;
  return source.kind === "web" ? { kind: "web", url: source.url, recipe: compactRecipe(recipe) } : undefined;
}

/** How the shopping list writes a name, so the two can be compared. */
const listName = (name: string) => name.trim().slice(0, 120).toLowerCase();

function hrefFor(recipe: Recipe): string {
  const source = recipe.source;
  if (source.kind === "mealdb") return `/recipe/${source.id}-${slugify(recipe.title)}`;
  if (source.kind === "bitebox") return `/recipe/${source.id}`;
  if (source.kind === "web") return `/import?url=${encodeURIComponent(source.url)}`;
  return `/create?saved=${encodeURIComponent(recipeKey(recipe))}`;
}

/** The whole recipe as text, for recipes too long to travel in a link. */
function recipeAsText(recipe: Recipe, items: string[]): string {
  return [
    recipe.title,
    [recipe.totalTime, recipe.servings].filter(Boolean).join(" · "),
    "",
    "Ingredients",
    ...items.map((i) => `• ${i}`),
    "",
    "Method",
    ...recipe.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    recipe.source.kind === "ai" ? "Written by AI on Bitebox" : "Shared from Bitebox",
  ].join("\n");
}

function Icon({
  name,
  className = "size-5 shrink-0",
}: {
  name: "clock" | "people" | "globe" | "bowl" | "swap" | "play" | "spark" | "layers";
  className?: string;
}) {
  const paths = {
    clock: <path d="M10 5.5V10l3 2M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0z" />,
    people: (
      <path d="M7 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 0c-2.8 0-5 1.8-5 4.5V15h10v-1.5C12 10.8 9.8 9 7 9zm6-6.5a3 3 0 0 1 0 6m2 6.5h3v-1.5c0-2.3-1.6-4-3.8-4.4" />
    ),
    globe: (
      <path d="M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0zM2.5 10h15M10 2.5c2 2 3 4.6 3 7.5s-1 5.5-3 7.5c-2-2-3-4.6-3-7.5s1-5.5 3-7.5z" />
    ),
    bowl: (
      <path d="M2.5 9.5h15a7.5 7.5 0 0 1-15 0zM6 6.5c0-1.5 1-1.5 1-3M10 6.5c0-1.5 1-1.5 1-3M14 6.5c0-1.5 1-1.5 1-3" />
    ),
    swap: <path d="M3.5 7h12l-3-3M16.5 13h-12l3 3" />,
    play: <path d="M6.5 4.5v11l9-5.5z" />,
    layers: <path d="M10 3l7 3.5-7 3.5-7-3.5zM3 10l7 3.5 7-3.5M3 13.5l7 3.5 7-3.5" />,
    spark: (
      <path d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4-4.4-1.6 4.4-1.6zM15.5 13l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    ),
  };
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function RecipeView({ recipe, adSlot }: { recipe: Recipe; adSlot?: string }) {
  const ref = useMemo(() => toRef(recipe), [recipe]);
  const copy = useMemo(() => toCopy(recipe), [recipe]);
  const key = recipeKey(recipe);
  const { isSaved, toggle } = useSaved();
  const { pantry } = usePantry();
  const list = useShoppingList();
  const { notes, setNote } = useNotes();
  const { cooked, markCooked, undo: undoCooked } = useCooked();
  const [listNote, setListNote] = useState("");
  // Amounts, ticks, swaps and the current step are kept for a day, so checking the shopping list
  // or locking the phone doesn't lose the cook's place.
  const { session, update, reset } = useCookSession(key);
  const { scale, ticks: overrides, swaps } = session;
  const [swapFor, setSwapFor] = useState<{ index: number; ingredient: Ingredient } | null>(null);
  const [shareNote, setShareNote] = useState("");
  /** Phones show ingredients or method; wider screens show both side by side. */
  const [panel, setPanel] = useState<"ingredients" | "method">("ingredients");
  const askOpen = useLayer("ask");
  const swapOpen = useLayer("swap");
  const cookOpen = useLayer("cook") && recipe.steps.length > 0;
  const previewOpen = useLayer("preview");
  const switchRef = useRef<HTMLDivElement>(null);

  const fromPantry = useMemo(
    () => recipe.ingredients.map((ing) => pantry.some((p) => pantryCovers(p, ing.name))),
    [pantry, recipe.ingredients],
  );
  const href = hrefFor(recipe);
  // Ticked off on the shopping list for this recipe: it's been bought, so the cook has it now.
  const bought = useMemo(() => {
    const names = new Set(
      list.items.filter((li) => li.done && li.recipe?.href === href).map((li) => listName(li.name)),
    );
    return recipe.ingredients.map((ing) => names.has(listName(ing.name)));
  }, [list.items, href, recipe.ingredients]);
  // A swapped ingredient counts as one the cook has, unless they untick it.
  const checked = recipe.ingredients.map(
    (_, i) => overrides[i] ?? (Boolean(swaps[i]) || fromPantry[i] || bought[i]) ?? false,
  );
  const countable = recipe.ingredients.map((ing, i) => ({ ing, i })).filter(({ ing }) => !isFreeIngredient(ing.name));
  const haveCount = countable.filter(({ i }) => checked[i]).length;
  const saved = isSaved(key);
  const isAi = recipe.source.kind === "ai";
  /** Only in this browser: nothing on the server to link to. */
  const isOwn = isAi || recipe.source.kind === "pasted";
  const image = responsiveImage(recipe.image, "hero");
  const perStep = useMemo(() => ingredientsForSteps(recipe.steps, recipe.ingredients), [recipe]);
  const note = notes[key]?.text ?? "";
  const made = cooked[key];

  // Remember the visit for "Recently viewed".
  useEffect(() => {
    recordView({ key, title: recipe.title, image: recipe.image, href });
  }, [key, recipe.title, recipe.image, href]);

  useEffect(forgetOldSessions, []);

  // After a reload the page no longer knows which ingredient the swaps were for.
  useEffect(() => closeLayer("swap"), []);

  useEffect(() => {
    setRecipeOnPage(href);
    return () => setRecipeOnPage(null);
  }, [href]);
  // What to buy: everything not ticked, except salt, pepper, oil and water.
  const missing = countable.filter(({ ing, i }) => !checked[i] && !isBasicIngredient(ing.name));
  const toBuy = missing.map(({ ing }) => ({
    text: shoppingText(scaleMeasure(ing.measure, scale), ing.name).slice(0, 120),
    name: ing.name,
  }));
  const onList = list.items.filter((li) => !li.done && li.recipe?.href === href);
  const sameName = (li: { name: string }, b: { name: string }) => listName(li.name) === listName(b.name);
  const notOnList = toBuy.filter((b) => !onList.some((li) => sameName(li, b))).length;
  const amountsMatch = toBuy.every((b) => onList.some((li) => sameName(li, b) && li.text === b.text.trim()));
  const allOnList = toBuy.length > 0 && notOnList === 0;

  function addMissing() {
    const { added, updated } = list.add(toBuy.map((b) => ({ ...b, recipe: { title: recipe.title, href } })));
    setListNote(
      added
        ? `Added ${added} to your shopping list.`
        : updated
          ? `Updated ${updated} ${updated === 1 ? "amount" : "amounts"} on your shopping list.`
          : "Your shopping list already has these.",
    );
  }

  function setScale(next: Scale) {
    update(() => ({ scale: next }));
    setListNote("");
  }

  const cooking = useMemo<CookingInput>(
    () => ({
      scale,
      swaps: Object.entries(swaps)
        .map(([i, swap]) => {
          const ing = recipe.ingredients[Number(i)];
          if (!ing) return null;
          return {
            from: ing.name.slice(0, 160),
            to: isLeftOut(swap) ? LEFT_OUT : swapText(swap, scale).slice(0, 160),
          };
        })
        .filter((s): s is { from: string; to: string } => Boolean(s?.from && s.to))
        .slice(0, 20),
    }),
    [scale, swaps, recipe.ingredients],
  );
  const helper = useKitchenHelper(ref, key, cooking, copy);

  /** The main ingredients for the preview, with the cook's amounts and swaps. */
  const parts = useMemo(() => {
    const shown = recipe.ingredients.map((ing, i) => {
      const swap = swaps[i];
      if (!swap) return { ...ing, measure: scaleMeasure(ing.measure, scale) };
      // Left out: an empty name keeps its place in the list, and the preview skips it.
      if (isLeftOut(swap)) return { measure: "", name: "" };
      return { measure: hasAmount(swap) ? swapText(swap, scale) : "", name: swap.swap };
    });
    return previewParts(shown, perStep).map((part) =>
      swaps[part.index]
        ? {
            ...part,
            name: previewName(swaps[part.index]!.swap),
            measure: "",
            photos: photoNames(swaps[part.index]!.swap),
          }
        : part,
    );
  }, [recipe.ingredients, swaps, scale, perStep]);

  /** Each ingredient as the cook will use it: scaled, with any swap applied. */
  const items = useMemo(
    () =>
      recipe.ingredients.map((ing, i) => {
        const swap = swaps[i];
        if (swap) return swapItem(swap, ing, scale);
        return [scaleMeasure(ing.measure, scale), ing.name].filter(Boolean).join(" ");
      }),
    [recipe.ingredients, swaps, scale],
  );

  const page = Math.min(session.page, recipe.steps.length + 1);
  const midway = page > 0 && page <= recipe.steps.length;
  const setPage = useCallback((next: number) => update(() => ({ page: next })), [update]);

  function startCooking() {
    // Finished last time: begin again. Stopped halfway: carry on.
    if (!midway && page > 0) setPage(0);
    openLayer("cook");
  }

  function showPanel(next: "ingredients" | "method") {
    setPanel(next);
    // Keep the switch at the top so the new list starts on screen.
    const bar = switchRef.current;
    if (bar && bar.getBoundingClientRect().top <= 80) {
      window.scrollTo({ top: window.scrollY + bar.parentElement!.getBoundingClientRect().top - 61 });
    }
  }

  const facts = [
    recipe.totalTime ? { icon: "clock" as const, label: "Time", value: recipe.totalTime } : null,
    recipe.servings ? { icon: "people" as const, label: "Makes", value: scaleMeasure(recipe.servings, scale) } : null,
    recipe.cuisine ? { icon: "globe" as const, label: "Cuisine", value: recipe.cuisine } : null,
    recipe.category ? { icon: "bowl" as const, label: "Type", value: recipe.category } : null,
  ].filter((f): f is NonNullable<typeof f> => f !== null);

  async function share() {
    // An AI or pasted recipe isn't on the server, so its link carries the recipe itself. One too
    // long for a link goes as text.
    const code = isOwn ? await recipeToLink(recipe) : null;
    const url = code ? `${window.location.origin}/create?r=${code}` : window.location.href.split("#")[0]!;
    const asText = isOwn && !code;
    const text = asText ? recipeAsText(recipe, items) : "";
    try {
      if (navigator.share) {
        await navigator.share(asText ? { title: recipe.title, text } : { title: recipe.title, url });
        return;
      }
      await navigator.clipboard.writeText(asText ? text : url);
      setShareNote(asText ? "Recipe copied. Paste it anywhere." : "Link copied");
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setShareNote(asText ? "Couldn't share this recipe." : "Couldn't share. Copy the address bar instead.");
    }
    setTimeout(() => setShareNote(""), 2500);
  }

  const startButton = recipe.steps.length ? (
    <button type="button" onClick={startCooking} className="btn btn-primary min-h-12 px-6 text-lg">
      <Icon name="play" className="size-5" />
      {midway ? `Continue from step ${page}` : "Start cooking"}
    </button>
  ) : null;
  const amounts = scale === 1 ? undefined : SCALES.find((s) => s.value === scale)?.label;
  const changed = scale !== 1 || page > 0 || Object.keys(overrides).length > 0 || Object.keys(swaps).length > 0;

  return (
    <article className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <header className="grid items-center gap-6 md:grid-cols-2 md:gap-8">
        <figure>
          {image ? (
            <img
              src={image.src}
              srcSet={image.srcSet}
              sizes={image.sizes}
              alt={recipe.title}
              width={1200}
              height={900}
              fetchPriority="high"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full rounded-3xl bg-surface-3 object-cover"
            />
          ) : (
            <div className="grid aspect-[4/3] w-full place-items-center rounded-3xl bg-surface-3 text-muted">
              No photo
            </div>
          )}
          {recipe.photoCredit ? (
            <figcaption className="mt-2 text-xs text-muted">
              Photo by{" "}
              <a href={recipe.photoCredit.url} className="underline hover:text-ink" rel="noopener">
                {recipe.photoCredit.name}
              </a>{" "}
              on{" "}
              <a
                href="https://unsplash.com/?utm_source=bitebox&utm_medium=referral"
                className="underline hover:text-ink"
                rel="noopener"
              >
                Unsplash
              </a>
            </figcaption>
          ) : null}
        </figure>

        <div>
          {isAi ? (
            <p className="chip chip-brand mb-4">Written by AI for you</p>
          ) : recipe.source.kind === "pasted" ? (
            <p className="chip chip-brand mb-4">Pasted by you</p>
          ) : recipe.source.kind === "web" ? (
            <p className="mb-3 text-sm font-semibold text-muted">
              Imported from{" "}
              <a href={recipe.source.url} className="underline hover:text-ink" rel="noopener nofollow">
                {recipe.source.site}
              </a>
            </p>
          ) : null}
          <h1 className="text-4xl sm:text-5xl">{recipe.title}</h1>
          {recipe.summary && recipe.source.kind !== "mealdb" ? (
            <p className="mt-3 max-w-prose text-lg text-muted">{recipe.summary}</p>
          ) : null}
          {recipe.author ? <p className="mt-2 text-sm text-muted">Recipe by {recipe.author}</p> : null}

          {facts.length ? (
            <ul aria-label="Recipe facts" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 font-semibold">
              {facts.map((f) => (
                <li key={f.label} className="flex items-center gap-1.5">
                  <Icon name={f.icon} className="size-5 shrink-0 text-brand" />
                  <span className="sr-only">{f.label}: </span>
                  {f.value}
                </li>
              ))}
            </ul>
          ) : null}
          {made ? (
            <p className="mt-3 text-sm font-semibold text-basil">
              You&apos;ve made this {made.count === 1 ? "once" : `${made.count} times`}. Last time:{" "}
              {new Date(made.last).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}.
            </p>
          ) : null}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center" data-print="hide">
            {startButton}
            {parts.length >= 2 ? (
              <button type="button" onClick={() => openLayer("preview")} className="btn btn-quiet min-h-12 px-5">
                <Icon name="layers" className="size-5 text-brand" />
                Preview
              </button>
            ) : null}
            <div className="grid grid-cols-3 gap-2 sm:flex">
              <button
                type="button"
                aria-pressed={saved}
                onClick={() =>
                  toggle({
                    key,
                    title: recipe.title,
                    image: recipe.image,
                    href,
                    // Kept whole when Bitebox couldn't load it again by itself (see SavedRecipe).
                    recipe: isOwn || recipe.source.kind === "web" ? recipe : undefined,
                  })
                }
                className={`btn btn-quiet px-4 ${saved ? "border-basil text-basil" : ""}`}
              >
                <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
                  <path
                    d="M5 2.5h10a1 1 0 0 1 1 1V18l-6-3.6L4 18V3.5a1 1 0 0 1 1-1z"
                    fill={saved ? "currentColor" : "none"}
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
                {saved ? "Saved" : "Save"}
              </button>
              <button type="button" onClick={share} className="btn btn-quiet px-4">
                Share
              </button>
              <button type="button" onClick={() => window.print()} className="btn btn-quiet px-4">
                Print
              </button>
              <button
                type="button"
                onClick={() => openLayer("ask")}
                className="btn btn-quiet hidden px-4 lg:inline-flex"
              >
                <Icon name="spark" className="size-4 text-brand" />
                Ask AI
              </button>
            </div>
            {recipe.video ? (
              <a href={recipe.video} className="btn btn-quiet" rel="noopener">
                Watch video
              </a>
            ) : null}
            <span role="status" className="text-sm font-semibold text-basil empty:hidden">
              {shareNote}
            </span>
          </div>
        </div>
      </header>

      <div className="mt-8 lg:mt-12">
        <div
          ref={switchRef}
          role="group"
          aria-label="Show"
          data-print="hide"
          className="sticky top-[61px] z-20 -mx-4 mb-5 grid grid-cols-[1fr_1fr_auto] gap-1 border-b border-line bg-bg/95 px-4 py-2 backdrop-blur lg:hidden"
        >
          {(["ingredients", "method"] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={panel === name}
              aria-controls={`${name}-panel`}
              onClick={() => showPanel(name)}
              className="rounded-full px-3 py-2.5 font-bold text-muted aria-pressed:bg-ink aria-pressed:text-bg"
            >
              {name === "ingredients" ? "Ingredients" : "Method"}
            </button>
          ))}
          <button
            type="button"
            onClick={() => openLayer("ask")}
            className="flex items-center gap-1.5 rounded-full px-3 py-2.5 font-bold text-brand"
          >
            <Icon name="spark" className="size-4" />
            Ask AI
          </button>
        </div>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <section
            id="ingredients-panel"
            data-panel
            aria-labelledby="ingredients-title"
            className={`self-start rounded-3xl bg-surface-2 p-5 sm:p-6 ${panel === "ingredients" ? "" : "max-lg:hidden"}`}
          >
            <h2 id="ingredients-title" className="section-title">
              Ingredients
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-2" data-print="hide">
              <span id="amounts-label" className="text-sm font-semibold text-muted">
                Amounts:
              </span>
              <div role="group" aria-labelledby="amounts-label" className="flex flex-wrap gap-1">
                {SCALES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={scale === s.value}
                    onClick={() => setScale(s.value)}
                    className="rounded-full border border-line bg-surface px-3 py-1 text-sm font-bold text-muted hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {changed ? (
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setListNote("");
                  }}
                  className="ml-auto py-1 text-sm font-semibold text-muted underline hover:text-ink"
                >
                  Start over
                </button>
              ) : null}
            </div>
            {countable.length ? (
              <div className="mt-4" data-print="hide">
                <p className="font-bold text-basil" aria-live="polite">
                  You have {haveCount} of {countable.length}.
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  Tick what you have. Missing something? Tap{" "}
                  <Icon name="swap" className="inline size-4 align-[-2px] text-brand" />
                  <span className="sr-only">the swap button</span> to see what to use instead.
                </p>
                {missing.length ? (
                  allOnList && amountsMatch ? (
                    <p className="mt-3 text-sm font-semibold">
                      <span className="text-basil">✓ What you need is on your shopping list.</span>{" "}
                      <Link href="/list" className="text-brand underline">
                        View list
                      </Link>
                    </p>
                  ) : (
                    <button type="button" onClick={addMissing} className="btn btn-quiet btn-sm mt-3">
                      <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
                        <path
                          d="M7.5 5.5h9M7.5 10h9M7.5 14.5h9M3.5 5.5h.01M3.5 10h.01M3.5 14.5h.01"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      {allOnList ? "Update amounts on my list" : `Add ${notOnList} missing to my list`}
                    </button>
                  )
                ) : null}
                <p role="status" className="text-sm font-semibold text-basil empty:hidden">
                  {listNote}
                </p>
              </div>
            ) : null}

            <ul className="mt-3 divide-y divide-line">
              {recipe.ingredients.map((ing, i) => {
                const id = `ing-${i}`;
                const measure = scaleMeasure(ing.measure, scale);
                const swap = swaps[i];
                return (
                  <li key={`${ing.name}-${i}`} className="flex items-center gap-3 py-2.5">
                    <input
                      id={id}
                      type="checkbox"
                      checked={Boolean(checked[i])}
                      onChange={(e) => {
                        const ticked = e.target.checked;
                        update((s) => ({ ticks: { ...s.ticks, [i]: ticked } }));
                      }}
                      className="size-6 shrink-0 accent-[var(--basil)]"
                    />
                    <label
                      htmlFor={id}
                      className={`flex-1 py-1 ${checked[i] && !swap ? "text-muted line-through" : ""}`}
                    >
                      {swap && isLeftOut(swap) ? (
                        <>
                          <span className="font-bold">Left out:</span>{" "}
                          <span className="text-muted">{[measure, ing.name].filter(Boolean).join(" ")}</span>
                        </>
                      ) : swap ? (
                        <>
                          <span className="font-bold">{swapText(swap, scale)}</span>{" "}
                          <span className="text-sm text-muted">
                            instead of {[measure, ing.name].filter(Boolean).join(" ")}
                          </span>
                        </>
                      ) : (
                        <>
                          {measure ? <span className="font-bold">{measure} </span> : null}
                          <span>{ing.name}</span>
                        </>
                      )}
                    </label>
                    {swap ? (
                      <button
                        type="button"
                        onClick={() =>
                          update((s) => {
                            const next = { ...s.swaps };
                            delete next[i];
                            return { swaps: next };
                          })
                        }
                        className="shrink-0 rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted hover:border-ink hover:text-ink"
                        aria-label={`Undo the swap for ${ing.name}`}
                        data-print="hide"
                      >
                        Undo swap
                      </button>
                    ) : checked[i] ? null : (
                      <button
                        type="button"
                        onClick={() => {
                          setSwapFor({ index: i, ingredient: { ...ing, measure } });
                          openLayer("swap");
                        }}
                        className="grid size-10 shrink-0 place-items-center rounded-full text-brand hover:bg-brand-soft"
                        aria-label={`Don't have ${ing.name}?`}
                        title="Don't have it? See what to use instead"
                        data-print="hide"
                      >
                        <Icon name="swap" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <AdSlot slot={adSlot} className="mt-8" />
          </section>

          <section
            id="method-panel"
            data-panel
            aria-labelledby="method-title"
            className={panel === "method" ? "" : "max-lg:hidden"}
          >
            <h2 id="method-title" className="section-title">
              Method
            </h2>
            {amounts && recipe.steps.some(mentionsAmount) ? (
              <p className="mt-3 max-w-prose text-muted">
                You chose {amounts}. Amounts written in the steps are for the normal recipe, so go by the ingredient
                list.
              </p>
            ) : null}
            {recipe.steps.length ? null : (
              <p className="mt-5 max-w-prose">
                This recipe came without a method.{" "}
                {recipe.sourceUrl || recipe.source.kind === "web"
                  ? "Open the original page below for the steps."
                  : "Ask AI below how to cook it."}
              </p>
            )}
            <ol className="mt-5 space-y-6">
              {recipe.steps.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-brand font-bold text-on-brand"
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <p className="max-w-prose pt-1">
                    <span className="sr-only">Step {i + 1}: </span>
                    {step}
                  </p>
                </li>
              ))}
            </ol>
            {startButton ? (
              <div
                className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-line p-4"
                data-print="hide"
              >
                <p className="flex-1 basis-48">
                  <strong>Ready?</strong> Cook one step at a time, with timers and the screen kept on.
                </p>
                {startButton}
              </div>
            ) : null}
            {recipe.tips?.length ? (
              <div className="mt-8 rounded-2xl bg-brand-soft p-5">
                <h3 className="text-xl">Tips</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {recipe.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {recipe.sourceUrl && recipe.source.kind !== "web" ? (
              <p className="mt-8 text-sm text-muted">
                Original recipe:{" "}
                <a href={recipe.sourceUrl} className="underline hover:text-ink" rel="noopener nofollow">
                  {hostname(recipe.sourceUrl)}
                </a>
              </p>
            ) : null}
            {recipe.source.kind === "web" ? (
              <p className="mt-8 text-sm text-muted">
                This recipe belongs to{" "}
                <a href={recipe.source.url} className="underline hover:text-ink" rel="noopener nofollow">
                  {recipe.source.site}
                </a>
                . Bitebox shows it so you can cook from it and ask questions; it isn&apos;t stored or listed here.
              </p>
            ) : null}
          </section>
        </div>
      </div>

      <section aria-labelledby="notes-title" className="mt-12 max-w-2xl" data-print={note ? undefined : "hide"}>
        <h2 id="notes-title" className="text-2xl">
          Your notes
        </h2>
        <p className="mt-1 text-sm text-muted">Only you see these. They&apos;re kept in this browser.</p>
        <label htmlFor="recipe-note" className="sr-only">
          Your notes on {recipe.title}
        </label>
        <textarea
          id="recipe-note"
          value={note}
          onChange={(e) => setNote(key, e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="e.g. Less chilli next time. Took 50 minutes."
          className="field mt-3 min-h-24 resize-y"
        />
        {made ? (
          <p className="mt-2 text-sm text-muted">
            Marked as made by mistake?{" "}
            <button type="button" onClick={() => undoCooked(key)} className="font-semibold underline hover:text-ink">
              Undo
            </button>
          </p>
        ) : null}
      </section>

      {recipe.tags.length ? (
        <ul className="mt-12 flex flex-wrap gap-2" aria-label="Tags">
          {recipe.tags.map((t) => (
            <li key={t}>
              <Link
                href={`/search?q=${encodeURIComponent(t)}`}
                className="rounded-full border border-line px-3 py-1 text-sm hover:border-ink"
              >
                {t}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-14">
        <KitchenHelper helper={helper} title={recipe.title} />
      </div>

      <AskSheet helper={helper} title={recipe.title} open={askOpen} onClose={() => closeLayer("ask")} />

      <CookMode
        open={cookOpen}
        onClose={() => closeLayer("cook")}
        title={recipe.title}
        href={href}
        steps={recipe.steps}
        items={items}
        perStep={perStep}
        amounts={amounts}
        page={page}
        onPage={setPage}
        onAskAi={() => openLayer("ask")}
        note={note}
        onNoteChange={(text) => setNote(key, text)}
        madeCount={made?.count ?? 0}
        onMade={() => markCooked(key)}
      />

      <RecipePreview
        open={previewOpen && parts.length >= 2}
        onClose={() => closeLayer("preview")}
        title={recipe.title}
        image={responsiveImage(recipe.image, "card")?.src}
        parts={parts}
        facts={[
          `${recipe.ingredients.length} ingredients`,
          recipe.steps.length ? `${recipe.steps.length} ${recipe.steps.length === 1 ? "step" : "steps"}` : "",
          recipe.totalTime ?? "",
        ]
          .filter(Boolean)
          .join(" · ")}
        onStart={
          recipe.steps.length
            ? () => {
                closeLayer("preview");
                // Let the Back that closes the preview finish before cook mode adds its own entry.
                window.setTimeout(startCooking, 60);
              }
            : undefined
        }
      />

      <SwapDialog
        recipe={ref}
        copy={copy}
        ingredient={swapOpen ? (swapFor?.ingredient ?? null) : null}
        cooking={cooking}
        onClose={() => closeLayer("swap")}
        onUse={(choice) => {
          if (!swapFor) return;
          const index = swapFor.index;
          update((s) => {
            // A fresh swap should count as "have it" even if the box was unticked before.
            const ticks = { ...s.ticks };
            delete ticks[index];
            return { swaps: { ...s.swaps, [index]: { ...choice, scale: s.scale } }, ticks };
          });
          closeLayer("swap");
        }}
      />
    </article>
  );
}
