import type { Item } from "./engine";

export type Run = { start: number; end: number; ids: string[]; status: "confirmed" | "unclear" | null };

// Splits the shown text into runs at every quote edge, so overlapping quotes can be highlighted and clicked.
export function segments(text: string, items: Item[], origin: "request" | "reply" = "request"): Run[] {
  const spans = items.filter((i) => i.status !== "missing" && (i.origin ?? "request") === origin && i.start != null && i.end! > i.start);
  const cuts = [...new Set([0, text.length, ...spans.flatMap((s) => [s.start!, s.end!])])].sort((a, b) => a - b);
  const runs: Run[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const [start, end] = [cuts[k], cuts[k + 1]];
    const cover = spans.filter((s) => s.start! <= start && s.end! >= end);
    runs.push({ start, end, ids: cover.map((c) => c.id), status: cover.some((c) => c.status === "unclear") ? "unclear" : cover.length ? "confirmed" : null });
  }
  return runs;
}
