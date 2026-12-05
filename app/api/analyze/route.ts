import { aiEngine, reviewWithAI } from "@/lib/ai";
import type { StepEvent } from "@/lib/agent";
import { handleAnalyze, ndjson, type Result } from "@/lib/server";

export const maxDuration = 90; // the review loop makes 2–3 model calls; a long request can take ~25 s to read

const withEngine = (r: Result): Result => ("mode" in r.body && r.body.mode === "ai" ? { ...r, body: { ...r.body, engine: aiEngine() } } : r);

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const body = await req.json().catch(() => null);
  const run = (onStep?: (e: StepEvent) => void) =>
    handleAnalyze(body, ip, reviewWithAI, Date.now(), req.headers.get("content-type") ?? "", onStep).then(withEngine);
  // The app asks for a stream, to show each agent step as it happens; plain JSON callers get one response.
  if (req.headers.get("accept")?.includes("application/x-ndjson")) {
    return new Response(ndjson(run), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
  }
  const r = await run();
  return Response.json(r.body, { status: r.status });
}
