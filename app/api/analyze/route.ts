import { extractWithAI } from "@/lib/ai";
import { handleAnalyze } from "@/lib/server";

export const maxDuration = 30;

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const body = await req.json().catch(() => null);
  const r = await handleAnalyze(body, ip, extractWithAI, Date.now(), req.headers.get("content-type") ?? "");
  return Response.json(r.body, { status: r.status });
}
