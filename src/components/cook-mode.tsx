"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findTimers, formatClock, formatSpan } from "@/lib/cook";

interface Timer {
  id: number;
  step: number;
  label: string;
  seconds: number;
  endsAt: number;
  done: boolean;
}

type WakeLock = { release: () => Promise<void> };

/** Three short beeps. Made with the Web Audio API so there's no sound file to load. */
function beep(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    const start = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start + i * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.3, start + i * 0.35 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.35 + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start + i * 0.35);
      osc.stop(start + i * 0.35 + 0.3);
    }
  } catch {
    // No sound is fine; the timer still shows "Time's up".
  }
}

function Icon({
  name,
  className = "size-5",
}: {
  name: "close" | "spark" | "left" | "right" | "timer";
  className?: string;
}) {
  const paths = {
    close: <path d="M5 5l10 10M15 5L5 15" />,
    spark: (
      <path d="M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4-4.4-1.6 4.4-1.6zM15.5 13l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    ),
    left: <path d="M12 4l-6 6 6 6" />,
    right: <path d="M8 4l6 6-6 6" />,
    timer: <path d="M10 6.5V10l2.5 1.5M8 2h4M10 2v2M16.5 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z" />,
  };
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

/**
 * Cook mode: the recipe one step at a time, in large text, with the ingredients each step needs,
 * timers for the times a step mentions, and the screen kept on. Stays mounted while closed so the
 * cook's place and running timers survive closing it.
 */
export function CookMode({
  open,
  onClose,
  title,
  steps,
  items,
  perStep,
  onAskAi,
  onOpen,
  note,
  onNoteChange,
  madeCount,
  onMade,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  steps: string[];
  /** What to show for each ingredient (amount scaled, swaps applied). */
  items: string[];
  /** For each step, the indexes of the ingredients it mentions. */
  perStep: number[][];
  onAskAi: () => void;
  /** Reopen cook mode from the timer bar shown on the recipe page. */
  onOpen: () => void;
  /** The cook's own note on this recipe. */
  note: string;
  onNoteChange: (text: string) => void;
  /** How many times this browser marked the recipe as made. */
  madeCount: number;
  onMade: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  /** 0 is "Get ready", 1…n are the steps, n + 1 is the end. */
  const [page, setPage] = useState(0);
  const [timers, setTimers] = useState<Timer[]>([]);
  const timersRef = useRef(timers);
  const [now, setNow] = useState(() => Date.now());
  const [awake, setAwake] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [marked, setMarked] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const lastPage = steps.length + 1;
  const stepTimers = useMemo(() => steps.map((s) => findTimers(s)), [steps]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    document.documentElement.classList.toggle("overflow-hidden", open);
  }, [open]);

  useEffect(() => () => document.documentElement.classList.remove("overflow-hidden"), []);

  // Keep the screen on while cooking, and ask again when the cook comes back to the tab.
  useEffect(() => {
    if (!open) return;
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
  }, [open]);

  useEffect(() => {
    timersRef.current = timers;
  }, [timers]);

  const running = timers.some((t) => !t.done);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const finished = timersRef.current.filter((timer) => !timer.done && timer.endsAt <= t).map((timer) => timer.id);
      if (!finished.length) return;
      beep(audioRef.current);
      navigator.vibrate?.([300, 150, 300, 150, 300]);
      const first = timersRef.current.find((timer) => timer.id === finished[0]);
      if (first) setAnnounce(`Time's up: step ${first.step}, ${formatSpan(first.seconds)}.`);
      setTimers((list) => list.map((timer) => (finished.includes(timer.id) ? { ...timer, done: true } : timer)));
    }, 500);
    return () => window.clearInterval(id);
  }, [running]);

  const go = useCallback(
    (next: number) => {
      const target = Math.max(0, Math.min(lastPage, next));
      setPage(target);
      setMarked(false);
      setAnnounce(
        target === 0 ? "Get ready" : target === lastPage ? "All steps done" : `Step ${target} of ${steps.length}`,
      );
      ref.current?.querySelector("[data-cook-body]")?.scrollTo({ top: 0 });
    },
    [lastPage, steps.length],
  );

  const startTimer = useCallback((step: number, label: string, seconds: number) => {
    try {
      const Ctx =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx && !audioRef.current) audioRef.current = new Ctx();
      void audioRef.current?.resume();
    } catch {
      // Sound is optional.
    }
    const start = Date.now();
    setNow(start);
    setTimers((list) => [
      ...list,
      { id: start + list.length, step, label, seconds, endsAt: start + seconds * 1000, done: false },
    ]);
    setAnnounce(`Timer started: ${formatSpan(seconds)}.`);
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea")) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      go(page + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(page - 1);
    }
  }

  const step = page >= 1 && page <= steps.length ? page : null;
  const progress = Math.round((Math.min(page, steps.length) / Math.max(1, steps.length)) * 100);
  const active = timers.filter((t) => !t.done || now - t.endsAt < 10 * 60 * 1000);

  const timerList = active.length ? (
    <ul aria-label="Timers" className="flex flex-wrap gap-2">
      {active.map((t) => (
        <li
          key={t.id}
          className={`flex items-center gap-2 rounded-full py-1 pl-3 pr-1 text-sm font-bold ${
            t.done ? "bg-brand text-on-brand" : "bg-surface-3"
          }`}
        >
          <Icon name="timer" className="size-4" />
          <span>
            Step {t.step} · {t.done ? "Time's up" : formatClock((t.endsAt - now) / 1000)}
          </span>
          <button
            type="button"
            onClick={() => setTimers((list) => list.filter((x) => x.id !== t.id))}
            className="grid size-7 place-items-center rounded-full hover:bg-black/10"
            aria-label={t.done ? `Dismiss the step ${t.step} timer` : `Cancel the step ${t.step} timer`}
          >
            <Icon name="close" className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <>
      <dialog
        ref={ref}
        aria-labelledby="cook-title"
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
        onKeyDown={onKeyDown}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-bg p-0 text-ink backdrop:bg-bg"
      >
        {open ? (
          <div className="mx-auto flex h-full max-w-3xl flex-col">
            <header className="flex items-center gap-2 px-3 pt-3 sm:px-5">
              <button
                type="button"
                onClick={onClose}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-line hover:border-ink"
                aria-label="Exit cook mode"
              >
                <Icon name="close" />
              </button>
              <div className="min-w-0 flex-1 px-1">
                <h2 id="cook-title" className="truncate text-lg">
                  {title}
                </h2>
                <p className="text-sm font-semibold text-muted">
                  {step ? `Step ${step} of ${steps.length}` : page === 0 ? "Get ready" : "Done"}
                  {awake ? " · Screen stays on" : ""}
                </p>
              </div>
              <button type="button" onClick={onAskAi} className="btn btn-quiet btn-sm shrink-0">
                <Icon name="spark" className="size-4 text-brand" />
                Ask AI
              </button>
            </header>

            <div className="mx-3 mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3 sm:mx-5" aria-hidden="true">
              <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${progress}%` }} />
            </div>

            {timerList ? <div className="px-3 pt-3 sm:px-5">{timerList}</div> : null}

            <div
              data-cook-body
              // Scrollable, so keyboard users can reach it even when a step has no buttons.
              tabIndex={0}
              className="flex-1 overflow-y-auto px-5 py-6 sm:px-8"
              onPointerDown={(e) => {
                if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("input, textarea, button")) return;
                swipeRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                const start = swipeRef.current;
                swipeRef.current = null;
                if (!start) return;
                const dx = e.clientX - start.x;
                const dy = e.clientY - start.y;
                if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(page + (dx < 0 ? 1 : -1));
              }}
            >
              {page === 0 ? (
                <section aria-labelledby="ready-title">
                  <h3 id="ready-title" className="text-3xl sm:text-4xl">
                    Get these ready
                  </h3>
                  <p className="mt-2 text-muted">
                    {steps.length} steps. Swipe or use the buttons to move between them.
                  </p>
                  {note ? (
                    <p className="mt-5 rounded-2xl bg-brand-soft p-4 text-lg">
                      <strong>Your note:</strong> {note}
                    </p>
                  ) : null}
                  <ul className="mt-6 divide-y divide-line text-xl">
                    {items.map((text, i) => (
                      <li key={i} className="py-3">
                        {text}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : step ? (
                <section aria-label={`Step ${step}`}>
                  <p className="text-[1.6rem] font-semibold leading-snug sm:text-3xl sm:leading-snug">
                    {steps[step - 1]}
                  </p>
                  {stepTimers[step - 1]?.length ? (
                    <ul className="mt-6 flex flex-wrap gap-x-4 gap-y-3">
                      {stepTimers[step - 1]!.map((t, i) => (
                        <li key={i} className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            onClick={() => startTimer(step, t.label, t.seconds)}
                            className="btn btn-quiet"
                            aria-label={`Start the ${formatSpan(t.seconds)} timer`}
                          >
                            <Icon name="timer" />
                            {formatSpan(t.seconds)} timer
                          </button>
                          {/[-–]|\bto\b|\bor\b/.test(t.label) ? (
                            <span className="text-sm text-muted">
                              The recipe says {t.label}: check at the short end.
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {perStep[step - 1]?.length ? (
                    <div className="mt-8 rounded-2xl bg-surface-2 p-5">
                      <h3 className="text-lg">For this step</h3>
                      <ul className="mt-2 space-y-1.5 text-lg">
                        {perStep[step - 1]!.map((i) => (
                          <li key={i}>{items[i]}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </section>
              ) : (
                <section
                  aria-labelledby="done-title"
                  className="mx-auto grid min-h-full max-w-xl content-center text-center"
                >
                  <h3 id="done-title" className="text-4xl">
                    That&apos;s it. Enjoy your {title}!
                  </h3>
                  <div className="mt-6" aria-live="polite">
                    {marked ? (
                      <p className="font-semibold text-basil">
                        Saved. You&apos;ve made this {madeCount === 1 ? "once" : `${madeCount} times`}.
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onMade();
                          setMarked(true);
                        }}
                        className="btn btn-primary"
                      >
                        I made it
                      </button>
                    )}
                  </div>
                  <label htmlFor="cook-note" className="mt-8 block text-left font-bold">
                    Anything to remember next time?
                  </label>
                  <textarea
                    id="cook-note"
                    value={note}
                    onChange={(e) => onNoteChange(e.target.value)}
                    rows={3}
                    maxLength={1000}
                    placeholder="e.g. Less chilli. Needed 10 more minutes."
                    className="field mt-2 min-h-24 resize-y text-left"
                  />
                  <p className="mt-2 text-left text-sm text-muted">Saved as you type. It shows on the recipe page.</p>
                  <div className="mt-8 flex flex-wrap justify-center gap-3">
                    <button type="button" onClick={onClose} className="btn btn-quiet">
                      Back to the recipe
                    </button>
                    <button type="button" onClick={() => go(1)} className="btn btn-quiet">
                      Start again
                    </button>
                  </div>
                </section>
              )}
            </div>

            <nav
              aria-label="Steps"
              className="grid grid-cols-2 gap-3 border-t border-line px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5"
            >
              <button
                type="button"
                onClick={() => go(page - 1)}
                disabled={page === 0}
                className="btn btn-quiet min-h-14 text-lg"
              >
                <Icon name="left" />
                Back
              </button>
              <button
                type="button"
                onClick={() => go(page + 1)}
                disabled={page === lastPage}
                className="btn btn-primary min-h-14 text-lg"
              >
                {page === 0 ? "Start" : page === steps.length ? "Finish" : "Next"}
                <Icon name="right" />
              </button>
            </nav>
            <p className="sr-only" aria-live="polite">
              {announce}
            </p>
          </div>
        ) : null}
      </dialog>

      {!open && active.length ? (
        <div
          className="fixed inset-x-3 top-[4.5rem] z-30 mx-auto flex max-w-md flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3 shadow-xl"
          data-print="hide"
        >
          {timerList}
          <button type="button" onClick={onOpen} className="btn btn-primary btn-sm">
            Open cook mode
          </button>
          <p className="sr-only" aria-live="polite">
            {announce}
          </p>
        </div>
      ) : null}
    </>
  );
}
