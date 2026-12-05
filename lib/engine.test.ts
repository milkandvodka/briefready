import { describe, expect, it } from "vitest";
import { analyze, briefMarkdown, buildQuestions, fieldStatus, locateQuote, maskContacts, type AiPoint } from "./engine";
import { GOLDEN, HOLDOUT, labelOf, report, scoreGolden } from "./golden";

const C = "confirmed" as const;
const U = "unclear" as const;

describe("golden set (rules-only mode)", () => {
  it("meets the Round 1 quality targets", () => {
    const s = scoreGolden(GOLDEN.map((g) => analyze(g.text, null).items));
    console.log(report("golden (rules only)", s));
    expect(s.confirmedPrecision).toBeGreaterThanOrEqual(0.9);
    expect(s.missingRecall).toBeGreaterThanOrEqual(0.9);
    expect(s.unclearRecall).toBeGreaterThanOrEqual(0.9);
  });
  it("keeps Confirmed precision >= 0.85 on the held-out set", () => {
    const s = scoreGolden(HOLDOUT.map((g) => analyze(g.text, null).items), HOLDOUT);
    console.log(report("held-out (rules only)", s));
    expect(s.confirmedPrecision).toBeGreaterThanOrEqual(0.85);
  });
});

describe("robustness", () => {
  it("ignores signature lines and quoted earlier mail", () => {
    const text = GOLDEN[24].text;
    const a = analyze(text, null);
    const sigStart = text.indexOf("Thanks,");
    expect(a.items.filter((i) => i.start !== undefined && i.start >= sigStart)).toEqual([]);
  });
  it("leaves greetings out of quotes but keeps list items together", () => {
    const quotes = (t: string) => analyze(t, null).items.filter((i) => i.quote).map((i) => i.quote);
    expect(quotes(GOLDEN[1].text)).toContain("mere café ke liye website chahiye");
    expect(quotes("Need Home, About, Contact pages.")).toContain("Need Home, About, Contact pages");
  });
  it("locates a Devanagari quote", () => {
    expect(locateQuote("मुझे एक वेबसाइट चाहिए", "वेबसाइट चाहिए")).not.toBeNull();
  });
  it("warns when no deliverable is found", () => {
    expect(analyze("Need a logo for my startup", null).notice).toContain("websites and web apps");
  });
  it("treats a decision as settled when the request names the option", () => {
    expect(fieldStatus(analyze("Payments via Razorpay.", null).items, "features")).toBe(C);
    expect(fieldStatus(analyze("COD se order kar sake.", null).items, "features")).toBe(C);
    expect(fieldStatus(analyze("Around 40 products.", null).items, "features")).toBe(C);
    expect(fieldStatus(analyze("Menu page and online order.", null).items, "features")).toBe(U);
  });
  it("treats a feature the client rules out as settled", () => {
    expect(fieldStatus(analyze("Customers will order on WhatsApp, no online payment.", null).items, "features")).toBe(C);
    expect(fieldStatus(analyze("Payment gateway nahi chahiye.", null).items, "features")).toBe(C);
    expect(fieldStatus(analyze("We don't need a login.", null).items, "features")).toBe(C);
    expect(fieldStatus(analyze("We need a login.", null).items, "features")).toBe(U);
  });
});

describe("locateQuote (evidence lock)", () => {
  const text = "Hi bhai, mere café ke liye website chahiye. Simple sa design ho.";
  it("finds an exact quote and returns its offsets", () => {
    expect(locateQuote(text, "mere café ke liye website chahiye")).toEqual({ start: 9, end: 42 });
  });
  it("ignores case, spacing and punctuation", () => {
    expect(locateQuote(text, "SIMPLE  sa design ho!")).toEqual({ start: 44, end: 63 });
  });
  it("rejects a quote the client never wrote", () => {
    expect(locateQuote(text, "online payment with Razorpay")).toBeNull();
  });
  it("rejects a short paraphrase", () => {
    expect(locateQuote(text, "cafe website")).toBeNull();
  });
  it("rejects a long fabricated quote that shares only some words", () => {
    expect(locateQuote(text, "mere café ke liye online store chahiye")).toBeNull();
  });
  it("accepts a long quote with one word dropped by the model", () => {
    const t = "We need a website where patients can book appointments online and see our services.";
    expect(locateQuote(t, "We need a website where patients can book appointments and see our services")?.start).toBe(0);
  });
});

