// Framework-free request handling for POST /api/analyze, so it can be tested without Next.js.
import type { AgentResult, StepEvent } from "./agent";
import { analyze, fromAgent, maskContacts, MAX_CHARS, type Analysis } from "./engine";

export type Review = (text: string, context?: { questions: string[] }, onStep?: (e: StepEvent) => void) => Promise<AgentResult>;
export type Result = { status: number; body: Analysis | { error: string } };

const FALLBACK = "AI unavailable, so this is a rules-only review: vague words, dates and missing decisions are still checked.";
const LIMIT = 20;
const WINDOW_MS = 60_000;
// ponytail: per-instance memory; move to Vercel Firewall rate limiting if abused.
const hits = new Map<string, number[]>();

function limited(ip: string, now: number) {
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] >= WINDOW_MS) hits.delete(k);
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > LIMIT;
}

export async function handleAnalyze(body: unknown, ip: string, review: Review, now = Date.now(), contentType?: string, onStep?: (e: StepEvent) => void): Promise<Result> {
  // JSON only: a plain-text form post from another site can't spend AI credits.
  if (contentType !== undefined && !contentType.toLowerCase().startsWith("application/json")) return { status: 415, body: { error: "Send JSON." } };
  const b = (body ?? {}) as { text?: unknown; questions?: unknown };
  if (typeof b.text !== "string" || !b.text.trim()) return { status: 400, body: { error: "Paste a project request first." } };
  if (b.text.length > MAX_CHARS) return { status: 413, body: { error: `Requests are limited to ${MAX_CHARS} characters.` } };
  if (limited(ip, now)) return { status: 429, body: { error: "Too many requests. Wait a minute and try again." } };

  const text = b.text;
  const questions = Array.isArray(b.questions)
    ? b.questions.filter((q): q is string => typeof q === "string").slice(0, 10).map((q) => q.slice(0, 300))
    : [];
  const masked = maskContacts(text);
  try {
    const result = await review(masked, questions.length ? { questions } : undefined, onStep);
    return { status: 200, body: fromAgent(text, result, { verifyText: masked }) };
  } catch (err) {
    console.error("AI extraction failed:", err instanceof Error ? err.name + ": " + err.message : err);
    return { status: 200, body: analyze(text, { notice: FALLBACK }) };
  }
}

// Streamed response: one JSON line per agent step while it works, then one done line with the usual status and body.
// Always ends with a done line, so the browser never waits on a stream that can't finish.
// If the browser goes away mid-review, sends become no-ops, so the review finishes quietly instead of failing.
export function ndjson(run: (onStep: (e: StepEvent) => void) => Promise<Result>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let closed = false;
  return new ReadableStream({
    async start(c) {
      const send = (o: object) => {
        if (closed) return;
        try {
          c.enqueue(enc.encode(JSON.stringify(o) + "\n"));
        } catch {
          closed = true;
        }
      };
      try {
        send({ type: "done", ...(await run((e) => send({ type: "step", ...e }))) });
      } catch (err) {
        console.error("Streamed review failed:", err);
        send({ type: "done", status: 500, body: { error: "The review failed." } });
      }
      if (!closed) c.close();
    },
    cancel() {
      closed = true;
    },
  });
}
