"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function useOffline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  );
}

const NOTE_EVENT = "bitebox:offline-note";
let blocked = false;

/** Call when something was stopped because there's no internet, so the notice says so. */
export function showOfflineNote() {
  blocked = true;
  window.dispatchEvent(new Event(NOTE_EVENT));
}

function subscribeNote(callback: () => void) {
  const online = () => {
    blocked = false;
    callback();
  };
  window.addEventListener("online", online);
  window.addEventListener(NOTE_EVENT, callback);
  return () => {
    window.removeEventListener("online", online);
    window.removeEventListener(NOTE_EVENT, callback);
  };
}

export function useOfflineNote(): boolean {
  return useSyncExternalStore(
    subscribeNote,
    () => blocked,
    () => false,
  );
}

/** Would this address leave the page that's open? "a,b" and "a%2Cb" are the same address. */
export function isNewPage(url: URL): boolean {
  const here = window.location;
  return url.pathname !== here.pathname || url.searchParams.toString() !== new URLSearchParams(here.search).toString();
}

/** Shows the loading line for a page opened from code (links do this on their own). */
export function announceNavigation(path: string) {
  if (isNewPage(new URL(path, window.location.href))) window.dispatchEvent(new Event("bitebox:navigate"));
}
