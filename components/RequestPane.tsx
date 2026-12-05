"use client";
import { FIELDS, type Item } from "@/lib/engine";
import { segments } from "@/lib/highlight";

const STATUS_TEXT = { confirmed: "Confirmed", unclear: "Unclear" } as const;

type Props = {
  text: string;
  items: Item[];
  origin?: "request" | "reply";
  selected: string | null;
  onSelect: (id: string) => void;
  drawKey: string;
};

export function MarkedText({ text, items, origin = "request", selected, onSelect, drawKey }: Props) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const runs = segments(text, items, origin);
  const pick = (ids: string[]) => {
    const at = selected ? ids.indexOf(selected) : -1;
    onSelect(ids[(at + 1) % ids.length]); // clicking again cycles through overlapping points
  };
  let n = 0;
  return (
    <div key={drawKey} className="draw whitespace-pre-wrap break-words font-serif text-[1.02rem] leading-[1.85]">
      {runs.map((r) =>
        r.status ? (
          <mark
            key={r.start}
            role="button"
            tabIndex={0}
            style={{ animationDelay: `${n++ * 45}ms` }}
            className={`hl hl-${r.status} text-ink ${selected && r.ids.includes(selected) ? "hl-selected" : ""}`}
            title={`${STATUS_TEXT[r.status]}: ${[...new Set(r.ids.map((id) => FIELDS[byId.get(id)!.field].label))].join(", ")}`}
            aria-label={`${text.slice(r.start, r.end)}: ${STATUS_TEXT[r.status]}`}
            onClick={() => pick(r.ids)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                pick(r.ids);
              }
            }}
          >
            {text.slice(r.start, r.end)}
          </mark>
        ) : (
          <span key={r.start}>{text.slice(r.start, r.end)}</span>
        ),
      )}
    </div>
  );
}

export function RequestPane(props: Omit<Props, "origin"> & { reply?: { text: string } }) {
  const missing = props.items.filter((i) => i.status === "missing");
  return (
    <section aria-labelledby="req-h" className="flex flex-col gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
      <h2 id="req-h" className="text-sm font-semibold text-ink-soft">
        Client&apos;s message
      </h2>
      <div className="rounded-[3px] border border-rule bg-sheet px-6 py-5 shadow-[0_1px_0_var(--color-rule)]">
        <MarkedText {...props} origin="request" />
        {missing.length > 0 && (
          <p className="mt-5 border-t border-dashed border-miss/40 pt-3 text-sm text-miss">
            <span aria-hidden className="mr-1 font-serif text-base">‸</span>
            Never mentioned: {missing.map((m) => FIELDS[m.field].label.toLowerCase()).join(", ")}.
          </p>
        )}
      </div>
      {props.reply && (
        <>
          <h3 className="mt-2 text-sm font-semibold text-ink-soft">Client&apos;s reply</h3>
          <div className="rounded-[3px] border border-rule bg-sheet px-6 py-5">
            <MarkedText {...props} text={props.reply.text} origin="reply" drawKey={props.drawKey + "r"} />
          </div>
        </>
      )}
      <p className="text-xs text-ink-soft">
        <span className="hl hl-confirmed">Green</span> is confirmed in the client&apos;s own words,{" "}
        <span className="hl hl-unclear">yellow</span> is said but vague. Click a highlight to find its point.
      </p>
    </section>
  );
}
