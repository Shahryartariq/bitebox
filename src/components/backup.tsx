"use client";

import { useRef, useState } from "react";
import { BACKUP_MAX_BYTES, makeBackup, restoreBackup } from "@/lib/client/backup";
import { useHydrated } from "@/lib/client/use-hydrated";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Download everything kept in this browser, or add a downloaded file to it. */
export function Backup() {
  const input = useRef<HTMLInputElement>(null);
  const mounted = useHydrated();
  const [note, setNote] = useState("");
  if (!mounted) return null;

  function download() {
    const url = URL.createObjectURL(new Blob([makeBackup()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `bitebox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    // Give the browser time to start reading the file before letting go of it.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setNote("Backup downloaded. Open this page on your other phone and restore it there.");
  }

  async function restore(file: File) {
    const result = file.size > BACKUP_MAX_BYTES ? null : restoreBackup(await file.text().catch(() => ""));
    if (!result) return setNote("That file isn't a Bitebox backup. Nothing was changed.");
    setNote(
      result.recipes || result.items
        ? `Restored ${count(result.recipes, "recipe")} and ${count(result.items, "shopping list item")}.`
        : "Restored. The recipes and list in that backup were already here.",
    );
  }

  return (
    <section aria-labelledby="backup-title" className="mt-16 max-w-2xl rounded-2xl border border-line p-5 sm:p-6">
      <h2 id="backup-title" className="text-xl">
        New phone? Take your recipes with you
      </h2>
      <p className="mt-2 text-muted">
        Everything you save stays in this browser. Download a backup to move your saved recipes, notes and lists, or to
        keep them safe if you clear your browser.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={download} className="btn btn-quiet btn-sm">
          Download backup
        </button>
        <button type="button" onClick={() => input.current?.click()} className="btn btn-quiet btn-sm">
          Restore a backup
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file"
          tabIndex={-1}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Choosing the same file again should work too.
            e.target.value = "";
            if (file) void restore(file);
          }}
        />
      </div>
      <p role="status" className="mt-3 font-semibold empty:hidden">
        {note}
      </p>
    </section>
  );
}
