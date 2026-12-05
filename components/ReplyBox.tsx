"use client";
import { FIELDS, MAX_CHARS } from "@/lib/engine";
import type { FieldChange } from "@/lib/reply";

const WORD = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" } as const;

type Props = { text: string; onText: (t: string) => void; busy: boolean; changes: FieldChange[] | null; onApply: (text: string) => void; onBack: () => void };

export function ReplyBox({ text, onText, busy, changes, onApply, onBack }: Props) {
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-rule pt-4">
      <h3 className="font-semibold">Client replied?</h3>
      <p className="text-sm text-ink-soft">Paste their answer. Points it settles move to Confirmed, quoted from the reply, and the brief updates.</p>
      <textarea
        value={text}
        onChange={(e) => onText(e.target.value)}
        rows={4}
        aria-label="Client's reply"
        placeholder="e.g. Budget is ₹30,000. 5 pages: Home, About, Services, Gallery, Contact. Live by 20 January."
        className="w-full rounded-[3px] border border-rule bg-sheet px-3 py-2 font-serif text-sm leading-relaxed"
      />
      <button
        type="button"
        disabled={busy || !text.trim()}
        onClick={() => onApply(text)}
        className="self-start rounded-md bg-pen px-4 py-1.5 text-sm font-semibold text-white hover:bg-pen-dark disabled:opacity-50"
      >
        {busy ? "Updating…" : "Update brief"}
      </button>
      <span className={`text-xs ${text.length > MAX_CHARS ? "text-miss" : "text-ink-soft"}`}>
        {text.length} / {MAX_CHARS}
      </span>
      {changes && (
        <div className="mt-2 rounded-[3px] border border-rule bg-sheet px-4 py-3 text-sm">
          <h4 className="mb-1 font-semibold">What changed since the first review</h4>
          {changes.length === 0 ? (
            <p className="text-ink-soft">The reply didn&apos;t settle any open point.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {changes.map((c) => (
                <li key={c.field}>
                  <span className="font-medium">{FIELDS[c.field].label}:</span> {c.from === c.to ? "changed" : `${WORD[c.from]} → ${WORD[c.to]}`}
                  {c.quote && <span className="font-serif italic text-ink-soft"> (“{c.quote}”)</span>}
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={onBack} className="mt-2 text-pen underline">
            Undo the reply and go back to the first review
          </button>
        </div>
      )}
    </div>
  );
}
