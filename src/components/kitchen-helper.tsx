"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QUICK_ASKS, type QuickAsk } from "@/lib/ai/quick-asks";
import type { CookingInput, RecipeRef } from "@/lib/ai/schemas";
import { AiError, askKitchenHelper, type ChatMessage } from "@/lib/client/ai";
import { useChat } from "@/lib/client/storage";
import { AnswerText } from "./answer-text";

const QUICK_LABELS: Record<QuickAsk, string> = {
  spicier: "Make it spicier",
  creamier: "Make it creamier",
  "no-oil": "Cook it without oil",
  "no-salt": "Cook it without salt",
  vegetarian: "Make it vegetarian",
  lighter: "Make it healthier",
  faster: "Make it faster",
  serve: "What goes with it?",
};

/**
 * One conversation per recipe page. The page section and the "Ask AI" sheet both show it, so a
 * question asked in cook mode is still there at the bottom of the page. It's kept in the browser for
 * a day under `chatKey`, so a reload or a look at the shopping list doesn't lose the answers.
 */
export function useKitchenHelper(recipe: RecipeRef, chatKey: string, cooking?: CookingInput, copy?: RecipeRef) {
  const { messages, setMessages } = useChat(chatKey);
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [announce, setAnnounce] = useState("");
  /** Which view asked last, so only that one scrolls to the answer. */
  const [origin, setOrigin] = useState("");
  const controllerRef = useRef<AbortController | null>(null);
  const messagesRef = useRef(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const ask = useCallback(
    async (text: string, from: string) => {
      const content = text.trim().slice(0, 500);
      if (!content || controllerRef.current) return;
      const history: ChatMessage[] = [...messagesRef.current, { role: "user" as const, content }];
      setMessages(history);
      setQuestion("");
      setError(null);
      setBusy(true);
      setStreaming("");
      setAnnounce("");
      setOrigin(from);
      const controller = new AbortController();
      controllerRef.current = controller;
      let partial = "";
      const onText = (t: string) => {
        partial = t;
        setStreaming(t);
      };
      try {
        const answer = await askKitchenHelper(recipe, history, onText, controller.signal, cooking, copy);
        setMessages([...history, { role: "assistant", content: answer.trim() }]);
        setAnnounce("Answer ready.");
      } catch (err) {
        const stopped = (err as Error).name === "AbortError";
        if (partial.trim()) {
          // Keep what already arrived when the cook presses Stop or the connection drops.
          setMessages([...history, { role: "assistant", content: `${partial.trim()} …` }]);
          if (stopped) setAnnounce("Answer stopped.");
          else setError("The connection dropped before the answer was finished. Ask again to get all of it.");
        } else {
          if (!stopped) setError(err instanceof AiError ? err.message : "The AI couldn't answer. Please try again.");
          setMessages(history.slice(0, -1));
          setQuestion(content);
        }
      } finally {
        setStreaming("");
        setBusy(false);
        controllerRef.current = null;
      }
    },
    [recipe, cooking, copy, setMessages],
  );

  const stop = useCallback(() => controllerRef.current?.abort(), []);
  const clear = useCallback(() => {
    setMessages([]);
    setError(null);
  }, [setMessages]);

  return { messages, streaming, busy, error, question, setQuestion, announce, origin, ask, stop, clear };
}

export type KitchenHelperState = ReturnType<typeof useKitchenHelper>;

/** Quick asks, the conversation and the question box. */
function HelperBody({ helper, id }: { helper: KitchenHelperState; id: string }) {
  const { messages, streaming, busy, error, question, setQuestion, announce, origin, ask, stop, clear } = helper;
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (origin !== id || (!busy && !messages.length)) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [origin, id, busy, messages.length]);

  return (
    <>
      <div className="mt-5 flex flex-wrap gap-2">
        {(Object.keys(QUICK_ASKS) as QuickAsk[]).map((key) => (
          <button
            key={key}
            type="button"
            disabled={busy}
            onClick={() => ask(QUICK_ASKS[key], id)}
            className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold hover:border-brand hover:text-brand disabled:opacity-50"
          >
            {QUICK_LABELS[key]}
          </button>
        ))}
      </div>

      {messages.length || busy ? (
        <ol className="mt-6 space-y-4" aria-label="Conversation">
          {messages.map((m, i) => (
            <li key={i} className={m.role === "user" ? "flex justify-end" : ""}>
              {m.role === "user" ? (
                <p className="max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-bg">{m.content}</p>
              ) : (
                <div className="max-w-prose rounded-2xl rounded-bl-sm bg-surface px-5 py-4 shadow-sm">
                  <AnswerText text={m.content} />
                </div>
              )}
            </li>
          ))}
          {busy ? (
            <li>
              <div className="max-w-prose rounded-2xl rounded-bl-sm bg-surface px-5 py-4 shadow-sm" aria-busy="true">
                {streaming ? (
                  <AnswerText text={streaming} />
                ) : (
                  <p className="text-muted" role="status">
                    Thinking…
                  </p>
                )}
              </div>
            </li>
          ) : null}
        </ol>
      ) : null}
      <div ref={endRef} />
      <p className="sr-only" aria-live="polite">
        {origin === id ? announce : ""}
      </p>

      {error && origin === id ? (
        <p role="alert" className="mt-4 rounded-xl border border-brand/50 bg-surface px-4 py-3">
          {error}
        </p>
      ) : null}

      <form
        className="mt-5 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question, id);
        }}
      >
        <label htmlFor={`${id}-question`} className="sr-only">
          Your question
        </label>
        <input
          id={`${id}-question`}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g. I don't have cream. What can I use?"
          maxLength={500}
          autoComplete="off"
          className="field"
        />
        {busy ? (
          <button type="button" className="btn btn-quiet shrink-0" onClick={stop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="btn btn-primary shrink-0" disabled={!question.trim()}>
            Ask
          </button>
        )}
      </form>
      <p className="mt-2 text-xs text-muted">
        AI answers can be wrong. Check allergens yourself.
        {messages.length && !busy ? (
          <>
            {" "}
            <button type="button" onClick={clear} className="py-1 font-semibold underline hover:text-ink">
              Clear this conversation
            </button>
          </>
        ) : null}
      </p>
    </>
  );
}

