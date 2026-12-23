"use client";

import { useSyncExternalStore } from "react";

/**
 * Cook mode lives in the address (#cook), so the phone's Back button closes it instead of
 * leaving the recipe. The recipe page and the timer bar both open it.
 */
export const COOK_HASH = "#cook";
const HASH_EVENT = "bitebox:hash";

/** True when this page added #cook itself, so closing can go back to the entry before it. */
let pushed = false;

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

export function useCookOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash === COOK_HASH,
    () => false,
  );
}

export function openCook() {
  if (window.location.hash === COOK_HASH) return;
  window.history.pushState(null, "", COOK_HASH);
  pushed = true;
  window.dispatchEvent(new Event(HASH_EVENT));
}

export function closeCook() {
  if (window.location.hash !== COOK_HASH) return;
  if (pushed) {
    pushed = false;
    window.history.back();
    return;
  }
  // Opened from a #cook link: drop the hash without leaving the page.
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  window.dispatchEvent(new Event(HASH_EVENT));
}

let recipeOnPage: string | null = null;

/** The recipe page says which recipe it shows, so the timer bar knows when it can open cook mode in place. */
export function setRecipeOnPage(href: string | null) {
  recipeOnPage = href;
  pushed = false;
}

/** Opens cook mode when that recipe is already on screen; otherwise says no. */
export function openCookFor(href: string): boolean {
  if (recipeOnPage !== href) return false;
  openCook();
  return true;
}