const point = (p: Partial<AiPoint>): AiPoint => ({ field: "deliverable", statement: "", quote: "", status: C, reason: "", question: "", ...p });

describe("analyze with AI points", () => {
  it("drops an AI claim whose quote is not in the request", () => {
    const a = analyze("Build a modern website quickly.", [point({ field: "budget", statement: "Budget is ₹50,000", quote: "budget of 50000" })]);
    expect(a.rejected).toEqual([{ statement: "Budget is ₹50,000", quote: "budget of 50000" }]);
    expect(a.items.filter((i) => i.field === "budget").map((i) => i.status)).toEqual(["missing"]);
  });
  it("downgrades an AI-confirmed deadline with no exact date", () => {
    const a = analyze("Build a modern website quickly.", [point({ field: "deadline", statement: "Deliver fast", quote: "quickly" })]);
    expect(a.items.find((i) => i.source === "ai")?.status).toBe(U);
  });
  it("keeps an AI-confirmed deadline that has an exact date", () => {
    const a = analyze("Launch on 15 January please.", [point({ field: "deadline", statement: "Launch on 15 January", quote: "Launch on 15 January" })]);
    expect(a.items.find((i) => i.source === "ai")?.status).toBe(C);
  });
  it("keeps a vague word the AI skipped", () => {
    const a = analyze("Build a modern website quickly.", [point({ field: "deliverable", statement: "A website", quote: "Build a modern website" })]);
    expect(labelOf(a.items, "deadline")).toBe(U);
  });
});

describe("buildQuestions", () => {
  it("asks at most 7 questions, most scope-changing first", () => {
    const qs = buildQuestions(analyze("Build a modern website quickly.", null).items);
    expect(qs.map((q) => q.key)).toEqual(["features", "pages", "deadline", "goal", "content", "budget", "design"]);
  });
});

describe("maskContacts", () => {
  it("masks emails and phone numbers without shifting the text", () => {
    expect(maskContacts("Mail a@b.com or call +91 98765 43210 today")).toBe(`Mail ${"#".repeat(7)} or call ${"#".repeat(15)} today`);
  });
});

describe("briefMarkdown", () => {
  it("marks unstated decisions as To be confirmed and quotes the original request", () => {
    const a = analyze("Build a modern website quickly.", null);
    const md = briefMarkdown(a, a.items, []);
    expect(md).toContain("- **Budget:** To be confirmed\n");
    expect(md).toContain("- **Deadline:** To be confirmed (client said: “Build a modern website quickly”)");
    expect(md).toContain("> Build a modern website quickly.");
  });
  it("lists each deliverable once, flagged if any of its points is unclear", () => {
    const a = analyze(GOLDEN[2].text, null);
    const lines = briefMarkdown(a, a.items, []).split("\n").filter((l) => l.startsWith("- [ ] "));
    expect(lines.filter((l) => l.includes("patients can book appointments online"))).toEqual([
      "- [ ] We need a website where patients can book appointments online *(scope to confirm)*",
    ]);
    expect(new Set(lines).size).toBe(lines.length);
  });
  it("shows points the user confirmed by hand as theirs, not the client's", () => {
    const a = analyze("Build a modern website quickly.", null);
    const items = a.items.map((i) =>
      i.field === "deadline" ? { ...i, status: "confirmed" as const, statement: "Live by 20 Jan", edited: true, note: "" } : i,
    );
    expect(briefMarkdown(a, items, [])).toContain("- **Deadline:** Live by 20 Jan (confirmed by you)");
  });
});
