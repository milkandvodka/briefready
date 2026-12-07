import { readiness, type Item, type Status } from "@/lib/engine";

export const MARK: Record<Status, { sign: string; word: string; chip: string; bar: string }> = {
  confirmed: { sign: "✓", word: "clear", chip: "bg-ok-hl text-ok", bar: "bg-[#1f9d55]" },
  unclear: { sign: "?", word: "vague", chip: "bg-un-hl text-un", bar: "bg-[#e0a800]" },
  missing: { sign: "✕", word: "never mentioned", chip: "bg-miss-bg text-miss", bar: "bg-miss" },
};

// "Is this ready to quote?" in one line, one bar segment per must-know checklist point, and optionally a chip per point.
export function Readiness({ items, chips }: { items: Item[]; chips?: boolean }) {
  const r = readiness(items);
  const ready = r.clear === r.total;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="leading-snug">
        <b className={ready ? "text-ok" : "text-ink"}>{ready ? "Ready to quote." : "Not ready to quote yet."}</b>{" "}
        <span className="text-ink-soft">
          {r.clear} of {r.total} must-know points are clear.
        </span>
      </p>
      <div aria-hidden className="flex gap-1">
        {r.fields.map((f) => (
          <span key={f.field} title={`${f.label}: ${MARK[f.status].word}`} className={`h-2 flex-1 rounded-full ${MARK[f.status].bar}`} />
        ))}
      </div>
      {chips && (
        <ul aria-label="Must-know points" className="flex flex-wrap gap-1.5 text-xs">
          {r.fields.map((f) => (
            <li key={f.field} className={`rounded-full px-2 py-0.5 font-medium ${MARK[f.status].chip}`}>
              <span aria-hidden>{MARK[f.status].sign} </span>
              {f.label}
              <span className="sr-only">: {MARK[f.status].word}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
