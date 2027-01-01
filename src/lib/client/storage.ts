"use client";

import { useCallback, useSyncExternalStore } from "react";
import { PANTRY_MAX } from "../search";
import type { Recipe } from "../types";
import { usablePart } from "./stored-shapes";

/**
 * Browser storage can be missing or throw (private mode, blocked cookies, full). Never let that
 * break the page: when writing fails, keep the value in memory for this visit.
 */
const memory = new Map<string, string>();
const TROUBLE_EVENT = "bitebox:storage-trouble";

function subscribeTrouble(callback: () => void) {
  window.addEventListener(TROUBLE_EVENT, callback);
  return () => window.removeEventListener(TROUBLE_EVENT, callback);
}

/** True when the browser refused to keep something, so it will be gone when this tab closes. */
export function useStorageTrouble(): boolean {
  return useSyncExternalStore(
    subscribeTrouble,
    () => memory.size > 0,
    () => false,
  );
}

function getRaw(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** What's stored under a key, without the parts that are damaged (see stored-shapes.ts). */
export function read<T>(key: string, fallback: T): T {
  try {
    const raw = getRaw(key);
    return raw ? ((usablePart(key, JSON.parse(raw)) as T | undefined) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

export function write(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  const before = memory.size;
  try {
    window.localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  if (before > 0 !== memory.size > 0) window.dispatchEvent(new Event(TROUBLE_EVENT));
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

const cache = new Map<string, { raw: string | null; value: unknown }>();

function snapshot<T>(key: string, fallback: T): T {
  const raw = getRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  const value = read<T>(key, fallback);
  cache.set(key, { raw, value });
  return value;
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

export function useStored<T>(key: string, fallback: T): [T, (next: T) => void] {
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
  /** "mealdb:52772", "bitebox:pk-…", "web:https://…", "ai:<title>:<hash>" or "own:<title>:<hash>" */
  key: string;
  title: string;
  image?: string;
  href: string;
  savedAt: number;
  /**
   * The whole recipe, for the ones Bitebox can't load again by itself: AI and pasted recipes only
   * exist in the browser, and an imported one disappears when its site blocks or removes the page.
   */
  recipe?: Recipe;
}

const EMPTY_SAVED: SavedRecipe[] = [];
export const SAVED_MAX = 500;
const EMPTY_PANTRY: string[] = [];

export function useSaved() {
  const [list, setSaved] = useStored<SavedRecipe[]>(SAVED_KEY, EMPTY_SAVED);
  const isSaved = useCallback((key: string) => list.some((s) => s.key === key), [list]);
  const toggle = useCallback(
    (item: Omit<SavedRecipe, "savedAt">) => {
      const current = read<SavedRecipe[]>(SAVED_KEY, []);
      const exists = current.some((s) => s.key === item.key);
      setSaved(
        exists
          ? current.filter((s) => s.key !== item.key)
          : [{ ...item, savedAt: Date.now() }, ...current].slice(0, SAVED_MAX),
      );
      return !exists;
    },
    [setSaved],
  );
  const remove = useCallback(
    (key: string) => setSaved(read<SavedRecipe[]>(SAVED_KEY, []).filter((s) => s.key !== key)),
    [setSaved],
  );
  /** Put a removed recipe back where it was. */
  const restore = useCallback(
    (item: SavedRecipe, index: number) => {
      const current = read<SavedRecipe[]>(SAVED_KEY, []);
      if (current.some((s) => s.key === item.key)) return;
      setSaved([...current.slice(0, index), item, ...current.slice(index)]);
    },
    [setSaved],
  );
  return { saved: list, isSaved, toggle, remove, restore };
}

export function usePantry() {
  const [pantry, setPantry] = useStored<string[]>(PANTRY_KEY, EMPTY_PANTRY);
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
  /** Take over the ingredients from a shared link, but never overwrite a list someone already has. */
  const adopt = useCallback(
    (items: string[]) => {
      if (!read<string[]>(PANTRY_KEY, []).length) add(items);
    },
    [add],
  );
  const remove = useCallback(
    (item: string) => setPantry(read<string[]>(PANTRY_KEY, []).filter((p) => p !== item)),
    [setPantry],
  );
  const clear = useCallback(() => setPantry([]), [setPantry]);
  return { pantry, add, remove, clear, adopt };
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
export const LIST_MAX = 300;

export function useShoppingList() {
  const [items, setList] = useStored<ListItem[]>(LIST_KEY, EMPTY_LIST);

  /**
   * Adds items. One that's already on the list for the same recipe isn't added twice; its amount
   * changes instead (after switching to Double, for example).
   */
  const add = useCallback(
    (next: Array<Pick<ListItem, "text" | "name" | "recipe">>) => {
      const current = read<ListItem[]>(LIST_KEY, []);
      const now = Date.now();
      const list = [...current];
      // A recipe can list butter twice, so each line on the list is matched only once.
      const matched = new Set<string>();
      let added = 0;
      let updated = 0;
      next.forEach((raw, i) => {
        const item = { ...raw, text: raw.text.trim().slice(0, 120), name: raw.name.trim().slice(0, 120) };
        if (!item.text) return;
        const at = list.findIndex(
          (c) =>
            !c.done &&
            !matched.has(c.id) &&
            c.name.toLowerCase() === item.name.toLowerCase() &&
            c.recipe?.href === item.recipe?.href,
        );
        const existing = list[at];
        if (existing) {
          matched.add(existing.id);
          if (item.recipe && existing.text !== item.text) {
            list[at] = { ...existing, text: item.text };
            updated++;
          }
          return;
        }
        const id = `${now.toString(36)}-${i}`;
        matched.add(id);
        list.push({ ...item, id, done: false, addedAt: now });
        added++;
      });
      if (added || updated) setList(list.slice(-LIST_MAX));
      return { added, updated };
    },
    [setList],
  );
  /** Tick or untick lines; several at once when the list shows them as one. */
  const setDone = useCallback(
    (ids: string[], done: boolean) =>
      setList(read<ListItem[]>(LIST_KEY, []).map((i) => (ids.includes(i.id) ? { ...i, done } : i))),
    [setList],
  );
  const remove = useCallback(
    (ids: string[]) => setList(read<ListItem[]>(LIST_KEY, []).filter((i) => !ids.includes(i.id))),
    [setList],
  );
  const removeRecipe = useCallback(
    (href: string) => setList(read<ListItem[]>(LIST_KEY, []).filter((i) => i.recipe?.href !== href)),
    [setList],
  );
  const clearDone = useCallback(() => setList(read<ListItem[]>(LIST_KEY, []).filter((i) => !i.done)), [setList]);
  const clear = useCallback(() => setList([]), [setList]);
  return { items, add, setDone, remove, removeRecipe, clearDone, clear };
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
  const list = read<RecentRecipe[]>(RECENT_KEY, []);
  if (list[0]?.key === item.key) return;
  write(
    RECENT_KEY,
    [{ ...item, viewedAt: Date.now() }, ...list.filter((r) => r.key !== item.key)].slice(0, RECENT_MAX),
  );
}

export function useRecent() {
  const [recent, setRecent] = useStored<RecentRecipe[]>(RECENT_KEY, EMPTY_RECENT);
  const clear = useCallback(() => setRecent([]), [setRecent]);
  return { recent, clear };
}

export type Notes = Record<string, { text: string; updatedAt: number }>;
const EMPTY_NOTES: Notes = {};
const NOTE_MAX = 1000;

export function useNotes() {
  const [notes, setNotes] = useStored<Notes>(NOTES_KEY, EMPTY_NOTES);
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

export type Cooked = Record<string, { count: number; last: number }>;
const EMPTY_COOKED: Cooked = {};

export function useCooked() {
  const [cooked, setCooked] = useStored<Cooked>(COOKED_KEY, EMPTY_COOKED);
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

export const AI_KEY = "bitebox:ai";
export const AI_MAX = 20;

/** An AI recipe this browser asked for. Kept so that coming back shows the same recipe, not a new one. */
export interface KeptAiRecipe {
  /** What was asked: see aiRequestId. */
  request: string;
  recipe: Recipe;
}

const EMPTY_AI: KeptAiRecipe[] = [];

export function aiRequestId(prompt: string, have: string[]): string {
  return `${prompt.trim().toLowerCase()}|${[...have].sort().join(",")}`;
}

function readAi(): KeptAiRecipe[] {
  return read<KeptAiRecipe[]>(AI_KEY, EMPTY_AI);
}

/** The newest recipe written for this request, if this browser still has it. */
export function findKeptAi(request: string): Recipe | undefined {
  return readAi().find((k) => k.request === request)?.recipe;
}

export function keepAi(request: string, recipe: Recipe) {
  const key = recipeKey(recipe);
  const list = readAi();
  if (list.some((k) => recipeKey(k.recipe) === key)) return;
  write(AI_KEY, [{ request, recipe }, ...list].slice(0, AI_MAX));
}

export function useKeptAi(): KeptAiRecipe[] {
  return useStored<KeptAiRecipe[]>(AI_KEY, EMPTY_AI)[0];
}

export const CHAT_KEY = "bitebox:chat";
const CHAT_RECIPES = 6;
const CHAT_TURNS = 12;
const CHAT_AGE = 24 * 60 * 60 * 1000;

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}
type Chats = Record<string, { messages: ChatTurn[]; at: number }>;
const EMPTY_CHATS: Chats = {};
const EMPTY_TURNS: ChatTurn[] = [];

/**
 * The questions asked about a recipe and their answers, kept for a day like the rest of the cook's
 * place, so opening the shopping list or a reload doesn't lose an answer they were following.
 */
export function useChat(key: string) {
  const [stored] = useStored<Chats>(CHAT_KEY, EMPTY_CHATS);
  const mine = stored[key];
  const messages = mine?.messages ?? EMPTY_TURNS;
  const setMessages = useCallback(
    (next: ChatTurn[]) => {
      const others = Object.entries(read<Chats>(CHAT_KEY, {})).filter(([k]) => k !== key);
      const now = Date.now();
      const kept = Object.fromEntries(
        others
          .filter(([, c]) => now - c.at < CHAT_AGE)
          .sort(([, a], [, b]) => b.at - a.at)
          .slice(0, CHAT_RECIPES - 1),
      );
      write(CHAT_KEY, next.length ? { ...kept, [key]: { messages: next.slice(-CHAT_TURNS), at: now } } : kept);
    },
    [key],
  );
  return { messages, setMessages };
}

export const COOKING_KEY = "bitebox:cooking";
const COOKING_MAX = 10;
const COOKING_AGE = 24 * 60 * 60 * 1000;

/** Where someone is with a recipe: amounts, ticks, swaps and the step they're on. */
export interface CookSession {
  scale: 0.5 | 1 | 2 | 3;
  /** Only what the cook ticked or unticked; the pantry list fills in the rest. */
  ticks: Record<number, boolean>;
  swaps: Record<number, { swap: string; amount: string; scale: 0.5 | 1 | 2 | 3 }>;
  /** Cook mode page: 0 is "Get ready", then the steps. */
  page: number;
}
type CookSessions = Record<string, CookSession & { at: number }>;

const NEW_SESSION: CookSession = { scale: 1, ticks: {}, swaps: {}, page: 0 };
const EMPTY_SESSIONS: CookSessions = {};

function readSessions(): CookSessions {
  return read<CookSessions>(COOKING_KEY, EMPTY_SESSIONS);
}

/** Yesterday's ticks shouldn't greet someone who cooks the dish again next week. */
export function forgetOldSessions() {
  const all = readSessions();
  const now = Date.now();
  const fresh = Object.entries(all).filter(([, s]) => now - s.at < COOKING_AGE);
  if (fresh.length < Object.keys(all).length) write(COOKING_KEY, Object.fromEntries(fresh));
  // The questions asked while cooking go the same way.
  const chats = read<Chats>(CHAT_KEY, EMPTY_CHATS);
  const recent = Object.entries(chats).filter(([, c]) => now - c.at < CHAT_AGE);
  if (recent.length < Object.keys(chats).length) write(CHAT_KEY, Object.fromEntries(recent));
}

export function useCookSession(key: string) {
  const [stored] = useStored<CookSessions>(COOKING_KEY, EMPTY_SESSIONS);
  const session: CookSession = stored[key] ? { ...NEW_SESSION, ...stored[key] } : NEW_SESSION;
  const update = useCallback(
    (change: (current: CookSession) => Partial<CookSession>) => {
      const { [key]: mine, ...others } = readSessions();
      const current = { ...NEW_SESSION, ...mine };
      const recent = Object.entries(others)
        .sort(([, a], [, b]) => b.at - a.at)
        .slice(0, COOKING_MAX - 1);
      write(COOKING_KEY, { ...Object.fromEntries(recent), [key]: { ...current, ...change(current), at: Date.now() } });
    },
    [key],
  );
  const reset = useCallback(() => {
    write(COOKING_KEY, Object.fromEntries(Object.entries(readSessions()).filter(([k]) => k !== key)));
  }, [key]);
  return { session, update, reset };
}

export function recipeKey(recipe: Recipe): string {
  if (recipe.source.kind === "mealdb") return `mealdb:${recipe.source.id}`;
  if (recipe.source.kind === "bitebox") return `bitebox:${recipe.source.id}`;
  if (recipe.source.kind === "web") return `web:${recipe.source.url}`;
  // Two AI recipes can share a title ("Write a different version"), so add a short content hash.
  const kind = recipe.source.kind === "pasted" ? "own" : "ai";
  const text = JSON.stringify([recipe.ingredients, recipe.steps]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return `${kind}:${recipe.title}:${h.toString(36)}`;
}
