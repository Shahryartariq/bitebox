"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { isNewPage, showOfflineNote, useOffline, useOfflineNote } from "@/lib/client/connection";
import { useStorageTrouble } from "@/lib/client/storage";

/** Pages that are already in the browser and only show what it keeps, so they open without internet. */
const WORKS_OFFLINE = new Set(["/", "/saved", "/list"]);

/** The page a click will open, or undefined when it doesn't leave this page or leaves the site. */
function destination(event: MouseEvent): URL | undefined {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a");
  if (!link?.href || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
  const url = new URL(link.href);
  return url.origin === window.location.origin && isNewPage(url) ? url : undefined;
}

/** A thin moving line at the top from the moment someone taps a link until the new page is there. */
function Progress() {
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const start = () => setLoading(true);
    const onClick = (event: MouseEvent) => {
      const url = destination(event);
      if (!url) return;
      if (!navigator.onLine && !WORKS_OFFLINE.has(url.pathname)) {
        // Without this the browser replaces the whole site with its own error page.
        event.preventDefault();
        event.stopPropagation();
        showOfflineNote();
        return;
      }
      start();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("bitebox:navigate", start);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("bitebox:navigate", start);
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    // A link can end on the page it started from; don't leave the line there forever.
    const id = window.setTimeout(() => setLoading(false), 20_000);
    return () => window.clearTimeout(id);
  }, [loading]);

  return (
    <div role="status" data-print="hide">
      {loading ? (
        <div className="nav-progress fixed inset-x-0 top-0 z-50 h-1 overflow-hidden">
          <span className="sr-only">Loading…</span>
        </div>
      ) : null}
    </div>
  );
}

function ProgressForPage() {
  // A new address means the page arrived: the key starts the line over, hidden.
  return <Progress key={`${usePathname()}?${useSearchParams()}`} />;
}

/** Says so when the internet drops, instead of leaving people to find out from a broken page. */
export function OfflineNote() {
  const offline = useOffline();
  const blocked = useOfflineNote();
  return (
    <div role="status" data-print="hide">
      {offline ? (
        <p className="bg-ink px-4 py-2 text-center text-sm font-semibold text-bg">
          {blocked
            ? "You're offline, so that page can't open. Try again when you're connected."
            : "You're offline. This page still works, but new recipes, search and AI need internet."}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Says so when the browser won't keep things (private window, storage full or blocked). Without
 * this, a saved recipe would quietly vanish when the tab closes.
 */
export function StorageNote() {
  const trouble = useStorageTrouble();
  return (
    <div role="status" data-print="hide">
      {trouble ? (
        <p className="pointer-events-auto bg-brand px-4 py-2 text-center text-sm font-semibold text-on-brand">
          Your browser isn&apos;t letting Bitebox keep things, so what you save or add now will be gone when you close
          this tab. Free some space or leave private browsing, then save again.
        </p>
      ) : null}
    </div>
  );
}

export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <ProgressForPage />
    </Suspense>
  );
}
