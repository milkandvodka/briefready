"use client";
import { useState, type ReactNode } from "react";
import { briefRows, checklist, clientMessage, toPlainText, type Item } from "@/lib/engine";
import { copyText } from "@/lib/clipboard";
import { Num } from "./Landing";

export type Q = { key: string; text: string };
export type Tab = "brief" | "questions";

type Props = {
  tab: Tab;
  onTab: (tab: Tab) => void;
  items: Item[];
  markdown: string;
  overridden: boolean;
  onOverride: (md: string | null) => void;
  questions: Q[];
  onEditQuestion: (key: string, text: string) => void;
  onRemoveQuestion: (key: string) => void;
  onAddQuestion: (text: string) => void;
  onToggleDone: (id: string) => void;
  replySlot?: ReactNode;
};

export function BriefPane(p: Props) {
  const { tab, onTab: setTab } = p;
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState("");
  const [fallback, setFallback] = useState<string | null>(null);
  const [newQ, setNewQ] = useState("");

  async function copy(text: string, what: string) {
    const ok = await copyText(text);
    setFallback(ok ? null : text);
    setStatus(ok ? `Copied ${what}.` : "Your browser blocked copying. Select the text below and press Ctrl+C.");
  }
  function download() {
    const url = URL.createObjectURL(new Blob([p.markdown], { type: "text/markdown" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "brief.md" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // revoking at once can cancel the download in some browsers
    setStatus("Downloaded brief.md.");
  }
  const message = clientMessage(p.questions.map((q) => q.text));
  const tabBtn = (id: Tab, label: string) => (
    <button
      role="tab"
      id={`tab-${id}`}
      aria-selected={tab === id}
      aria-controls="brief-panel"
      tabIndex={tab === id ? 0 : -1}
      onClick={() => setTab(id)}
      className={`border-b-2 px-1 pb-1 text-sm font-semibold ${tab === id ? "border-pen text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
    >
      {label}
    </button>
  );

  return (
    <section id="brief" aria-labelledby="brief-h" className="flex scroll-mt-4 flex-col gap-3">
      <h2 id="brief-h" className="flex items-center gap-2 text-sm font-semibold">
        <Num n={3} />
        Your brief, and what to ask
      </h2>
      <div
        role="tablist"
        className="flex gap-5"
        onKeyDown={(e) => {
          // ARIA tabs: arrow keys (and Home/End) move between the two tabs.
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const next: Tab = e.key === "Home" ? "brief" : e.key === "End" ? "questions" : tab === "brief" ? "questions" : "brief";
          setTab(next);
          document.getElementById(`tab-${next}`)?.focus();
        }}
      >
        {tabBtn("brief", "Brief")}
        {tabBtn("questions", `Questions to send (${p.questions.length})`)}
      </div>

      <div role="tabpanel" id="brief-panel" aria-labelledby={`tab-${tab}`}>
      {tab === "brief" ? (
        <div className="flex flex-col gap-3">
          {editing || p.overridden ? (
            <>
              <textarea
                value={p.markdown}
                onChange={(e) => p.onOverride(e.target.value)}
                aria-label="Brief as Markdown"
                className="h-[28rem] w-full rounded-[3px] border border-rule bg-sheet p-3 font-mono text-xs leading-relaxed"
              />
              <div className="flex gap-3 text-sm">
                <button onClick={() => setEditing(false)} className="text-pen underline">Show formatted</button>
                {p.overridden && (
                  <button
                    onClick={() => {
                      p.onOverride(null);
                      setEditing(false);
                    }}
                    className="text-miss underline"
                  >
                    Discard text edits and rebuild from the review
                  </button>
                )}
              </div>
            </>
          ) : (
            <BriefPreview items={p.items} onToggleDone={p.onToggleDone} />
          )}
          <div className="flex flex-wrap gap-2">
            <Btn primary onClick={() => copy(p.markdown, "the brief as Markdown")}>Copy brief</Btn>
            <Btn onClick={() => copy(toPlainText(p.markdown), "the brief as plain text")}>Copy as plain text</Btn>
            <Btn onClick={download}>Download .md</Btn>
            {!editing && !p.overridden && <Btn onClick={() => setEditing(true)}>Edit as text</Btn>}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-soft">Ranked by how much each answer changes the scope. Edit them freely.</p>
          <ol className="flex flex-col gap-2">
            {p.questions.map((q, i) => (
              <li key={q.key} className="flex items-start gap-2">
                <span className="pt-1.5 text-sm font-semibold text-ink-soft">{i + 1}.</span>
                <textarea
                  value={q.text}
                  rows={2}
                  onChange={(e) => p.onEditQuestion(q.key, e.target.value)}
                  aria-label={`Question ${i + 1}`}
                  className="min-w-0 flex-1 resize-y rounded border border-rule bg-sheet px-2 py-1 text-sm [field-sizing:content]"
                />
                <button aria-label={`Remove question ${i + 1}`} onClick={() => p.onRemoveQuestion(q.key)} className="rounded px-1.5 pt-1 text-ink-soft hover:text-miss">
                  ×
                </button>
              </li>
            ))}
          </ol>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newQ.trim()) p.onAddQuestion(newQ.trim());
              setNewQ("");
            }}
          >
            <input value={newQ} onChange={(e) => setNewQ(e.target.value)} placeholder="Add your own question" aria-label="New question" className="min-w-0 flex-1 rounded border border-rule bg-sheet px-2 py-1 text-sm" />
            <Btn>Add</Btn>
          </form>
          <Btn primary onClick={() => copy(message, "the message for the client")}>Copy as a message to the client</Btn>
          {p.replySlot}
        </div>
      )}
      </div>

      <p aria-live="polite" className={`min-h-5 text-sm ${fallback ? "text-miss" : "text-ok"}`}>
        {status}
      </p>
      {fallback && <textarea readOnly value={fallback} aria-label="Text to copy" className="h-40 w-full rounded border border-rule p-2 text-xs" onFocus={(e) => e.target.select()} />}
    </section>
  );
}

function BriefPreview({ items, onToggleDone }: { items: Item[]; onToggleDone: (id: string) => void }) {
  const rows = briefRows(items);
  const list = checklist(items);
  return (
    <article className="rounded-xl bg-sheet px-5 py-4 text-sm shadow-[0_1px_2px_rgb(28_37_65/0.12)]">
      <p className="mb-3 text-xs text-ink-soft">Draft, check before sending. Only what the client stated is listed as agreed.</p>
      <dl className="grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-2">
        {rows.map((r) => (
          <div key={r.field} className="contents">
            <dt className="font-semibold">{r.label}</dt>
            <dd>
              {r.confirmed.map((i) => (
                <span key={i.id} className="block">{i.statement}</span>
              ))}
              {(r.unclear.length > 0 || r.confirmed.length === 0) && (
                <span className="block text-miss">
                  To be confirmed
                  {r.unclear.length > 0 && (
                    <span className="text-ink-soft">
                      {" "}(client said <span className="font-serif italic">{r.unclear.map((i) => `“${i.quote ?? i.statement}”`).join(", ")}</span>)
                    </span>
                  )}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {list.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 font-semibold">Deliverables checklist</h3>
          <ul className="flex flex-col gap-1">
            {list.map((i) => (
              <li key={i.id}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" checked={!!i.done} onChange={() => onToggleDone(i.id)} className="mt-1 accent-pen" />
                  <span>
                    {i.statement}
                    {i.status === "unclear" && <span className="text-miss"> (to be confirmed)</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}

function Btn({ primary, children, onClick }: { primary?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button
      type={onClick ? "button" : "submit"}
      onClick={onClick}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${primary ? "bg-pen text-white hover:bg-pen-dark" : "border border-pen text-pen hover:bg-pen hover:text-white"}`}
    >
      {children}
    </button>
  );
}
