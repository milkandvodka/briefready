import { aiEngine, reviewWithAI } from "@/lib/ai";
import { handleAnalyze } from "@/lib/server";

export const maxDuration = 60; // the review loop makes 2–3 model calls

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const body = await req.json().catch(() => null);
  const r = await handleAnalyze(body, ip, reviewWithAI, Date.now(), req.headers.get("content-type") ?? "");
  const body2 = "mode" in r.body && r.body.mode === "ai" ? { ...r.body, engine: aiEngine() } : r.body;
  return Response.json(body2, { status: r.status });
}
