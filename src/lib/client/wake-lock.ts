"use client";

import { useEffect, useState } from "react";

type WakeLock = { release: () => Promise<void> };

/**
 * Keeps the screen on while `active`, and asks again when the cook comes back to the tab (the
 * browser lets go of it whenever the page is hidden). Returns whether the screen is being kept on.
 */
export function useWakeLock(active: boolean): boolean {
  const [awake, setAwake] = useState(false);

  useEffect(() => {
    if (!active) return;
    let lock: WakeLock | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const api = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } }).wakeLock;
        if (!api || document.visibilityState !== "visible") return;
        const next = await api.request("screen");
        if (cancelled) {
          await next.release();
          return;
        }
        lock = next;
        setAwake(true);
      } catch {
        setAwake(false);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
      setAwake(false);
    };
  }, [active]);

  return awake;
}
