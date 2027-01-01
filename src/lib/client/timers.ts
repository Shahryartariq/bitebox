"use client";

import { useCallback } from "react";
import { read, useStored, write } from "./storage";

export const TIMERS_KEY = "bitebox:timers";
/** How long a finished timer keeps beeping, unless it's dismissed. */
export const RING_FOR = 60_000;
/** Finished timers nobody dismissed disappear after two hours. */
const KEEP_FOR = 2 * 60 * 60 * 1000;

/** A running cooking timer. Kept in the browser, so it survives leaving the recipe or a reload. */
export interface CookTimer {
  id: string;
  step: number;
  seconds: number;
  endsAt: number;
  done: boolean;
  recipe: { title: string; href: string };
}

const EMPTY: CookTimer[] = [];

function readTimers(): CookTimer[] {
  return read<CookTimer[]>(TIMERS_KEY, EMPTY);
}

export function useTimers() {
  const [timers] = useStored<CookTimer[]>(TIMERS_KEY, EMPTY);
  const start = useCallback((timer: Pick<CookTimer, "step" | "seconds" | "recipe">) => {
    const now = Date.now();
    const list = readTimers();
    write(TIMERS_KEY, [
      ...list,
      { ...timer, id: `${now.toString(36)}-${list.length}`, endsAt: now + timer.seconds * 1000, done: false },
    ]);
  }, []);
  const remove = useCallback((id: string) => {
    write(
      TIMERS_KEY,
      readTimers().filter((t) => t.id !== id),
    );
  }, []);
  return { timers, start, remove };
}

/**
 * Marks timers that ran out and drops very old ones. Returns true while one should be ringing.
 * `onDone` hears about each timer the moment it runs out, once.
 */
export function tickTimers(now: number, onDone?: (timer: CookTimer) => void): boolean {
  const list = readTimers();
  const kept = list.filter((t) => now - t.endsAt < KEEP_FOR);
  if (kept.length < list.length || kept.some((t) => !t.done && t.endsAt <= now)) {
    if (onDone) for (const t of kept) if (!t.done && t.endsAt <= now) onDone(t);
    write(
      TIMERS_KEY,
      kept.map((t) => (t.endsAt <= now ? { ...t, done: true } : t)),
    );
  }
  return kept.some((t) => t.endsAt <= now && now - t.endsAt < RING_FOR);
}

/** Can this browser show a notification, and did the cook allow it? */
export function canNotify(): boolean {
  try {
    return "Notification" in window && Notification.permission === "granted";
  } catch {
    return false;
  }
}

/**
 * Asks once, on the tap that starts a timer, to show a notification when it runs out. A browser tab
 * that isn't in front can't be heard, and phones only show a notification through a service worker.
 */
export function askToNotify() {
  try {
    if (!("Notification" in window)) return;
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (Notification.permission === "default") void Notification.requestPermission().catch(() => {});
  } catch {
    // Notifications are extra; the timer still shows and rings on the page.
  }
}

/** "Time's up", as a notification, when the cook is looking at something else. */
export function notifyDone(timer: CookTimer) {
  if (!canNotify() || document.visibilityState === "visible") return;
  const title = `Time's up: ${timer.recipe.title}`;
  const options = { body: `Step ${timer.step} is done.`, tag: timer.id, data: { path: timer.recipe.href } };
  const plain = () => {
    try {
      new Notification(title, options);
    } catch {
      // Phones refuse this form; without a service worker there's nothing more to try.
    }
  };
  try {
    if (!("serviceWorker" in navigator)) return plain();
    void navigator.serviceWorker
      .getRegistration()
      .then((worker) => (worker ? worker.showNotification(title, options) : plain()))
      .catch(plain);
  } catch {
    plain();
  }
}

let audio: AudioContext | null = null;

/** Phones only allow sound after a tap, so this runs on the tap that starts a timer (and later taps). */
export function unlockAudio() {
  try {
    const Ctx =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctx && !audio) audio = new Ctx();
    if (audio?.state !== "running") void audio?.resume().catch(() => {});
  } catch {
    // Sound is optional.
  }
}

/** Three short beeps and a buzz. Made with the Web Audio API so there's no sound file to load. */
export function ring() {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    if (!audio) return;
    const start = audio.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start + i * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.3, start + i * 0.35 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.35 + 0.25);
      osc.connect(gain).connect(audio.destination);
      osc.start(start + i * 0.35);
      osc.stop(start + i * 0.35 + 0.3);
    }
  } catch {
    // No sound is fine; the timer still shows "Time's up".
  }
}
