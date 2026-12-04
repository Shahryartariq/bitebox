"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Recipe } from "../types";

/**
 * Browser storage can be missing or throw (private mode, blocked cookies, full). Never let that
 * break the page: when writing fails, keep the value in memory for this visit.
 */
const memory = new Map<string, string>();

function getRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = getRaw(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  try {
    window.localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

const cache = new Map<string, { raw: string | null; value: unknown }>();

function snapshot<T>(key: string, fallback: T): T {
  const raw = getRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  const value = raw ? (read<T>(key, fallback) ?? fallback) : fallback;
  cache.set(key, { raw, value });
  return value;
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function useStored<T>(key: string, fallback: T): [T, (next: T) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => snapshot(key, fallback),
    () => fallback,
  );
  const set = useCallback((next: T) => write(key, next), [key]);
  return [value, set];
}

export const SAVED_KEY = "bitebox:saved";
export const PANTRY_KEY = "bitebox:pantry";

export interface SavedRecipe {
  /** "mealdb:52772", "web:https://…" or "ai:<timestamp>" */
  key: string;
  title: string;
  image?: string;
  href: string;
  savedAt: number;
  /** AI recipes only exist in the browser, so the whole recipe is kept. */
  recipe?: Recipe;
}

const EMPTY_SAVED: SavedRecipe[] = [];
const EMPTY_PANTRY: string[] = [];
/** The most ingredients a pantry list holds (search reads the same number). */
export const PANTRY_MAX = 20;

export function useSaved() {
  const [saved, setSaved] = useStored<SavedRecipe[]>(SAVED_KEY, EMPTY_SAVED);
  const list = Array.isArray(saved) ? saved : EMPTY_SAVED;
  const isSaved = useCallback((key: string) => list.some((s) => s.key === key), [list]);
  const toggle = useCallback(
    (item: Omit<SavedRecipe, "savedAt">) => {
      const current = read<SavedRecipe[]>(SAVED_KEY, []);
      const exists = current.some((s) => s.key === item.key);
      setSaved(
        exists
          ? current.filter((s) => s.key !== item.key)
          : [{ ...item, savedAt: Date.now() }, ...current].slice(0, 200),
      );
      return !exists;
    },
    [setSaved],
  );
  const remove = useCallback(
    (key: string) => setSaved(read<SavedRecipe[]>(SAVED_KEY, []).filter((s) => s.key !== key)),
    [setSaved],
  );
  return { saved: list, isSaved, toggle, remove };
}

export function usePantry() {
  const [pantry, setPantry] = useStored<string[]>(PANTRY_KEY, EMPTY_PANTRY);
  const list = Array.isArray(pantry) ? pantry : EMPTY_PANTRY;
  const add = useCallback(
    (items: string[]) => {
      const current = read<string[]>(PANTRY_KEY, []);
      const next = [...current];
      for (const item of items) {
        const clean = item.trim().toLowerCase().slice(0, 40);
        if (clean && !next.includes(clean)) next.push(clean);
      }
      setPantry(next.slice(0, PANTRY_MAX));
    },
    [setPantry],
  );
  const replace = useCallback(
    (items: string[]) =>
      setPantry([...new Set(items.map((i) => i.trim().toLowerCase().slice(0, 40)))].slice(0, PANTRY_MAX)),
    [setPantry],
  );
  const remove = useCallback(
    (item: string) => setPantry(read<string[]>(PANTRY_KEY, []).filter((p) => p !== item)),
    [setPantry],
  );
  const clear = useCallback(() => setPantry([]), [setPantry]);
  return { pantry: list, add, remove, clear, replace };
}

export const LIST_KEY = "bitebox:list";

export interface ListItem {
  id: string;
  /** What to buy, e.g. "4 medium tomatoes". */
  text: string;
  /** The ingredient's name, for the shop section and for spotting repeats. */
  name: string;
  /** The recipe it's for, when it came from one. */
  recipe?: { title: string; href: string };
  done: boolean;
  addedAt: number;
}

const EMPTY_LIST: ListItem[] = [];
const LIST_MAX = 300;

export function useShoppingList() {
  const [stored, setList] = useStored<ListItem[]>(LIST_KEY, EMPTY_LIST);
  const items = Array.isArray(stored) ? stored : EMPTY_LIST;

  /** Adds items, skipping ones already on the list for the same recipe. Returns how many were added. */
  const add = useCallback(
    (next: Array<Pick<ListItem, "text" | "name" | "recipe">>) => {
      const current = read<ListItem[]>(LIST_KEY, []);
      const now = Date.now();
      const fresh = next
        .map((item) => ({ ...item, text: item.text.trim().slice(0, 120), name: item.name.trim().slice(0, 120) }))
        .filter((item) => item.text)
        .filter(
          (item) =>
            !current.some(
              (c) =>
                !c.done && c.name.toLowerCase() === item.name.toLowerCase() && c.recipe?.href === item.recipe?.href,
            ),
        )
        .map((item, i) => ({ ...item, id: `${now.toString(36)}-${i}`, done: false, addedAt: now }));
      if (fresh.length) setList([...current, ...fresh].slice(-LIST_MAX));
      return fresh.length;
    },
    [setList],
  );
  const toggle = useCallback(
    (id: string) => setList(read<ListItem[]>(LIST_KEY, []).map((i) => (i.id === id ? { ...i, done: !i.done } : i))),
    [setList],
  );
  const remove = useCallback(
    (id: string) => setList(read<ListItem[]>(LIST_KEY, []).filter((i) => i.id !== id)),
    [setList],
  );
  const removeRecipe = useCallback(
    (href: string) => setList(read<ListItem[]>(LIST_KEY, []).filter((i) => i.recipe?.href !== href)),
    [setList],
  );
  const clearDone = useCallback(() => setList(read<ListItem[]>(LIST_KEY, []).filter((i) => !i.done)), [setList]);
  const clear = useCallback(() => setList([]), [setList]);
  return { items, add, toggle, remove, removeRecipe, clearDone, clear };
}

export const RECENT_KEY = "bitebox:recent";
export const NOTES_KEY = "bitebox:notes";
export const COOKED_KEY = "bitebox:cooked";

export interface RecentRecipe {
  key: string;
  title: string;
  image?: string;
  href: string;
  viewedAt: number;
}

const EMPTY_RECENT: RecentRecipe[] = [];
const RECENT_MAX = 12;

/** Remember that a recipe was opened (newest first). Called from an effect, not during render. */
export function recordView(item: Omit<RecentRecipe, "viewedAt">) {
  const current = read<RecentRecipe[]>(RECENT_KEY, []);
  const list = Array.isArray(current) ? current : [];
  if (list[0]?.key === item.key) return;
  write(
    RECENT_KEY,
    [{ ...item, viewedAt: Date.now() }, ...list.filter((r) => r.key !== item.key)].slice(0, RECENT_MAX),
  );
}

export function useRecent() {
  const [stored, setRecent] = useStored<RecentRecipe[]>(RECENT_KEY, EMPTY_RECENT);
  const recent = Array.isArray(stored) ? stored : EMPTY_RECENT;
  const clear = useCallback(() => setRecent([]), [setRecent]);
  return { recent, clear };
}

type Notes = Record<string, { text: string; updatedAt: number }>;
const EMPTY_NOTES: Notes = {};
const NOTE_MAX = 1000;

export function useNotes() {
  const [stored, setNotes] = useStored<Notes>(NOTES_KEY, EMPTY_NOTES);
  const notes = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : EMPTY_NOTES;
  const setNote = useCallback(
    (key: string, text: string) => {
      const current = { ...read<Notes>(NOTES_KEY, {}) };
      const clean = text.slice(0, NOTE_MAX);
      if (clean.trim()) current[key] = { text: clean, updatedAt: Date.now() };
      else delete current[key];
      setNotes(current);
    },
    [setNotes],
  );
  return { notes, setNote };
}

type Cooked = Record<string, { count: number; last: number }>;
const EMPTY_COOKED: Cooked = {};

export function useCooked() {
  const [stored, setCooked] = useStored<Cooked>(COOKED_KEY, EMPTY_COOKED);
  const cooked = stored && typeof stored === "object" && !Array.isArray(stored) ? stored : EMPTY_COOKED;
  const markCooked = useCallback(
    (key: string) => {
      const current = { ...read<Cooked>(COOKED_KEY, {}) };
      current[key] = { count: (current[key]?.count ?? 0) + 1, last: Date.now() };
      setCooked(current);
    },
    [setCooked],
  );
  const undo = useCallback(
    (key: string) => {
      const current = { ...read<Cooked>(COOKED_KEY, {}) };
      const entry = current[key];
      if (!entry) return;
      if (entry.count <= 1) delete current[key];
      else current[key] = { ...entry, count: entry.count - 1 };
      setCooked(current);
    },
    [setCooked],
  );
  return { cooked, markCooked, undo };
}

export function recipeKey(recipe: Recipe): string {
  if (recipe.source.kind === "mealdb") return `mealdb:${recipe.source.id}`;
  if (recipe.source.kind === "bitebox") return `bitebox:${recipe.source.id}`;
  if (recipe.source.kind === "web") return `web:${recipe.source.url}`;
  // Two AI recipes can share a title ("Write a different version"), so add a short content hash.
  const text = JSON.stringify([recipe.ingredients, recipe.steps]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return `ai:${recipe.title}:${h.toString(36)}`;
}
