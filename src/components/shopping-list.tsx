"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { type ListItem, useShoppingList } from "@/lib/client/storage";
import { useHydrated } from "@/lib/client/use-hydrated";
import { AISLES, aisleFor, listAsText } from "@/lib/shopping";

function byName(a: ListItem, b: ListItem) {
  return a.name.localeCompare(b.name);
}

export function ShoppingList() {
  const { items, add, toggle, remove, removeRecipe, clearDone, clear } = useShoppingList();
  const mounted = useHydrated();
  const [extra, setExtra] = useState("");
  const [note, setNote] = useState("");
  const [formNote, setFormNote] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const withAisle = useMemo(() => items.map((item) => ({ item, aisle: aisleFor(item.name) })), [items]);
  const toBuy = withAisle.filter(({ item }) => !item.done);
  const doneCount = items.length - toBuy.length;
  const text = listAsText(toBuy.map(({ item, aisle }) => ({ text: item.text, aisle })));
  const recipes = useMemo(() => {
    const map = new Map<string, { title: string; href: string; count: number }>();
    for (const item of items) {
      if (!item.recipe) continue;
      const entry = map.get(item.recipe.href) ?? { ...item.recipe, count: 0 };
      entry.count += 1;
      map.set(item.recipe.href, entry);
    }
    return [...map.values()];
  }, [items]);

  function flash(message: string) {
    setNote(message);
    setTimeout(() => setNote(""), 2500);
  }

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Shopping list", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      flash("List copied. Paste it anywhere.");
    } catch (error) {
      if ((error as Error).name !== "AbortError") flash("Couldn't share the list.");
    }
  }

  if (!mounted) return <div className="mt-10 h-40" aria-hidden="true" />;

  const addForm = (
    <>
      <form
        className="mt-8 flex max-w-xl gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = extra.trim();
          if (!value) return;
          const { added } = add([{ text: value, name: value }]);
          setExtra("");
          setFormNote(added ? "" : `“${value}” is already on your list.`);
        }}
      >
        <label htmlFor="list-extra" className="sr-only">
          Add something else
        </label>
        <input
          id="list-extra"
          value={extra}
          onChange={(e) => {
            setExtra(e.target.value);
            setFormNote("");
          }}
          placeholder="Add something else, e.g. 2 lemons"
          maxLength={120}
          autoComplete="off"
          className="field"
        />
        <button type="submit" className="btn btn-quiet shrink-0" disabled={!extra.trim()}>
          Add
        </button>
      </form>
      <p role="status" className="mt-2 text-sm font-semibold empty:hidden">
        {formNote}
      </p>
    </>
  );

  if (!items.length) {
    return (
      <>
        <div className="mt-10 max-w-xl rounded-[18px] border-2 border-dashed border-line p-8">
          <h2 className="text-3xl font-extrabold">Your list is empty</h2>
          <p className="mt-2 text-muted">
            Open a recipe and tap <strong>Add missing to my list</strong>. Everything you haven&apos;t ticked goes here,
            sorted by shop section.
          </p>
          <Link href="/search" className="btn btn-primary mt-5">
            Find a recipe
          </Link>
        </div>
        {addForm}
      </>
    );
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {toBuy.length ? (
          <>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(text)}`}
              className="btn btn-primary"
              target="_blank"
              rel="noopener"
            >
              Send on WhatsApp
            </a>
            <button type="button" onClick={share} className="btn btn-quiet">
              Share or copy
            </button>
          </>
        ) : null}
        <span role="status" className="text-sm font-semibold text-basil">
          {note}
        </span>
      </div>

      <p className="mt-6 font-bold" aria-live="polite">
        {toBuy.length ? `${toBuy.length} to buy` : "All done. Everything is ticked."}
        {doneCount ? <span className="font-normal text-muted"> · {doneCount} ticked</span> : null}
      </p>

      <div className="mt-4 grid gap-x-10 gap-y-8 md:grid-cols-2">
        {AISLES.map((aisle) => {
          const inAisle = withAisle.filter((x) => x.aisle === aisle).map((x) => x.item);
          if (!inAisle.length) return null;
          const sorted = [
            ...inAisle.filter((i) => !i.done).sort(byName),
            ...inAisle.filter((i) => i.done).sort(byName),
          ];
          const id = `aisle-${aisle.replace(/[^a-z]+/gi, "-").toLowerCase()}`;
          return (
            <section key={aisle} aria-labelledby={id}>
              <h2 id={id} className="text-xl">
                {aisle}
              </h2>
              <ul className="mt-2 divide-y divide-line">
                {sorted.map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-2">
                    <input
                      id={`li-${item.id}`}
                      type="checkbox"
                      checked={item.done}
                      onChange={() => toggle(item.id)}
                      className="size-6 shrink-0 accent-[var(--basil)]"
                    />
                    <label htmlFor={`li-${item.id}`} className="min-w-0 flex-1 py-1">
                      <span className={item.done ? "text-muted line-through" : ""}>{item.text}</span>
                      {item.recipe ? <span className="block text-sm text-muted">{item.recipe.title}</span> : null}
                    </label>
                    <button
                      type="button"
                      onClick={() => remove(item.id)}
                      className="grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-3 hover:text-ink"
                      aria-label={`Remove ${item.text}`}
                    >
                      <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
                        <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {addForm}

      <div className="mt-8 flex flex-wrap gap-2">
        {doneCount ? (
          <button type="button" onClick={clearDone} className="btn btn-quiet btn-sm">
            Clear ticked ({doneCount})
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            if (!confirmClear) {
              setConfirmClear(true);
              setTimeout(() => setConfirmClear(false), 3000);
              return;
            }
            clear();
            setConfirmClear(false);
          }}
          className={`btn btn-quiet btn-sm ${confirmClear ? "border-brand text-brand" : ""}`}
        >
          {confirmClear ? "Tap again to clear everything" : "Clear all"}
        </button>
      </div>

      {recipes.length ? (
        <section aria-labelledby="list-recipes" className="mt-12">
          <h2 id="list-recipes" className="text-xl">
            For these recipes
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {recipes.map((r) => (
              <li key={r.href} className="flex items-center gap-3 py-2.5">
                <Link href={r.href} className="flex-1 font-semibold hover:underline">
                  {r.title}
                </Link>
                <span className="text-sm text-muted">
                  {r.count} {r.count === 1 ? "item" : "items"}
                </span>
                <button
                  type="button"
                  onClick={() => removeRecipe(r.href)}
                  className="py-1 text-sm font-semibold text-muted underline hover:text-brand"
                  aria-label={`Remove ${r.title} from the list`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
