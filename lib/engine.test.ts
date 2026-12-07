import { describe, expect, it } from "vitest";
import type { AgentResult } from "./agent";
import { analyze, briefMarkdown, buildQuestions, checklist, fieldStatus, fromAgent, locateQuote, maskContacts, readiness, type AiPoint } from "./engine";
import { GOLDEN, HOLDOUT, report, scoreGolden } from "./golden";

const C = "confirmed" as const;
const U = "unclear" as const;

describe("golden set (rules-only mode)", () => {
  it("meets the Round 1 quality targets", () => {
    const s = scoreGolden(GOLDEN.map((g) => analyze(g.text).items));
    console.log(report("golden (rules only)", s));
    expect(s.confirmedPrecision).toBeGreaterThanOrEqual(0.9);
    expect(s.missingRecall).toBeGreaterThanOrEqual(0.9);
    expect(s.unclearRecall).toBeGreaterThanOrEqual(0.9);
  });
  it("keeps Confirmed precision >= 0.85 on the held-out set", () => {
    const s = scoreGolden(HOLDOUT.map((g) => analyze(g.text).items), HOLDOUT);
    console.log(report("held-out (rules only)", s));
    expect(s.confirmedPrecision).toBeGreaterThanOrEqual(0.85);
  });
});

describe("robustness", () => {
  it("ignores signature lines and quoted earlier mail", () => {
    const text = GOLDEN[24].text;
    const a = analyze(text);
    const sigStart = text.indexOf("Thanks,");
    expect(a.items.filter((i) => i.start !== undefined && i.start >= sigStart)).toEqual([]);
  });
  it("leaves greetings out of quotes but keeps list items together", () => {
    const quotes = (t: string) => analyze(t).items.filter((i) => i.quote).map((i) => i.quote);
    expect(quotes(GOLDEN[1].text)).toContain("mere café ke liye website chahiye");
    expect(quotes("Need Home, About, Contact pages.")).toContain("Need Home, About, Contact pages");
    expect(quotes("Pages: Home, Services, Book an appointment, Contact.")).toContain("Pages: Home, Services, Book an appointment, Contact");
  });
  it("locates a Devanagari quote", () => {
    expect(locateQuote("मुझे एक वेबसाइट चाहिए", "वेबसाइट चाहिए")).not.toBeNull();
  });
  it("warns when no deliverable is found", () => {
    expect(analyze("Need a logo for my startup").notice).toContain("websites and web apps");
  });
  it("treats a decision as settled when the request names the option", () => {
    expect(fieldStatus(analyze("Payments via Razorpay.").items, "features")).toBe(C);
    expect(fieldStatus(analyze("COD se order kar sake.").items, "features")).toBe(C);
    expect(fieldStatus(analyze("Around 40 products.").items, "features")).toBe(C);
    expect(fieldStatus(analyze("Menu page and online order.").items, "features")).toBe(U);
  });
  it("treats a feature the client rules out as settled", () => {
    expect(fieldStatus(analyze("Customers will order on WhatsApp, no online payment.").items, "features")).toBe(C);
    expect(fieldStatus(analyze("Payment gateway nahi chahiye.").items, "features")).toBe(C);
    expect(fieldStatus(analyze("We don't need a login.").items, "features")).toBe(C);
    expect(fieldStatus(analyze("We need a login.").items, "features")).toBe(U);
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
const result = (p: Partial<AgentResult> = {}): AgentResult => ({ points: [], missingQuestions: {}, notWebsite: false, rejected: [], trace: [], usage: { input: 0, output: 0 }, ...p });

describe("fromAgent (AI review to brief items)", () => {
  it("keeps verified points with offsets into the original text, even when the AI saw masked text", () => {
    const text = "Website please, mail a@b.com. Budget ₹20,000.";
    const a = fromAgent(text, result({ points: [point({ field: "budget", statement: "Budget ₹20,000", quote: "Budget ₹20,000" })] }), { verifyText: maskContacts(text) });
    const b = a.items.find((i) => i.field === "budget")!;
    expect([text.slice(b.start, b.end), b.status, a.mode]).toEqual(["Budget ₹20,000", C, "ai"]);
  });
  it("gives confirmed points a plain reason, whatever the model wrote", () => {
    const a = fromAgent("Need a menu page.", result({ points: [point({ field: "pages", statement: "Menu page", quote: "menu page", reason: "," })] }));
    expect(a.items.find((i) => i.field === "pages")?.reason).toBe("Stated in the request.");
  });
  it("still drops a point whose quote isn't in the text", () => {
    const a = fromAgent("Build a modern website quickly.", result({ points: [point({ field: "budget", statement: "Budget ₹50,000", quote: "budget of 50000" })] }));
    expect(a.rejected).toEqual([{ statement: "Budget ₹50,000", quote: "budget of 50000" }]);
    expect(a.items.filter((i) => i.field === "budget").map((i) => i.status)).toEqual(["missing"]);
  });
  it("fills Missing from the checklist with the agent's tailored questions", () => {
    const a = fromAgent("Build a website.", result({ missingQuestions: { features: "Should the café site take orders, or just show the menu?" } }));
    expect(a.items.find((i) => i.field === "features")).toMatchObject({ status: "missing", question: "Should the café site take orders, or just show the menu?" });
    expect(buildQuestions(a.items).map((q) => q.text)).toContain("Should the café site take orders, or just show the menu?");
  });
  it("shows the not-a-website notice when the agent says so, and keeps the trace", () => {
    const trace = [{ step: "read" as const, detail: "1 points", ms: 5 }];
    const a = fromAgent("Need a logo", result({ notWebsite: true, trace }));
    expect(a.notice).toContain("websites and web apps");
    expect(a.trace).toEqual(trace);
  });
});

describe("buildQuestions", () => {
  it("asks at most 7 questions, most scope-changing first", () => {
    const qs = buildQuestions(analyze("Build a modern website quickly.").items);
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
    const a = analyze("Build a modern website quickly.");
    const md = briefMarkdown(a, a.items, []);
    expect(md).toContain("- **Budget:** To be confirmed\n");
    expect(md).toContain("- **Deadline:** To be confirmed (client said: “Build a modern website quickly”)");
    expect(md).toContain("> Build a modern website quickly.");
  });
  it("lists each deliverable once, flagged if any of its points is unclear", () => {
    const a = analyze(GOLDEN[2].text);
    const lines = briefMarkdown(a, a.items, []).split("\n").filter((l) => l.startsWith("- [ ] "));
    expect(lines.filter((l) => l.includes("patients can book appointments online"))).toEqual([
      "- [ ] We need a website where patients can book appointments online *(to be confirmed)*",
    ]);
    expect(new Set(lines).size).toBe(lines.length);
  });
  it("lists one deliverable per client phrase, even when the phrase settles two fields", () => {
    const base = { status: "confirmed" as const, reason: "Stated in the request.", source: "ai" as const };
    const items = [
      { ...base, id: "a", field: "features" as const, statement: "Instagram link needed", quote: "Insta link" },
      { ...base, id: "b", field: "integrations" as const, statement: "Instagram integration needed", quote: "Insta link" },
      { ...base, id: "c", field: "pages" as const, statement: "Menu page", quote: "menu page" },
    ];
    expect(checklist(items).map((i) => i.statement)).toEqual(["Instagram link needed", "Menu page"]);
  });
  it("shows points the user confirmed by hand as theirs, not the client's", () => {
    const a = analyze("Build a modern website quickly.");
    const items = a.items.map((i) =>
      i.field === "deadline" ? { ...i, status: "confirmed" as const, statement: "Live by 20 Jan", edited: true, note: "" } : i,
    );
    expect(briefMarkdown(a, items, [])).toContain("- **Deadline:** Live by 20 Jan (confirmed by you)");
  });
});

describe("readiness", () => {
  it("counts the must-know checklist points the client settled", () => {
    const r = readiness(analyze(GOLDEN[1].text).items); // the Hinglish café request
    expect(r.total).toBe(11);
    expect(r.clear).toBe(3); // project, pages, content
    expect(r.fields.find((f) => f.field === "budget")?.status).toBe("unclear");
    expect(r.fields.find((f) => f.field === "hosting")?.status).toBe("missing");
    expect(r.fields.some((f) => f.field === "integrations")).toBe(false); // optional, so not a must-know
  });
});
