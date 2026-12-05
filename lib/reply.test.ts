import { describe, expect, it } from "vitest";
import { analyze, fieldStatus } from "./engine";
import { applyReply } from "./reply";

const base = analyze("Build a modern website quickly.");
const reply = analyze("Budget is ₹30,000. We need 5 pages: Home, About, Services, Gallery, Contact. Live by 20 January.");

describe("applyReply (client-reply loop)", () => {
  it("fills To-be-confirmed fields from the reply", () => {
    const { analysis } = applyReply(base, reply);
    expect(["budget", "pages", "deadline"].map((f) => fieldStatus(analysis.items, f as never))).toEqual(["confirmed", "confirmed", "confirmed"]);
  });

  it("reports only the fields that changed", () => {
    const { changes } = applyReply(base, reply);
    expect(changes.map((c) => `${c.field}:${c.from}->${c.to}`).sort()).toEqual([
      "budget:missing->confirmed",
      "deadline:unclear->confirmed",
      "pages:missing->confirmed",
    ]);
  });

  it("keeps quotes pointing into the reply text, across two replies", () => {
    const first = applyReply(base, reply).analysis;
    const second = applyReply(first, analyze("Hosting: we already own sharma.in domain.")).analysis;
    const fromReply = second.items.filter((i) => i.origin === "reply");
    expect(fromReply.length).toBeGreaterThan(3);
    for (const i of fromReply) expect(second.replyText!.slice(i.start, i.end)).toBe(i.quote);
    expect(fieldStatus(second.items, "hosting")).toBe("confirmed");
  });

  it("leaves fields the reply doesn't mention unchanged", () => {
    const { analysis } = applyReply(base, reply);
    expect(fieldStatus(analysis.items, "design")).toBe("unclear");
    expect(fieldStatus(analysis.items, "deliverable")).toBe("confirmed");
    expect(fieldStatus(analysis.items, "hosting")).toBe("missing");
  });

  it("keeps confirmed points from the request when the reply touches the same field", () => {
    const cafe = analyze("Hi bhai, mere café ke liye website chahiye. Simple sa design ho, menu page, online order aur Insta link.");
    const { analysis } = applyReply(cafe, analyze("Customers will order on WhatsApp, no online payment."));
    const quotes = analysis.items.map((i) => i.quote);
    expect(quotes).toContain("Insta link");
    expect(quotes).toContain("menu page");
    expect(quotes).not.toContain("online order"); // the open question the reply settled is gone
    expect(analysis.items.find((i) => i.origin === "reply")?.reason).toBe("Stated in the client's reply.");
  });

  it("gives every item a unique id", () => {
    const { analysis } = applyReply(base, reply);
    expect(new Set(analysis.items.map((i) => i.id)).size).toBe(analysis.items.length);
  });
});