/** The "Ask AI about this recipe" section at the end of a recipe page. */
export function KitchenHelper({ helper, title }: { helper: KitchenHelperState; title: string }) {
  return (
    <section
      id="ask-ai"
      aria-labelledby="helper-title"
      data-print="hide"
      className="scroll-mt-20 rounded-3xl bg-surface-2 p-5 sm:p-8"
    >
      <h2 id="helper-title" className="section-title">
        Ask AI about this recipe
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        Tap a question or type your own. The AI knows the ingredients and steps of {title}.
      </p>
      <HelperBody helper={helper} id="helper" />
    </section>
  );
}

/** The same helper in a sheet, so the cook can ask without leaving their place. */
export function AskSheet({
  helper,
  title,
  open,
  onClose,
}: {
  helper: KitchenHelperState;
  title: string;
  open: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      aria-labelledby="sheet-title"
      className="sheet m-0 mt-auto w-full max-w-none rounded-t-3xl border border-line bg-surface-2 p-0 text-ink shadow-2xl backdrop:bg-black/50 sm:m-auto sm:w-[min(40rem,calc(100vw-2rem))] sm:rounded-3xl"
    >
      {open ? (
        <div className="max-h-[85dvh] overflow-y-auto overscroll-contain p-5 sm:p-7">
          <div className="flex items-start gap-4">
            <div className="flex-1">
              <h2 id="sheet-title" className="text-2xl">
                Ask AI about this recipe
              </h2>
              <p className="mt-1 text-sm text-muted">The AI knows the ingredients and steps of {title}.</p>
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-surface hover:border-ink"
              aria-label="Close"
            >
              <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <HelperBody helper={helper} id="sheet" />
        </div>
      ) : null}
    </dialog>
  );
}
