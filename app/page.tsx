"use client";
import { useEffect, useMemo, useState } from "react";
import { LiveSteps } from "@/components/AgentSteps";
import { BriefPane, type Tab } from "@/components/BriefPane";
import { ReplyBox } from "@/components/ReplyBox";
import { RequestPane } from "@/components/RequestPane";
import { ReviewPane } from "@/components/ReviewPane";
import { analyze, briefMarkdown, buildQuestions, MAX_CHARS, type Analysis, type FieldKey, type Item } from "@/lib/engine";
import { applyReply, diffFields } from "@/lib/reply";
import type { StepEvent } from "@/lib/agent";
import { loadSaved, store, type Saved } from "@/lib/storage";
import { readEvents } from "@/lib/stream";

const SAMPLES = [
  { label: "“Build a modern website quickly”", text: "Build a modern website quickly." },
  {
    label: "Hinglish café request",
    text: "Hi bhai, mere café ke liye website chahiye. Simple sa design ho, menu page, online order aur Insta link. Logo humare paas hai. Diwali se pehle live karna hai, budget thoda kam hai.",
  },
  {
    label: "Clinic email",
    text: "Hi, we're a small physiotherapy clinic in Pune. We need a website where patients can book appointments online and see our services and prices. We have photos of the clinic but no text yet. Something clean and professional. Budget is around ₹25,000. Ideally live by 15 January. Our receptionist should be able to update the timings herself.",
  },
];

const EMPTY: Omit<Saved, "v" | "input" | "useAi"> = { analysis: null, base: null, reply: "", qEdits: {}, qHidden: [], qExtra: [], briefOverride: null };

