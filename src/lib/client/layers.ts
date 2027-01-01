"use client";

import { useSyncExternalStore } from "react";

/**
 * Cook mode, the "Ask AI" sheet and the swap dialog live in the address (#cook, #cook+ask), so the
 * phone's Back button closes the one on top instead of leaving the recipe.
 */
export type Layer = "cook" | "ask" | "swap" | "preview";
const HASH_EVENT = "bitebox:hash";

/** Layers this page added to the history itself, so closing can go back to the entry before it. */
let pushed: Layer[] = [];

function layersInAddress(): string[] {
  return window.location.hash.slice(1).split("+").filter(Boolean);
}

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener("hashchange", callback);
  window.addEventListener(HASH_EVENT, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener("hashchange", callback);
    window.removeEventListener(HASH_EVENT, callback);
  };
}

export function useLayer(layer: Layer): boolean {
  return useSyncExternalStore(
    subscribe,
    () => layersInAddress().includes(layer),
    () => false,
  );
}

export function openLayer(layer: Layer) {
  const open = layersInAddress();
  if (open.includes(layer)) return;
  // Layers closed with the Back button are gone from the address, so they no longer count.
  pushed = pushed.filter((l) => open.includes(l));
  window.history.pushState(null, "", `#${[...open, layer].join("+")}`);
  pushed.push(layer);
  window.dispatchEvent(new Event(HASH_EVENT));
}

export function closeLayer(layer: Layer) {
  const open = layersInAddress();
  if (!open.includes(layer)) return;
  if (pushed.at(-1) === layer) {
    pushed.pop();
    window.history.back();
    return;
  }
  // Opened from a link such as #cook: drop it without leaving the page.
  const rest = open.filter((l) => l !== layer).join("+");
  const { pathname, search } = window.location;
  window.history.replaceState(null, "", `${pathname}${search}${rest ? `#${rest}` : ""}`);
  window.dispatchEvent(new Event(HASH_EVENT));
}

let recipeOnPage: string | null = null;

/** The recipe page says which recipe it shows, so the timer bar knows when it can open cook mode in place. */
export function setRecipeOnPage(href: string | null) {
  recipeOnPage = href;
  pushed = [];
}

/** Opens cook mode when that recipe is already on screen; otherwise says no. */
export function openCookFor(href: string): boolean {
  if (recipeOnPage !== href) return false;
  openLayer("cook");
  return true;
}
