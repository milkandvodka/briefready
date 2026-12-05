// Regression tests for the final code review findings (each failed before its fix).
import { describe, expect, it } from "vitest";
import { analyze, fieldStatus, locateQuote, maskContacts, type AiPoint } from "./engine";
import { applyReply } from "./reply";
import { handleAnalyze } from "./server";
import { loadSaved } from "./storage";

const C = "confirmed";
const U = "unclear";
const ai = (p: Partial<AiPoint>): AiPoint => ({ field: "deliverable", statement: "", quote: "", status: "confirmed", reason: "", question: "", ...p });

describe("review #1: a thank-you opening is not a signature", () => {
  it("keeps the request after a 'Thanks for…' first line", () => {
    const a = analyze("Thanks for getting back to me.\nWe need a website with 5 pages. Budget ₹20,000. Live by 10 January.", null);
    expect(fieldStatus(a.items, "deliverable")).toBe(C);
    expect(fieldStatus(a.items, "budget")).toBe(C);
    expect(fieldStatus(a.items, "deadline")).toBe(C);
  });
  it("keeps lines that merely start with 'Best'", () => {
    const a = analyze("We need a website for our cafe.\nBest if it's live by 10 Jan.\nBudget ₹20,000.", null);
    expect(fieldStatus(a.items, "deadline")).toBe(C);
    expect(fieldStatus(a.items, "budget")).toBe(C);
  });
});

describe("review #2: signatures and earlier mail are not requirements", () => {
  it("cuts a 'Kind regards' signature", () => {
    const t = "We need a website for our clinic. Budget ₹30,000.\n\nKind regards,\nAmit Shah\nDirector | Website: www.shahclinic.com\nCustomer support: support@shahclinic.com";
    const a = analyze(t, null);
    expect(a.items.filter((i) => i.start !== undefined && i.start >= t.indexOf("Kind regards"))).toEqual([]);
  });
  it("cuts an 'On … wrote:' thread without > markers", () => {
    const t = "Sounds good, go ahead with the website.\n\nOn Mon, 2 Dec 2026 at 10:00, Rohan wrote:\nI can build 5 pages for ₹20,000 and deliver by 15 January. Hosting included.";
    const a = analyze(t, null);
    expect(fieldStatus(a.items, "budget")).toBe("missing");
    expect(fieldStatus(a.items, "hosting")).toBe("missing");
  });
  it("rejects AI quotes taken from quoted mail", () => {
    const t = "Please go ahead with the website.\n> Budget is ₹20,000 for 5 pages.";
    const a = analyze(t, [ai({ field: "budget", statement: "Budget ₹20,000", quote: "Budget is ₹20,000 for 5 pages" })]);
    expect(a.rejected).toHaveLength(1);
  });
});

describe("review #3: an AI point can't hide a vague word the rules found", () => {
  it("keeps design Unclear when the AI quotes around 'modern'", () => {
    const a = analyze("Modern look with our brand colours.", [ai({ field: "design", statement: "Use brand colours", quote: "our brand colours" })]);
    expect(fieldStatus(a.items, "design")).toBe(U);
  });
});

describe("review #4: the AI can't flip meaning or attach a quote to the wrong field", () => {
  it("rejects a fuzzy quote that drops 'not'", () => {
    expect(locateQuote("We do not need online payment on the website at all", "We do need online payment on the website at all")).toBeNull();
  });
  it("downgrades a Confirmed AI point whose quote doesn't mention its field", () => {
    const a = analyze("Need a website", [ai({ field: "hosting", statement: "Client has domain and hosting", quote: "Need a website" })]);
    expect(a.items.find((i) => i.source === "ai")?.status).toBe(U);
  });
});

describe("review #5: Devanagari quotes keep their vowel signs", () => {
  it("returns the full last word", () => {
    const t = "मुझे अपनी दुकान के लिए वेबसाइट चाहिए है";
    const s = locateQuote(t, "दुकान के लिए वेबसाइट चाहिए है")!;
    expect(t.slice(s.start, s.end)).toBe("दुकान के लिए वेबसाइट चाहिए है");
  });
});

describe("review #6: 'no idea' is not a decision", () => {
  it("keeps undecided features Unclear", () => {
    expect(fieldStatus(analyze("No idea about payments yet.", null).items, "features")).toBe(U);
    expect(fieldStatus(analyze("Not decided on login yet.", null).items, "features")).toBe(U);
  });
});

