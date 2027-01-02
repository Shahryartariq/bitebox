import { PANTRY_MAX } from "../search";
import {
  AI_KEY,
  AI_MAX,
  COOKED_KEY,
  type Cooked,
  type KeptAiRecipe,
  LIST_KEY,
  LIST_MAX,
  type ListItem,
  NOTES_KEY,
  type Notes,
  PANTRY_KEY,
  read,
  recipeKey,
  SAVED_KEY,
  SAVED_MAX,
  type SavedRecipe,
  write,
} from "./storage";
import { usablePart } from "./stored-shapes";

/**
 * There are no accounts, so what someone saved lives in one browser. A backup file is how it moves
 * to a new phone or survives cleared browsing data. Restoring adds to what's there and never removes
 * anything, so opening the wrong file does no harm.
 */
const FORMAT = "bitebox-backup";
const VERSION = 1;
const KEYS = [SAVED_KEY, NOTES_KEY, COOKED_KEY, LIST_KEY, PANTRY_KEY, AI_KEY];

/** More than a full browser can hold; anything larger isn't a Bitebox backup. */
export const BACKUP_MAX_BYTES = 12_000_000;

export function makeBackup(now = new Date()): string {
  const data = Object.fromEntries(KEYS.map((key) => [key, read<unknown>(key, null)]).filter(([, v]) => v !== null));
  return JSON.stringify({ format: FORMAT, version: VERSION, savedAt: now.toISOString(), data }, null, 1);
}

function joinBy<T>(mine: T[], theirs: T[], id: (item: T) => string): T[] {
  const seen = new Set(mine.map(id));
  const extra = theirs.filter((item) => {
    const key = id(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return [...mine, ...extra];
}

/** For each name, the entry `better` prefers. */
function joinRecords<T>(mine: Record<string, T>, theirs: Record<string, T>, better: (a: T, b: T) => T) {
  const out = { ...mine };
  for (const [key, value] of Object.entries(theirs)) out[key] = key in out ? better(out[key]!, value) : value;
  return out;
}

/** Adds a backup file's contents to this browser, or returns null when the file isn't a backup. */
export function restoreBackup(text: string): { recipes: number; items: number } | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  const { format, version, data } = (file ?? {}) as { format?: unknown; version?: unknown; data?: unknown };
  if (format !== FORMAT || typeof data !== "object" || data === null) return null;
  // A file from a newer Bitebox may hold things this one would read wrongly.
  if (version !== undefined && version !== VERSION) return null;
  const theirs = <T>(key: string, empty: T): T =>
    (usablePart(key, (data as Record<string, unknown>)[key]) as T | undefined) ?? empty;

  const saved = read<SavedRecipe[]>(SAVED_KEY, []);
  const allSaved = joinBy(saved, theirs<SavedRecipe[]>(SAVED_KEY, []), (s) => s.key).slice(0, SAVED_MAX);
  write(SAVED_KEY, allSaved);

  const list = read<ListItem[]>(LIST_KEY, []);
  // Never push out what's already on this browser's list to make room for the file's.
  const allItems = joinBy(list, theirs<ListItem[]>(LIST_KEY, []), (i) => i.id).slice(0, LIST_MAX);
  write(LIST_KEY, allItems);

  write(
    NOTES_KEY,
    joinRecords(read<Notes>(NOTES_KEY, {}), theirs<Notes>(NOTES_KEY, {}), (a, b) =>
      (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a,
    ),
  );
  write(
    COOKED_KEY,
    joinRecords(read<Cooked>(COOKED_KEY, {}), theirs<Cooked>(COOKED_KEY, {}), (a, b) => (b.count > a.count ? b : a)),
  );
  write(
    PANTRY_KEY,
    joinBy(read<string[]>(PANTRY_KEY, []), theirs<string[]>(PANTRY_KEY, []), (p) => p).slice(0, PANTRY_MAX),
  );
  write(
    AI_KEY,
    joinBy(read<KeptAiRecipe[]>(AI_KEY, []), theirs<KeptAiRecipe[]>(AI_KEY, []), (k) => recipeKey(k.recipe)).slice(
      0,
      AI_MAX,
    ),
  );
  return { recipes: allSaved.length - saved.length, items: allItems.length - list.length };
}
