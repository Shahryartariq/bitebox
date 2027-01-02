import "server-only";
import type { z } from "zod";
import type { LimitResult } from "./ratelimit";

export function jsonError(status: number, error: string, headers?: HeadersInit): Response {
  return Response.json({ error }, { status, headers: { "cache-control": "no-store", ...headers } });
}

/** Browsers always send Origin on POST; refuse requests made from other websites. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // server-to-server calls and old browsers; rate limits still apply
  try {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The body as text, or null when it's larger than `maxBytes`. Stops reading at the limit. */
async function readText(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

export async function readBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxBytes = 24_000,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; response: Response }> {
  if (!isSameOrigin(request)) return { ok: false, response: jsonError(403, "Requests must come from Bitebox.") };
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) return { ok: false, response: jsonError(413, "That request is too large.") };
  let raw: string | null;
  try {
    raw = await readText(request, maxBytes);
  } catch {
    return { ok: false, response: jsonError(400, "The request couldn't be read.") };
  }
  if (raw === null) return { ok: false, response: jsonError(413, "That request is too large.") };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, response: jsonError(400, "The request isn't valid JSON.") };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // Messages written for people are passed on; the checker's own wording ("Invalid string: must
    // match pattern…") means nothing to a visitor.
    const first = parsed.error.issues[0]?.message;
    const ours = first && !/^(?:Invalid|Too (?:big|small)|Unrecognized|Expected)\b/.test(first) ? first : undefined;
    return { ok: false, response: jsonError(400, ours ?? "The request is missing something or isn't valid.") };
  }
  return { ok: true, data: parsed.data };
}

export function limitResponse(result: LimitResult & { reason?: "visitor" | "daily" }): Response {
  const retry = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  const message =
    result.reason === "daily"
      ? "The kitchen helper has answered as many questions as it can today. Please try again tomorrow."
      : `You've asked a lot in a short time. Try again in ${retry < 90 ? `${retry} ${retry === 1 ? "second" : "seconds"}` : `${Math.ceil(retry / 60)} minutes`}.`;
  return jsonError(429, message, { "retry-after": String(retry) });
}

export const AI_OFF_MESSAGE = "The AI kitchen helper isn't set up on this site yet.";
