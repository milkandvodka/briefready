import { describe, expect, it } from "vitest";
import type { AgentResult } from "./agent";
import type { AiPoint, Analysis } from "./engine";
import { handleAnalyze } from "./server";

const result = (points: AiPoint[] = []): AgentResult => ({ points, missingQuestions: {}, notWebsite: false, rejected: [], trace: [] });
const never = async (): Promise<AgentResult> => {
  throw new Error("AI must not be called");
};
let n = 0;
const freshIp = () => `10.0.0.${++n}`; // each test gets its own IP so the rate limiter stays out of the way

describe("handleAnalyze", () => {
  it("rejects empty or malformed input with 400", async () => {
    expect((await handleAnalyze({ text: "   " }, freshIp(), never)).status).toBe(400);
    expect((await handleAnalyze(null, freshIp(), never)).status).toBe(400);
    expect((await handleAnalyze({ text: 42 }, freshIp(), never)).status).toBe(400);
  });

  it("rejects text over 6000 chars with 413", async () => {
    expect((await handleAnalyze({ text: "a".repeat(6001) }, freshIp(), never)).status).toBe(413);
  });

  it("falls back to rules-only with a notice when the AI throws", async () => {
    const r = await handleAnalyze({ text: "Build a modern website quickly." }, freshIp(), never);
    const a = r.body as Analysis;
    expect(r.status).toBe(200);
    expect(a.mode).toBe("rules");
    expect(a.notice).toContain("rules-only");
    expect(a.items.find((i) => i.field === "deliverable")?.status).toBe("confirmed");
  });

  it("sends masked text to the AI", async () => {
    let seen = "";
    const spy = async (t: string) => {
      seen = t;
      return result();
    };
    await handleAnalyze({ text: "Website please, mail a@b.com" }, freshIp(), spy);
    expect(seen).toBe("Website please, mail #######");
  });

  it("drops AI points whose quote is not in the request", async () => {
    const fake = async () =>
      result([{ field: "budget", statement: "Budget ₹50,000", quote: "budget is 50000 rupees", status: "confirmed", reason: "", question: "" }]);
    const a = (await handleAnalyze({ text: "Build a modern website quickly." }, freshIp(), fake)).body as Analysis;
    expect(a.mode).toBe("ai");
    expect(a.rejected).toHaveLength(1);
  });

  it("passes the client's questions to the AI when analysing a reply", async () => {
    let ctx: unknown;
    const spy = async (_t: string, c?: { questions: string[] }) => {
      ctx = c;
      return result();
    };
    await handleAnalyze({ text: "Yes, 5 pages.", questions: ["Which pages do you need?"] }, freshIp(), spy);
    expect(ctx).toEqual({ questions: ["Which pages do you need?"] });
  });

  it("returns 429 after 20 requests a minute from one IP, then recovers", async () => {
    const ip = freshIp();
    const quiet = async () => result();
    const t0 = 1_000_000;
    for (let i = 0; i < 20; i++) expect((await handleAnalyze({ text: "website" }, ip, quiet, t0)).status).toBe(200);
    expect((await handleAnalyze({ text: "website" }, ip, quiet, t0 + 1000)).status).toBe(429);
    expect((await handleAnalyze({ text: "website" }, ip, quiet, t0 + 61_000)).status).toBe(200);
  });
});
