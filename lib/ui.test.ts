import { describe, expect, it } from "vitest";
import type { Item } from "./engine";
import { segments } from "./highlight";
import { loadSaved, type Saved } from "./storage";

const item = (id: string, status: Item["status"], start: number, end: number, origin?: Item["origin"]): Item =>
  ({ id, field: "pages", statement: "", status, start, end, reason: "", source: "rules", origin });

describe("segments (click-to-trace highlighting)", () => {
  it("splits overlapping spans into runs and lets Unclear win", () => {
    const text = "x".repeat(20);
    expect(segments(text, [item("a", "confirmed", 0, 10), item("b", "unclear", 5, 15)])).toEqual([
      { start: 0, end: 5, ids: ["a"], status: "confirmed" },
      { start: 5, end: 10, ids: ["a", "b"], status: "unclear" },
      { start: 10, end: 15, ids: ["b"], status: "unclear" },
      { start: 15, end: 20, ids: [], status: null },
    ]);
  });

  it("only highlights items quoted from the text being shown", () => {
    const text = "x".repeat(10);
    expect(segments(text, [item("r", "confirmed", 0, 4, "reply")])).toEqual([{ start: 0, end: 10, ids: [], status: null }]);
    expect(segments(text, [item("r", "confirmed", 0, 4, "reply")], "reply")[0]).toEqual({ start: 0, end: 4, ids: ["r"], status: "confirmed" });
  });
});

describe("loadSaved", () => {
  it("starts clean on missing, corrupt or old-version drafts", () => {
    expect(loadSaved(null)).toBeNull();
    expect(loadSaved("not json")).toBeNull();
    expect(loadSaved(JSON.stringify({ v: 0, input: "x" }))).toBeNull();
  });

  it("restores a valid draft", () => {
    const s: Saved = { v: 1, input: "hi", useAi: true, analysis: null, base: null, reply: "", qEdits: {}, qHidden: [], qExtra: [], briefOverride: null };
    expect(loadSaved(JSON.stringify(s))).toEqual(s);
  });
});
