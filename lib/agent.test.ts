import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { runAgent } from "./agent";

// A scripted model: each call returns the next JSON reply, and records the prompt it was given.
function scripted(...replies: unknown[]) {
  const prompts: string[] = [];
  let n = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async (opts) => {
      prompts.push(JSON.stringify(opts.prompt));
      const reply = replies[Math.min(n++, replies.length - 1)];
      if (reply instanceof Error) throw reply;
      return {
        content: [{ type: "text", text: JSON.stringify(reply) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: { inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 10, text: 10, reasoning: undefined } },
        warnings: [],
      };
    },
  });
  return { model, prompts, calls: () => n };
}

const TEXT = "Hi bhai, mere café ke liye website chahiye. Simple sa design ho, menu page aur online order. Budget is flexible.";
const point = (p: object) => ({ statement: "", status: "confirmed", reason: "", question: "", ...p });

describe("runAgent (Adaption review loop)", () => {
  it("asks the model to repair quotes that aren't word-for-word, and keeps the fixed ones", async () => {
    const { model, prompts, calls } = scripted(
      { kind: "website", points: [point({ field: "deliverable", statement: "Website for a café", quote: "mere café ke liye website chahiye" }), point({ field: "pages", statement: "Menu page", quote: "a menu page" })], missing: [] },
      { fixes: [{ id: 1, quote: "menu page" }] },
      { verdicts: [{ id: 0, verdict: "keep", reason: "", question: "" }, { id: 1, verdict: "keep", reason: "", question: "" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(calls()).toBe(3);
    expect(prompts[1]).toContain("a menu page");
    expect(r.points.map((p) => p.quote)).toEqual(["mere café ke liye website chahiye", "menu page"]);
    expect(r.rejected).toEqual([]);
  });

  it("rejects points whose quotes still aren't in the message after repair", async () => {
    const { model } = scripted(
      { kind: "website", points: [point({ field: "budget", statement: "Budget ₹50,000", quote: "budget of 50000" })], missing: [] },
      { fixes: [{ id: 0, quote: "" }] },
      { verdicts: [] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.points).toEqual([]);
    expect(r.rejected.map((x) => x.quote)).toEqual(["budget of 50000"]);
  });

  it("lets the critic demote a guess to Unclear, with its question", async () => {
    const { model } = scripted(
      { kind: "website", points: [point({ field: "budget", statement: "Budget is flexible", quote: "Budget is flexible" })], missing: [] },
      { verdicts: [{ id: 0, verdict: "unclear", reason: "No amount is given.", question: "What budget range should I plan for?" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.points[0]).toMatchObject({ status: "unclear", reason: "No amount is given.", question: "What budget range should I plan for?" });
  });

  it("lets the critic drop a point that isn't the client's own request", async () => {
    const { model } = scripted(
      { kind: "website", points: [point({ field: "design", statement: "Simple design", quote: "Simple sa design ho" })], missing: [] },
      { verdicts: [{ id: 0, verdict: "drop", reason: "Not a requirement.", question: "" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.points).toEqual([]);
    expect(r.rejected[0].why).toContain("Not a requirement.");
  });

  it("keeps verified points, marked unreviewed, if the critic call fails", async () => {
    const { model } = scripted({ kind: "website", points: [point({ field: "pages", statement: "Menu page", quote: "menu page" })], missing: [] }, new Error("timeout"));
    const r = await runAgent(TEXT, model);
    expect(r.points).toHaveLength(1);
    expect(r.trace.find((t) => t.step === "critic")?.detail).toContain("skipped");
  });

  it("returns the model's tailored questions for decisions the message never covers", async () => {
    const { model } = scripted(
      { kind: "website", points: [], missing: [{ field: "hosting", question: "Do you already have a domain for the café?" }] },
      { verdicts: [] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.missingQuestions.hosting).toBe("Do you already have a domain for the café?");
  });

  it("records a trace of every step", async () => {
    const { model } = scripted(
      { kind: "website", points: [point({ field: "pages", statement: "Menu page", quote: "menu page" })], missing: [] },
      { verdicts: [{ id: 0, verdict: "keep", reason: "", question: "" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.trace.map((t) => t.step)).toEqual(["read", "verify", "critic"]);
  });
});