export default function Home() {
  const [input, setInput] = useState("");
  const [useAi, setUseAi] = useState(true);
  const [s, setS] = useState(EMPTY);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<StepEvent[]>([]); // the agent's live progress while busy
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [last, setLast] = useState<typeof EMPTY | null>(null); // the review "New request" replaced, for one-click return
  const [tab, setTab] = useState<Tab>("brief");

  useEffect(() => {
    // Restore the draft after hydration: localStorage doesn't exist during the server prerender.
    const saved = loadSaved(store.get());
    if (saved) {
      const { input: i, useAi: u, ...rest } = saved;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from an external store
      setInput(i);
      setUseAi(u);
      setS(rest);
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) store.set(JSON.stringify({ v: 1, input, useAi, ...s } satisfies Saved));
  }, [loaded, input, useAi, s]);
  useEffect(() => {
    document.querySelector(".hl-selected")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (selected) document.getElementById(`item-${selected}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);

  const a = s.analysis;
  const auto = useMemo(() => (a ? buildQuestions(a.items) : []), [a]);
  const questions = [
    ...auto.filter((q) => !s.qHidden.includes(q.key)).map((q) => ({ key: q.key, text: s.qEdits[q.key] ?? q.text })),
    ...s.qExtra.map((text, i) => ({ key: `x${i}`, text })),
  ];
  const markdown = a ? (s.briefOverride ?? briefMarkdown(a, a.items, questions.map((q) => q.text))) : "";

  // Server (AI + rules) when AI is on; the same rules in the browser when it's off or unreachable.
  async function analyseText(text: string, questions?: string[]): Promise<Analysis | null> {
    if (!text.trim()) return setError("Paste the text first."), null;
    if (text.length > MAX_CHARS) return setError(`That's ${text.length} characters. Trim it to ${MAX_CHARS} or fewer.`), null;
    setError("");
    if (!useAi) return analyze(text);
    setSteps([]);
    try {
      const r = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/x-ndjson" },
        body: JSON.stringify({ text, questions }),
      });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const { status, body } = await readEvents(r.body, (e) => setSteps((s) => [...s, e]));
      const b = body as Analysis & { error?: string };
      if (status === 400 || status === 413) return setError(b.error ?? "Check the text and try again."), null;
      if (status === 429) return analyze(text, { notice: `${b.error ?? "Too many requests."} Meanwhile, this review was done by the rules in your browser.` });
      if (status !== 200) throw new Error(b.error);
      return b;
    } catch {
      return analyze(text, { notice: "Couldn't reach the AI service, so this review was done by the rules in your browser." });
    }
  }

  async function review(text: string) {
    setBusy(true);
    const result = await analyseText(text);
    if (result) {
      setS({ ...EMPTY, analysis: result });
      setSelected(null);
      setTab("brief");
      // The form (and the focused button) is replaced by the result: move focus there so keyboard and screen-reader users land on it.
      requestAnimationFrame(() => document.getElementById("result-h")?.focus());
    }
    setBusy(false);
  }

  // The reply text stays in the box (and in the saved draft) until it has been applied.
  async function reply(text: string) {
    setBusy(true);
    const r = await analyseText(text, questions.map((q) => q.text));
    if (r) setS((p) => (p.analysis ? { ...p, base: p.base ?? p.analysis, analysis: applyReply(p.analysis, r).analysis, briefOverride: null, reply: "" } : p));
    setBusy(false);
  }

  function newRequest() {
    if (s.analysis) setLast(s);
    setS(EMPTY);
  }

  const setItems = (fn: (items: Item[]) => Item[]) => setS((p) => (p.analysis ? { ...p, analysis: { ...p.analysis, items: fn(p.analysis.items) } } : p));
  const patch = (id: string, change: Partial<Item>) =>
    setItems((items) =>
      items.map((i) => {
        if (i.id !== id) return i;
        const byHand = change.status === "confirmed" && i.status !== "confirmed";
        return { ...i, ...change, edited: true, ...(byHand && i.note === undefined ? { note: "" } : {}) };
      }),
    );
  // A point you add settles its field, so that field's "Missing" placeholder (and its question) goes.
  const add = (field: FieldKey, statement: string) =>
    setItems((items) => [
      ...items.filter((i) => !(i.field === field && i.status === "missing")),
      { id: `u${Date.now()}`, field, statement, status: "confirmed", reason: "Added by you.", source: "you", edited: true, note: "" },
    ]);

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
          <button onClick={newRequest} className="text-xl font-bold tracking-tight text-ink">
            Brief<span className="text-pen">Ready</span>
          </button>
          <span className="hidden text-sm text-ink-soft sm:inline">Turn a vague client request into a clear brief.</span>
          {a && (
            <div className="ml-auto flex flex-wrap items-center gap-3 text-sm">
              <span className={`rounded-full px-2.5 py-0.5 font-medium ${a.mode === "ai" ? "bg-pen/10 text-pen" : "bg-paper text-ink-soft ring-1 ring-rule"}`}>
                {a.mode === "ai" ? `AI by ${a.engine ?? "AI"}` : "Basic mode (rules)"}
              </span>
              <span className="text-ink-soft">Draft, check before sending</span>
              <button onClick={newRequest} className="rounded-md border border-pen px-3 py-1 font-medium text-pen hover:bg-pen hover:text-white">
                New request
              </button>
            </div>
          )}
        </div>
      </header>

      {a?.notice && (
        <p role="status" className="mx-auto mt-4 w-full max-w-[1400px] px-5 text-sm">
          <span className="block rounded-md bg-un-hl/50 px-3 py-2 text-un">{a.notice}</span>
        </p>
      )}

      {a && error && (
        <p role="alert" className="mx-auto mt-4 w-full max-w-[1400px] px-5 text-sm text-miss">
          {error}
        </p>
      )}

      {!a ? (
        <main className="mx-auto grid w-full max-w-[1100px] gap-8 px-5 py-10 lg:grid-cols-[1.5fr_1fr]">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              review(input);
            }}
          >
            <h1 className="text-3xl font-semibold tracking-tight">Paste the client&apos;s message</h1>
            <p className="text-ink-soft">
              From WhatsApp, email or a marketplace. English, Hinglish or a mix. BriefReady shows what the client actually agreed, what&apos;s vague and what&apos;s missing, then drafts the brief and the questions to send back.
            </p>
            <ol className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-soft">
              <li><b className="text-ink">1.</b> Paste the message</li>
              <li><b className="text-ink">2.</b> Review what&apos;s confirmed, unclear and missing</li>
              <li><b className="text-ink">3.</b> Copy the brief and the questions</li>
            </ol>
            {last?.analysis && (
              <button
                type="button"
                onClick={() => {
                  setS(last);
                  setLast(null);
                }}
                className="self-start text-sm text-pen underline underline-offset-4"
              >
                Back to your last review
              </button>
            )}
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. Need a website for my bakery, something modern, ASAP"
              aria-label="Client's message"
              className="min-h-72 w-full rounded-[3px] border border-rule bg-sheet px-5 py-4 font-serif text-[1.02rem] leading-[1.8] shadow-[0_1px_0_var(--color-rule)]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button disabled={busy} className="rounded-md bg-pen px-5 py-2.5 font-semibold text-white hover:bg-pen-dark disabled:opacity-60">
                {busy ? "Reviewing…" : "Review request"}
              </button>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="accent-pen" />
                Use AI
              </label>
              <span className={`ml-auto text-xs ${input.length > MAX_CHARS ? "text-miss" : "text-ink-soft"}`}>
                {input.length} / {MAX_CHARS}
              </span>
            </div>
            {busy && useAi && <LiveSteps events={steps} />}
            {error && (
              <p role="alert" className="text-sm text-miss">
                {error}
              </p>
            )}
            <p className="text-xs text-ink-soft">
              {useAi
                ? "With AI on, the message is reviewed by Adaption AI (GLM 5.3 Flash), with emails and phone numbers masked first. Nothing is stored on our server. Your draft stays in this browser."
                : "With AI off, the review runs entirely in your browser. Nothing is sent anywhere."}
            </p>
          </form>

          <aside className="flex flex-col gap-6 lg:pt-14">
            <div>
              <h2 className="mb-2 font-semibold">Try a sample</h2>
              <ul className="flex flex-col gap-1.5">
                {SAMPLES.map((x) => (
                  <li key={x.label}>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setInput(x.text);
                        review(x.text);
                      }}
                      className="text-left text-pen underline decoration-pen/30 underline-offset-4 hover:decoration-pen"
                    >
                      {x.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="text-sm">
              <h2 className="mb-2 font-semibold text-base">What you get</h2>
              <p className="mb-2">
                <span className="hl hl-confirmed">Confirmed</span> points the client stated clearly, each with their exact words.
              </p>
              <p className="mb-2">
                <span className="hl hl-unclear">Unclear</span> wording like “modern”, “ASAP” or “budget thoda kam hai”.
              </p>
              <p className="mb-2">
                <span className="font-semibold text-miss">Missing</span> decisions every website needs that the message never covers.
              </p>
              <p className="text-ink-soft">Then an editable brief, a deliverables checklist and a short list of questions to copy and send.</p>
            </div>
            <p className="text-xs text-ink-soft">
              Rule of the tool: no quote, no claim. If the client&apos;s words aren&apos;t in the message, it isn&apos;t listed as agreed.
            </p>
          </aside>
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-[1400px] gap-8 px-5 py-6 lg:grid-cols-[1fr_1.1fr_1fr]">
          <h1 id="result-h" tabIndex={-1} className="sr-only">
            Review of the client&apos;s request
          </h1>
          {/* On a phone the three panes stack, and the questions are about three screens down; keyboard users get it as a skip link. */}
          <nav aria-label="Jump to" className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm lg:sr-only lg:col-span-3 lg:focus-within:not-sr-only">
            <span className="text-ink-soft">Jump to</span>
            <a href="#rev-h" className="text-pen underline underline-offset-4">Review</a>
            <a href="#brief" onClick={() => setTab("brief")} className="text-pen underline underline-offset-4">Brief</a>
            <a href="#brief" onClick={() => setTab("questions")} className="text-pen underline underline-offset-4">
              Questions to send ({questions.length})
            </a>
          </nav>
          <RequestPane
            text={a.text}
            items={a.items}
            selected={selected}
            onSelect={setSelected}
            drawKey={a.createdAt}
            reply={a.replyText ? { text: a.replyText } : undefined}
            trace={a.trace}
            engine={a.engine}
          />
          <ReviewPane
            items={a.items}
            rejected={a.rejected}
            selected={selected}
            onSelect={setSelected}
            onPatch={patch}
            onDelete={(id) => setItems((items) => items.filter((i) => i.id !== id))}
            onAdd={add}
          />
          <BriefPane
            tab={tab}
            onTab={setTab}
            items={a.items}
            markdown={markdown}
            overridden={s.briefOverride !== null}
            onOverride={(md) => setS((p) => ({ ...p, briefOverride: md }))}
            questions={questions}
            onEditQuestion={(key, text) =>
              key.startsWith("x")
                ? setS((p) => ({ ...p, qExtra: p.qExtra.map((t, i) => (`x${i}` === key ? text : t)) }))
                : setS((p) => ({ ...p, qEdits: { ...p.qEdits, [key]: text } }))
            }
            onRemoveQuestion={(key) =>
              key.startsWith("x")
                ? setS((p) => ({ ...p, qExtra: p.qExtra.filter((_, i) => `x${i}` !== key) }))
                : setS((p) => ({ ...p, qHidden: [...p.qHidden, key] }))
            }
            onAddQuestion={(text) => setS((p) => ({ ...p, qExtra: [...p.qExtra, text] }))}
            onToggleDone={(id) => setItems((items) => items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)))}
            replySlot={
              <>
                <ReplyBox
                  text={s.reply}
                  onText={(reply) => setS((p) => ({ ...p, reply }))}
                  busy={busy}
                  changes={s.base ? diffFields(s.base.items, a.items) : null}
                  onApply={reply}
                  onBack={() => setS((p) => ({ ...p, analysis: p.base, base: null, briefOverride: null }))}
                />
                {busy && useAi && <LiveSteps events={steps} />}
              </>
            }
          />
        </main>
      )}

      <footer className="mt-auto border-t border-rule px-5 py-4 text-center text-xs text-ink-soft">
        BriefReady prepares a draft. You review it and decide what to send.{" "}
        <button
          className="underline"
          onClick={() => {
            store.clear();
            setInput("");
            setS(EMPTY);
          }}
        >
          Clear saved draft
        </button>
      </footer>
    </div>
  );
}
