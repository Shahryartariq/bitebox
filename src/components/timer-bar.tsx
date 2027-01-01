"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { openCookFor, useLayer } from "@/lib/client/layers";
import { type CookTimer, notifyDone, RING_FOR, ring, tickTimers, unlockAudio, useTimers } from "@/lib/client/timers";
import { useWakeLock } from "@/lib/client/wake-lock";
import { formatClock, formatSpan } from "@/lib/cook";

/** The current time, updated twice a second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function timeLeft(timer: CookTimer, now: number): string {
  if (!timer.done && timer.endsAt > now) return formatClock((timer.endsAt - now) / 1000);
  const late = Math.floor((now - timer.endsAt) / 60_000);
  return late >= 1 ? `Time's up ${formatSpan(late * 60)} ago` : "Time's up";
}

export function TimerChips({ timers, now }: { timers: CookTimer[]; now: number }) {
  const { remove } = useTimers();
  return (
    <ul aria-label="Timers" className="flex flex-wrap gap-2">
      {timers.map((t) => (
        <li
          key={t.id}
          className={`flex items-center gap-2 rounded-full py-1 pl-3 pr-1 text-sm font-bold ${
            t.done ? "bg-brand text-on-brand" : "bg-surface-3"
          }`}
        >
          <svg
            viewBox="0 0 20 20"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10 6.5V10l2.5 1.5M8 2h4M10 2v2M16.5 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z" />
          </svg>
          <span>
            Step {t.step} · {timeLeft(t, now)}
          </span>
          <button
            type="button"
            onClick={() => remove(t.id)}
            className="grid size-7 place-items-center rounded-full hover:bg-black/10"
            aria-label={t.done ? `Dismiss the step ${t.step} timer` : `Cancel the step ${t.step} timer`}
          >
            <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Tells screen readers when a timer runs out. */
export function TimerAnnouncer({ timers, now }: { timers: CookTimer[]; now: number }) {
  return (
    <p className="sr-only" aria-live="assertive">
      {timers
        .filter((t) => t.done && now - t.endsAt < RING_FOR)
        .map((t) => `Time's up: step ${t.step}, ${formatSpan(t.seconds)}.`)
        .join(" ")}
    </p>
  );
}

/**
 * Running timers, on every page: someone who opens their shopping list while the rice cooks still
 * sees and hears the timer. Cook mode shows the same timers itself, so the bar hides while it's open.
 */
export function TimerBar() {
  const router = useRouter();
  const { timers } = useTimers();
  const cookOpen = useLayer("cook");
  const active = timers.length > 0;
  const now = useNow(active);
  const lastRing = useRef(0);
  // A locked phone can't ring, so the screen stays on for the last half hour of a timer. Longer
  // ones (a four-hour nihari) would only drain the battery; those rely on the notification.
  useWakeLock(timers.some((t) => !t.done && t.endsAt - now < 30 * 60 * 1000));

  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const t = Date.now();
      if (!tickTimers(t, notifyDone)) {
        lastRing.current = 0;
      } else if (t - lastRing.current >= 4000) {
        lastRing.current = t;
        ring();
      }
    };
    const id = window.setInterval(tick, 500);
    // Browsers slow timers down in a tab that isn't in front; catch up the moment the cook is back.
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    // After a reload the browser needs a new tap before it allows sound.
    document.addEventListener("pointerdown", unlockAudio);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("pointerdown", unlockAudio);
    };
  }, [active]);

  if (!active || cookOpen) return null;

  const recipes = [...new Map(timers.map((t) => [t.recipe.href, t.recipe])).values()];
  return (
    <aside
      aria-label="Cooking timers"
      className="pointer-events-auto mx-auto mb-3 w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-line bg-surface p-2.5 shadow-xl"
    >
      <div className="space-y-3">
        {recipes.map((recipe) => (
          <div key={recipe.href} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="mb-1 truncate pl-1 text-sm font-semibold text-muted">{recipe.title}</p>
              <TimerChips timers={timers.filter((t) => t.recipe.href === recipe.href)} now={now} />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!openCookFor(recipe.href)) router.push(`${recipe.href}#cook`);
              }}
              className="btn btn-primary btn-sm shrink-0"
            >
              Open cook mode
            </button>
          </div>
        ))}
      </div>
      <TimerAnnouncer timers={timers} now={now} />
    </aside>
  );
}
