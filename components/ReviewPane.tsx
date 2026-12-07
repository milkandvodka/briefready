"use client";
import { useState } from "react";
import { FIELD_KEYS, FIELDS, type FieldKey, type Item, type Status } from "@/lib/engine";
import { Num } from "./Landing";

const GROUPS: { status: Status; title: string; hint: string; bar: string; text: string }[] = [
  { status: "confirmed", title: "Confirmed", hint: "The client said it clearly. The quote is their exact words.", bar: "border-ok", text: "text-ok" },
  { status: "unclear", title: "Unclear", hint: "Mentioned, but too vague to build or price.", bar: "border-[#d9a400]", text: "text-un" },
  { status: "missing", title: "Missing", hint: "Decisions every website needs that the message never covers.", bar: "border-miss", text: "text-miss" },
];

type Props = {
  items: Item[];
  rejected: { statement: string; quote: string }[];
  selected: string | null;
  onSelect: (id: string) => void;
  onPatch: (id: string, patch: Partial<Item>) => void;
  onDelete: (id: string) => void;
  onAdd: (field: FieldKey, statement: string) => void;
};

export function ReviewPane({ items, rejected, selected, onSelect, onPatch, onDelete, onAdd }: Props) {
  const [field, setField] = useState<FieldKey>("features");
  const [draft, setDraft] = useState("");
  return (
    <section aria-labelledby="rev-h" className="flex flex-col gap-5">
      <h2 id="rev-h" className="flex items-center gap-2 text-sm font-semibold">
        <Num n={2} />
        What BriefReady found
      </h2>
      {GROUPS.map((g) => {
        const list = items.filter((i) => i.status === g.status);
        return (
          <div key={g.status}>
            <h3 className={`text-lg font-semibold ${g.text}`}>
              {g.title} <span className="font-normal text-ink-soft">({list.length})</span>
            </h3>
            <p className="mb-2 text-sm text-ink-soft">{g.hint}</p>
            {list.length === 0 && <p className="text-sm italic text-ink-soft">Nothing here.</p>}
            <ul className="flex flex-col gap-2">
              {list.map((it) => (
                <ItemRow key={it.id} it={it} bar={g.bar} active={it.id === selected} onSelect={onSelect} onPatch={onPatch} onDelete={onDelete} />
              ))}
            </ul>
          </div>
        );
      })}

      <form
        className="flex flex-wrap items-end gap-2 border-t border-rule pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          onAdd(field, draft.trim());
          setDraft("");
        }}
      >
        <label className="flex flex-col text-xs text-ink-soft">
          Add a point
          <select value={field} onChange={(e) => setField(e.target.value as FieldKey)} className="mt-1 rounded-md border border-rule bg-sheet px-2 py-1.5 text-sm text-ink">
            {FIELD_KEYS.map((k) => (
              <option key={k} value={k}>
                {FIELDS[k].label}
              </option>
            ))}
          </select>
        </label>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. Client confirmed 5 pages on a call"
          aria-label="New point"
          className="min-w-0 flex-1 rounded-md border border-rule bg-sheet px-2 py-1.5 text-sm"
        />
        <button className="rounded-md border border-pen px-3 py-1.5 text-sm font-medium text-pen hover:bg-pen hover:text-white">Add</button>
      </form>

      {rejected.length > 0 && (
        <details className="text-sm text-ink-soft">
          <summary className="cursor-pointer">
            {rejected.length} AI suggestion{rejected.length > 1 ? "s" : ""} removed: the quoted words aren&apos;t in the message
          </summary>
          <ul className="mt-2 list-disc pl-5">
            {rejected.map((r, i) => (
              <li key={i}>
                {r.statement} <span className="font-serif italic">(“{r.quote}”)</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ItemRow({ it, bar, active, onSelect, onPatch, onDelete }: { it: Item; bar: string; active: boolean } & Pick<Props, "onSelect" | "onPatch" | "onDelete">) {
  return (
    <li
      id={`item-${it.id}`}
      onClick={() => onSelect(it.id)}
      className={`rounded-r-lg border-l-4 ${bar} bg-sheet py-2 pl-3 pr-2 shadow-[0_1px_2px_rgb(28_37_65/0.08)] ${active ? "ring-2 ring-pen" : ""}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-ink-soft">{FIELDS[it.field].label}</span>
        {it.origin === "reply" && <span className="rounded-full bg-paper px-2 text-xs text-pen">from reply</span>}
        {it.edited && <span className="rounded-full bg-paper px-2 text-xs text-ink-soft">edited by you</span>}
        <select
          aria-label={`Status of ${FIELDS[it.field].label} point`}
          value={it.status}
          onChange={(e) => onPatch(it.id, { status: e.target.value as Status })}
          className="ml-auto min-h-6 rounded border border-rule bg-sheet px-1 py-0.5 text-xs"
        >
          <option value="confirmed">Confirmed</option>
          <option value="unclear">Unclear</option>
          <option value="missing">Missing</option>
        </select>
        <button
          type="button"
          aria-label={`Delete ${FIELDS[it.field].label} point`}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(it.id);
          }}
          className="min-h-6 min-w-6 rounded px-1.5 text-ink-soft hover:bg-miss-bg hover:text-miss"
        >
          ×
        </button>
      </div>
      <textarea
        rows={1}
        value={it.statement}
        onChange={(e) => onPatch(it.id, { statement: e.target.value })}
        // Typing the client's answer into a Missing point settles it; it moves to Confirmed once you leave the box, not mid-typing.
        onBlur={() => it.status === "missing" && it.statement.trim() && onPatch(it.id, { status: "confirmed", reason: "Added by you." })}
        placeholder={it.status === "missing" ? "Type the answer once the client tells you" : "Describe the point"}
        aria-label={`${FIELDS[it.field].label} point text`}
        className="mt-1 w-full resize-none rounded border border-transparent bg-transparent px-1 py-0.5 text-[0.95rem] field-sizing-content hover:border-rule focus:border-pen"
      />
      {it.quote && it.quote.toLowerCase() !== it.statement.trim().toLowerCase() && (
        <p className="px-1 font-serif text-sm italic text-ink-soft">“{it.quote}”</p>
      )}
      <p className="px-1 text-xs text-ink-soft">{it.status === "missing" ? "Not mentioned in the message." : it.reason}</p>
      {it.note !== undefined && it.status === "confirmed" && (
        <input
          value={it.note ?? ""}
          onChange={(e) => onPatch(it.id, { note: e.target.value })}
          placeholder="How was this confirmed? e.g. on a call, 5 Dec"
          aria-label="How this was confirmed"
          className="mt-1 w-full rounded border border-rule bg-paper px-2 py-1 text-xs"
        />
      )}
    </li>
  );
}