describe("review #7: a decision is settled only by a matching option", () => {
  it("a WhatsApp button for queries doesn't settle online ordering", () => {
    expect(fieldStatus(analyze("Customers should be able to order online. Also add a WhatsApp button for queries.", null).items, "features")).toBe(U);
  });
});

describe("review #8: masking keeps budgets and dates", () => {
  it("leaves number ranges and ISO dates alone", () => {
    expect(maskContacts("Budget 15000-20000. Deadline 2026-12-20.")).toBe("Budget 15000-20000. Deadline 2026-12-20.");
    expect(maskContacts("call 9876543210")).toBe("call ##########");
  });
});

describe("review #9: corrupt drafts start clean", () => {
  it("rejects drafts with missing or wrong-shaped fields", () => {
    expect(loadSaved('{"v":1,"input":"x"}')).toBeNull();
    expect(loadSaved('{"v":1,"input":"x","useAi":true,"analysis":{},"base":null,"reply":"","qEdits":{},"qHidden":[],"qExtra":[],"briefOverride":null}')).toBeNull();
  });
});

describe("review #10: a reply that changes a confirmed value", () => {
  it("replaces budget and deadline and reports the change", () => {
    const base = analyze("Budget ₹20,000. Deadline 30 Nov.", null);
    const { analysis, changes } = applyReply(base, analyze("Actually budget is ₹35,000 and deadline 15 Dec.", null));
    expect(analysis.items.filter((i) => i.field === "budget" && i.status !== "missing").map((i) => i.quote)).toEqual(["Actually budget is ₹35,000"]);
    expect(changes.map((c) => c.field).sort()).toEqual(["budget", "deadline"]);
  });
});

describe("review #11: non-website requests get the notice", () => {
  it("warns on a logo request that mentions a store", () => {
    expect(analyze("Need a logo for my clothing store", null).notice).toContain("websites and web apps");
  });
});

describe("review #12 (re-graded): very long AI quotes are rejected cheaply", () => {
  it("rejects a 600-word quote without fuzzy matching", () => {
    const words = Array.from({ length: 1200 }, (_, i) => `w${i}`).join(" ");
    const quote = Array.from({ length: 600 }, (_, i) => `w${i * 2}`).join(" ");
    const t0 = performance.now();
    expect(locateQuote(words, quote)).toBeNull();
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe("review #18 (re-graded): the API only accepts JSON posts", () => {
  it("rejects a non-JSON content type with 415", async () => {
    const r = await handleAnalyze({ text: "website" }, "10.9.9.9", async () => [], Date.now(), "text/plain");
    expect(r.status).toBe(415);
  });
});

describe("polish: deferred minors", () => {
  it("#19 reads Devanagari digits as an amount", () => {
    expect(fieldStatus(analyze("वेबसाइट चाहिए, बजट ₹२०,००० है", null).items, "budget")).toBe(C);
  });
  it("#13 drops the not-a-website notice once a reply names the website", () => {
    const base = analyze("Need it soon, budget 20k", null);
    expect(base.notice).toContain("websites and web apps");
    const { analysis } = applyReply(base, analyze("It's a website for our gym.", null));
    expect(analysis.notice ?? "").not.toContain("websites and web apps");
  });
  it("#21 exports ticked deliverables as done", async () => {
    const { briefMarkdown } = await import("./engine");
    const a = analyze("Need a website with a menu page.", null);
    const items = a.items.map((i) => (i.field === "pages" ? { ...i, done: true } : i));
    expect(briefMarkdown(a, items, [])).toMatch(/- \[x\] .*menu page/i);
  });
});

describe("judge audit", () => {
  const T = "I want a website for my startup. Make it look like Stripe. We need it before our investor demo on 12 January. Budget is flexible.";
  it("'Budget is flexible' is about budget, not the deadline", () => {
    const a = analyze(T, null);
    expect(fieldStatus(a.items, "deadline")).toBe(C);
    expect(fieldStatus(a.items, "budget")).toBe(U);
  });
  it("'look like Stripe' is a design reference, not an integration", () => {
    expect(fieldStatus(analyze(T, null).items, "integrations")).toBe("missing");
    expect(fieldStatus(analyze("Payments via Stripe.", null).items, "integrations")).toBe(C);
  });
  it("questions quote the vague words, not a whole long sentence", async () => {
    const { buildQuestions } = await import("./engine");
    const qs = buildQuestions(analyze("Need a simple landing page for a webinar on 18 Dec with a registration form and a countdown timer.", null).items);
    expect(qs.find((q) => q.key === "design")?.text).toMatch(/^You mentioned “simple”\./);
  });
});
