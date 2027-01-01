"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type SavedRecipe, useCooked, useNotes, useSaved } from "@/lib/client/storage";
import { useHydrated } from "@/lib/client/use-hydrated";
import { responsiveImage } from "@/lib/images";

export function SavedList() {
  const { saved, remove, restore } = useSaved();
  const [removed, setRemoved] = useState<{ item: SavedRecipe; index: number } | null>(null);
  const { notes } = useNotes();
  const { cooked } = useCooked();
  const mounted = useHydrated();

  useEffect(() => {
    if (!removed) return;
    const id = window.setTimeout(() => setRemoved(null), 8000);
    return () => window.clearTimeout(id);
  }, [removed]);

  if (!mounted) return <div className="mt-10 h-40" aria-hidden="true" />;

  const undo = (
    <div role="status">
      {removed ? (
        <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink py-2 pr-2 pl-4 text-bg shadow-xl md:bottom-6">
          <span className="min-w-0 flex-1 truncate">Removed {removed.item.title}</span>
          <button
            type="button"
            onClick={() => {
              restore(removed.item, removed.index);
              setRemoved(null);
            }}
            className="rounded-full px-4 py-2 font-bold underline"
          >
            Undo
          </button>
        </div>
      ) : null}
    </div>
  );

  if (!saved.length) {
    return (
      <>
        <div className="mt-10 max-w-xl rounded-[18px] border-2 border-dashed border-line p-8">
          <h2 className="text-3xl font-extrabold">Nothing saved yet</h2>
          <p className="mt-2 text-muted">Tap Save on any recipe to keep it here for later.</p>
          <Link href="/search" className="btn btn-primary mt-5">
            Find a recipe
          </Link>
        </div>
        {undo}
      </>
    );
  }

  return (
    <>
      <ul className="mt-10 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3" aria-label="Saved recipes">
        {saved.map((item, index) => {
          const image = responsiveImage(item.image, "thumb");
          const kind = item.key.startsWith("ai:")
            ? "Written by AI"
            : item.key.startsWith("own:")
              ? "Pasted by you"
              : item.key.startsWith("web:")
                ? "Imported"
                : undefined;
          return (
            <li key={item.key} className="flex gap-4">
              <div className="size-24 shrink-0 overflow-hidden rounded-2xl bg-surface-2">
                {image ? (
                  <img
                    src={image.src}
                    srcSet={image.srcSet}
                    sizes={image.sizes}
                    alt=""
                    width={96}
                    height={96}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg">
                  <Link href={item.href} className="inline-block py-0.5 hover:underline">
                    {item.title}
                  </Link>
                </h2>
                {kind || cooked[item.key] ? (
                  <p className="text-sm text-muted">
                    {[kind, cooked[item.key] ? `Made ${cooked[item.key]!.count}×` : ""].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
                {notes[item.key] ? (
                  <p className="mt-1 line-clamp-2 text-sm">
                    <span className="sr-only">Your note: </span>“{notes[item.key]!.text}”
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setRemoved({ item, index });
                    remove(item.key);
                  }}
                  aria-label={`Remove ${item.title}`}
                  className="mt-1 py-1 text-sm font-semibold text-muted underline hover:text-brand"
                >
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {undo}
    </>
  );
}
