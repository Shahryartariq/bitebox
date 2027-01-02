"use client";

import { useEffect, useRef, useState } from "react";
import { ingredientPhoto, type PreviewPart } from "@/lib/preview";

/** One ingredient's cut-out picture. Tries each name in turn, and shows the first letter when none has a picture. */
function PartPhoto({ part }: { part: PreviewPart }) {
  const [attempt, setAttempt] = useState(0);
  const name = part.photos[attempt];
  if (!name) {
    return (
      <span className="preview-token" aria-hidden="true">
        {part.name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      key={name}
      src={ingredientPhoto(name)}
      alt=""
      width={160}
      height={160}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setAttempt((n) => n + 1)}
      className="preview-photo"
    />
  );
}

/**
 * The recipe at a glance, before cooking: the main ingredients rise out of the dish one at a time,
 * in the order they go in, each with its name and amount. It only moves after a tap, plays backwards
 * with "Put it together", and stands still for people who asked their device for less motion.
 */
export function RecipePreview({
  open,
  onClose,
  title,
  image,
  parts,
  facts,
  onStart,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** The dish photo, already sized for a small picture. */
  image?: string;
  /** Lowest first: the order the ingredients go in. */
  parts: PreviewPart[];
  /** "7 steps · 1 hr 30 min" */
  facts: string;
  /** Opens cook mode; left out when the recipe has no steps. */
  onStart?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [apart, setApart] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (!open) return;
    // Start together, then come apart, so the first thing seen is the dish itself.
    const id = window.setTimeout(() => setApart(true), 350);
    return () => {
      window.clearTimeout(id);
      setApart(false);
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="preview-title"
      onClose={() => {
        if (open) onClose();
      }}
      className="preview m-0 h-dvh max-h-none w-full max-w-none p-0"
    >
      {open ? (
        <div className="mx-auto flex h-full max-w-2xl flex-col">
          <header className="flex items-start gap-3 px-4 pt-4 sm:px-6">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#d9c8b6]">What goes in</p>
              <h2 id="preview-title" className="truncate text-2xl sm:text-3xl">
                {title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid size-11 shrink-0 place-items-center rounded-full border border-white/25 hover:border-white"
              aria-label="Close the preview"
            >
              <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </header>

          <div className="preview-stage" data-apart={apart} style={{ "--parts": parts.length } as React.CSSProperties}>
            <ol className="preview-parts" aria-label="Main ingredients, in the order they go in">
              {parts.map((part, k) => (
                <li key={part.index} className="preview-part" style={{ "--k": k + 1 } as React.CSSProperties}>
                  <PartPhoto part={part} />
                  <p className="preview-label">
                    <span className="block font-bold">{part.name}</span>
                    {part.measure ? <span className="block text-sm text-[#d9c8b6]">{part.measure}</span> : null}
                  </p>
                </li>
              ))}
            </ol>
            <div className="preview-dish">
              {image ? (
                <img src={image} alt="" width={400} height={400} referrerPolicy="no-referrer" />
              ) : (
                <span className="preview-token" aria-hidden="true">
                  {title.slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
          </div>

          <footer className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
            <p className="text-center text-sm text-[#d9c8b6]">{facts}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setApart((v) => !v)}
                className="btn min-h-12 border border-white/30 text-[#f6efe8] hover:border-white"
              >
                {apart ? "Put it together" : "Take it apart"}
              </button>
              {onStart ? (
                <button type="button" onClick={onStart} className="btn min-h-12 bg-[#ff7a3d] text-[#1a0d05]">
                  Start cooking
                </button>
              ) : (
                <button type="button" onClick={onClose} className="btn min-h-12 bg-[#ff7a3d] text-[#1a0d05]">
                  See the recipe
                </button>
              )}
            </div>
          </footer>
        </div>
      ) : null}
    </dialog>
  );
}
