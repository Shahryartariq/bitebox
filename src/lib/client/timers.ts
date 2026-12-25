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
  const list = read<CookTimer[]>(TIMERS_KEY, EMPTY);
  return Array.isArray(list) ? list : EMPTY;
}

export function useTimers() {
  const [stored] = useStored<CookTimer[]>(TIMERS_KEY, EMPTY);
  const timers = Array.isArray(stored) ? stored : EMPTY;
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

/** Marks timers that ran out and drops very old ones. Returns true while one should be ringing. */
export function tickTimers(now: number): boolean {
  const list = readTimers();
  const kept = list.filter((t) => now - t.endsAt < KEEP_FOR);
  if (kept.length < list.length || kept.some((t) => !t.done && t.endsAt <= now)) {
    write(
      TIMERS_KEY,
      kept.map((t) => (t.endsAt <= now ? { ...t, done: true } : t)),
    );
  }
  return kept.some((t) => t.endsAt <= now && now - t.endsAt < RING_FOR);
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
