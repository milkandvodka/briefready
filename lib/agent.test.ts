import { describe, expect, it } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { runAgent } from "./agent";
import { FIELD_KEYS, type FieldKey } from "./engine";

// A scripted model: each call returns the next JSON reply, and records the prompt and response format it was given.
function scripted(...replies: unknown[]) {
  const prompts: string[] = [];
  const formats: unknown[] = [];
  let n = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async (opts) => {
      prompts.push(JSON.stringify(opts.prompt));
      formats.push(opts.responseFormat);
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
  return { model, prompts, formats, calls: () => n };
}

const TEXT = "Hi bhai, mere café ke liye website chahiye. Simple sa design ho, menu page aur online order. Budget is flexible.";
const point = (p: object) => ({ statement: "", status: "confirmed", reason: "", question: "", ...p });
// A reading in the per-field shape the schema demands: every checklist field present, in checklist order.
const reading = (pts: Partial<Record<FieldKey, object[]>>, questions: Partial<Record<FieldKey, string>> = {}) => ({
  kind: "website",
  fields: Object.fromEntries(FIELD_KEYS.map((k) => [k, { points: (pts[k] ?? []).map(point), question: questions[k] ?? "" }])),
});

describe("runAgent (Adaption review loop)", () => {
  it("asks the model to answer every checklist field, so a reading can't stop after one point", async () => {
    const { model, formats } = scripted(reading({}), { verdicts: [] });
    await runAgent(TEXT, model);
    const fields = (formats[0] as { schema: { properties: { fields: { required: string[] } } } }).schema.properties.fields;
    expect(fields.required).toEqual([...FIELD_KEYS]);
  });

  it("fails loudly, instead of reporting fields as missing, when a reading leaves a field out", async () => {
    const partial = reading({ deliverable: [{ statement: "Website for a café", quote: "mere café ke liye website chahiye" }] });
    delete (partial.fields as Record<string, unknown>).budget;
    const { model } = scripted(partial, { verdicts: [] });
    await expect(runAgent(TEXT, model)).rejects.toThrow();
  });

  it("files each point under the checklist field it was given for", async () => {
    const { model } = scripted(
      reading({ deliverable: [{ statement: "Website for a café", quote: "mere café ke liye website chahiye" }], design: [{ statement: "Simple design", quote: "Simple sa design ho", status: "unclear", reason: "Subjective.", question: "Any sites you like?" }] }),
      { verdicts: [{ id: 0, verdict: "keep", reason: "", question: "" }, { id: 1, verdict: "keep", reason: "", question: "" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.points.map((p) => [p.field, p.status])).toEqual([["deliverable", "confirmed"], ["design", "unclear"]]);
  });

  it("asks the model to repair quotes that aren't word-for-word, and keeps the fixed ones", async () => {
    const { model, prompts, calls } = scripted(
      reading({ deliverable: [{ statement: "Website for a café", quote: "mere café ke liye website chahiye" }], pages: [{ statement: "Menu page", quote: "a menu page" }] }),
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
    const { model } = scripted(reading({ budget: [{ statement: "Budget ₹50,000", quote: "budget of 50000" }] }), { fixes: [{ id: 0, quote: "" }] }, { verdicts: [] });
    const r = await runAgent(TEXT, model);
    expect(r.points).toEqual([]);
    expect(r.rejected.map((x) => x.quote)).toEqual(["budget of 50000"]);
  });

  it("lets the critic demote a guess to Unclear, with its question", async () => {
    const { model } = scripted(
      reading({ budget: [{ statement: "Budget is flexible", quote: "Budget is flexible" }] }),
      { verdicts: [{ id: 0, verdict: "unclear", reason: "No amount is given.", question: "What budget range should I plan for?" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.points[0]).toMatchObject({ status: "unclear", reason: "No amount is given.", question: "What budget range should I plan for?" });
  });

  it("lets the critic drop a point that isn't the client's own request", async () => {
    const { model } = scripted(
      reading({ design: [{ statement: "Simple design", quote: "Simple sa design ho" }] }),
      { verdicts: [{ id: 0, verdict: "drop", reason: "Not a requirement.", question: "" }] },
    );
    const r = await runAgent(TEXT, model);
    expect(r.points).toEqual([]);
    expect(r.rejected[0].why).toContain("Not a requirement.");
  });

  it("keeps verified points, marked unreviewed, if the critic call fails", async () => {
    const { model } = scripted(reading({ pages: [{ statement: "Menu page", quote: "menu page" }] }), new Error("timeout"));
    const r = await runAgent(TEXT, model);
    expect(r.points).toHaveLength(1);
    expect(r.trace.find((t) => t.step === "critic")?.detail).toContain("skipped");
  });

  it("returns the model's tailored questions for decisions the message never covers", async () => {
    const { model } = scripted(reading({}, { hosting: "Do you already have a domain for the café?" }), { verdicts: [] });
    const r = await runAgent(TEXT, model);
    expect(r.missingQuestions.hosting).toBe("Do you already have a domain for the café?");
  });

  it("records a trace of every step", async () => {
    const { model } = scripted(reading({ pages: [{ statement: "Menu page", quote: "menu page" }] }), { verdicts: [{ id: 0, verdict: "keep", reason: "", question: "" }] });
    const r = await runAgent(TEXT, model);
    expect(r.trace.map((t) => t.step)).toEqual(["read", "verify", "critic"]);
  });
});

describe("runAgent progress", () => {
  it("reports each step as it starts and as it finishes, in order", async () => {
    const { model } = scripted(reading({ pages: [{ statement: "Menu page", quote: "menu page" }] }), { verdicts: [{ id: 0, verdict: "keep", reason: "", question: "" }] });
    const events: string[] = [];
    await runAgent(TEXT, model, { onStep: (e) => events.push(e.running ? `${e.step}…` : `${e.step} done`) });
    expect(events).toEqual(["read…", "read done", "verify…", "verify done", "critic…", "critic done"]);
  });

  it("reports a skipped step as finished, so the progress list never hangs", async () => {
    const { model } = scripted(reading({ pages: [{ statement: "Menu page", quote: "menu page" }] }), new Error("timeout"));
    const events: string[] = [];
    await runAgent(TEXT, model, { onStep: (e) => events.push(e.running ? `${e.step}…` : `${e.step} done`) });
    expect(events.slice(-2)).toEqual(["critic…", "critic done"]);
  });
});

describe("runAgent repair step", () => {
  it("gives the repair call its own instructions, not the per-field reading ones", async () => {
    const { model, prompts } = scripted(
      reading({ pages: [{ statement: "Menu page", quote: "a menu page" }] }),
      { fixes: [{ id: 0, quote: "menu page" }] },
      { verdicts: [{ id: 0, verdict: "keep", reason: "", question: "" }] },
    );
    await runAgent(TEXT, model);
    expect(prompts[1]).not.toContain("an entry for every checklist field");
    expect(prompts[1]).toContain("exact words");
  });
});
