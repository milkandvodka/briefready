// Client-reply loop: merge the client's answers into the brief and show what changed (v1 → v2).
import { FIELD_KEYS, fieldStatus, missingItems, type Analysis, type FieldKey, type Item, type Status } from "./engine";

const REPLY_FALLBACK = "The client's reply was reviewed by the rules only, because the AI service was unavailable.";

export type FieldChange = { field: FieldKey; from: Status; to: Status; quote?: string };

export function diffFields(before: Item[], after: Item[]): FieldChange[] {
  return FIELD_KEYS.map((field) => ({
    field,
    from: fieldStatus(before, field),
    to: fieldStatus(after, field),
    quote: after.find((i) => i.field === field && i.origin === "reply" && i.status !== "missing")?.quote,
  })).filter((c) => c.from !== c.to);
}

// `reply` is the reply analysed on its own (same pipeline as a request). For every field the reply
// talks about, its points replace the open (unclear/missing) ones; facts the client already confirmed stay.
export function applyReply(current: Analysis, reply: Analysis): { analysis: Analysis; changes: FieldChange[] } {
  const shift = current.replyText ? current.replyText.length + 2 : 0; // replies are joined with a blank line
  const stamp = Date.now().toString(36);
  const fromReply: Item[] = reply.items
    .filter((i) => i.status !== "missing")
    .map((i, n) => ({
      ...i,
      id: `r${stamp}-${n}`,
      origin: "reply",
      start: i.start! + shift,
      end: i.end! + shift,
      reason: i.reason === "Stated in the request." ? "Stated in the client's reply." : i.reason,
    }));
  const addressed = new Set(fromReply.map((i) => i.field));
  const kept = current.items.filter((i) => i.status === "confirmed" || (i.status === "unclear" && !addressed.has(i.field)));
  const items = [...kept, ...fromReply];
  items.push(...missingItems(items));
  const analysis: Analysis = {
    ...current,
    items,
    rejected: [...current.rejected, ...reply.rejected],
    notice: reply.mode === "rules" && current.mode === "ai" ? REPLY_FALLBACK : current.notice,
    replyText: current.replyText ? `${current.replyText}\n\n${reply.text}` : reply.text,
  };
  return { analysis, changes: diffFields(current.items, items) };
}
