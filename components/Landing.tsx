"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  briefRows,
  buildQuestions,
  FIELD_KEYS,
  fieldStatus,
  ruleItems,
} from "@/lib/engine";
import { segments } from "@/lib/highlight";
import { MARK, Readiness } from "./Readiness";

// Real requests in the styles freelancers get (from the test set). The preview is computed live, never hand-written.
export const SAMPLES = [
  {
    label: "Café, on WhatsApp (Hinglish)",
    text: "Hi bhai, mere café ke liye website chahiye. Simple sa design ho, menu page, online order aur Insta link. Logo humare paas hai. Diwali se pehle live karna hai, budget thoda kam hai.",
  },
  { label: "One-liner", text: "Build a modern website quickly." },
  {
    label: "Clinic, by email",
    text: "Hi, we're a small physiotherapy clinic in Pune. We need a website where patients can book appointments online and see our services and prices. We have photos of the clinic but no text yet. Something clean and professional. Budget is around ₹25,000. Ideally live by 15 January. Our receptionist should be able to update the timings herself.",
  },
  {
    label: "Gym owner",
    text: "Plz make website for my gym. Need class timings, trainer profiles, membership plans, whatsapp button. Photos I will send. Launch next month.",
  },
  {
    label: "School (Hinglish)",
    text: "Hamare school ki website banani hai. Admission form, gallery, notice board, contact page. Content hum denge. 2 hafte mein chahiye.",
  },
  {
    label: "Tutoring web app",
    text: "Looking for a developer to build a web app where tutors can list courses and students can pay and enroll. Need login for both. Stripe for payments. MVP in 6 weeks, budget $3k–5k.",
  },
];

// The numbered circle for steps that really are a sequence (here and on the review screen).
export const Num = ({ n }: { n: number }) => (
  <span
    aria-hidden
    className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs text-white"
  >
    {n}
  </span>
);

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
      <Num n={n} />
      {children}
    </h2>
  );
}

const noop = () => () => {};

export function Hero({
  busy,
  onReview,
}: {
  busy: boolean;
  onReview: (text: string) => void;
}) {
  const [pick, setPick] = useState(0);
  const text = SAMPLES[pick].text;
  // The rules read dates relative to today, so the example is computed in the browser, not in the static prerender.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const items = useMemo(
    () => (mounted ? ruleItems(text) : []),
    [mounted, text],
  );
  const rows = briefRows(items);
  const nQ = buildQuestions(items).length;
  let n = 0;
  return (
    <section
      aria-labelledby="hero-h"
      className="mx-auto w-full max-w-[1200px] px-5 pt-10 pb-12 sm:pt-14"
    >
      <h1
        id="hero-h"
        className="max-w-[22ch] text-4xl leading-[1.05] font-semibold tracking-tight sm:text-[3.4rem]"
      >
        Turn a vague client message into a clear project brief.
      </h1>
      <p className="mt-4 max-w-[62ch] text-lg text-ink-soft">
        Before you quote, see exactly what the client agreed to, what&apos;s
        vague and what they never mentioned. Every agreed point is backed by the
        client&apos;s own words.
      </p>

      <div
        role="group"
        aria-label="Example messages"
        className="mt-8 flex flex-wrap gap-2"
      >
        {SAMPLES.map((s, i) => (
          <button
            key={s.label}
            type="button"
            aria-pressed={i === pick}
            onClick={() => setPick(i)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 ${i === pick ? "bg-ink text-white ring-ink" : "bg-sheet text-ink ring-rule hover:ring-ink"}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <figure
        key={pick}
        className="mt-4 grid gap-6 rounded-2xl bg-[#e8ecf3] p-4 sm:p-6 lg:grid-cols-[1fr_auto_1.2fr] lg:grid-rows-[auto_1fr] lg:gap-4"
      >
        <div className="lg:col-start-1 lg:row-start-1">
          <Step n={1}>The client sends a message</Step>
          <div className="draw rounded-2xl rounded-tl-sm bg-sheet px-5 py-4 font-serif text-[1.05rem] leading-[1.9] shadow-[0_1px_2px_rgb(28_37_65/0.12)]">
            {segments(text, items).map((r) =>
              r.status ? (
                <mark
                  key={r.start}
                  className={`hl hl-${r.status} text-ink`}
                  style={{ animationDelay: `${150 + n++ * 90}ms` }}
                >
                  {text.slice(r.start, r.end)}
                </mark>
              ) : (
                <span key={r.start}>{text.slice(r.start, r.end)}</span>
              ),
            )}
          </div>
          <ul className="mt-3 flex flex-col gap-1 text-sm text-ink-soft">
            <li>
              <span className="hl hl-confirmed text-ink">Green</span> said
              clearly
            </li>
            <li>
              <span className="hl hl-unclear text-ink">Yellow</span> said, but
              too vague to price
            </li>
            <li>
              <span className="font-semibold text-miss">Red</span> never
              mentioned (on the right)
            </li>
          </ul>
        </div>

        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="mx-auto size-8 rotate-90 self-center text-ink-soft lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:rotate-0"
        >
          <path
            d="M4 12h15m-6-6 6 6-6 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        <div className="lg:col-start-3 lg:row-span-2 lg:row-start-1">
          <Step n={2}>You get a project brief</Step>
          <article className="min-h-[30rem] rounded-xl bg-sheet px-5 py-4 shadow-[0_1px_2px_rgb(28_37_65/0.12)]">
            {mounted && (
              <>
                <Readiness items={items} />
                <dl className="mt-4 flex flex-col text-sm">
                  {rows.map((r, i) => {
                    const st = fieldStatus(items, r.field);
                    return (
                      <div
                        key={r.field}
                        className="rise grid grid-cols-[1.5rem_8.5rem_1fr] items-baseline gap-x-2 border-t border-rule py-1.5"
                        style={{ animationDelay: `${500 + i * 60}ms` }}
                      >
                        <span
                          aria-hidden
                          className={`grid size-5 place-items-center rounded-full text-xs font-bold ${MARK[st].chip}`}
                        >
                          {MARK[st].sign}
                        </span>
                        <dt className="font-semibold">{r.label}</dt>
                        <dd className="min-w-0">
                          <span className="sr-only">{MARK[st].word}: </span>
                          {r.confirmed.map((c) => c.statement).join("; ")}
                          {r.unclear.length > 0 && (
                            <span className="text-un">
                              {r.confirmed.length > 0 && "; "}
                              <span className="font-serif italic">
                                {r.unclear
                                  .map((u) => `“${u.quote ?? u.statement}”`)
                                  .join(", ")}
                              </span>
                              , needs detail
                            </span>
                          )}
                          {st === "missing" && (
                            <span className="text-miss">Never mentioned</span>
                          )}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
                {nQ > 0 && (
                  <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-sm">
                    <b>{nQ} questions</b> drafted to close the gaps, so you can
                    quote with confidence.
                  </p>
                )}
              </>
            )}
          </article>
        </div>
        <div className="flex flex-wrap items-center gap-4 lg:col-start-1 lg:row-start-2 lg:self-start">
          <button
            type="button"
            disabled={busy}
            onClick={() => onReview(text)}
            className="rounded-lg bg-pen px-5 py-3 font-semibold text-white hover:bg-pen-dark disabled:opacity-60"
          >
            Review this message with AI
          </button>
          <a
            href="#try"
            onClick={() =>
              setTimeout(() => document.getElementById("msg")?.focus(), 0)
            }
            className="py-2 font-semibold text-pen underline underline-offset-4"
          >
            Paste your own message
          </a>
        </div>
        <figcaption className="text-xs text-ink-soft lg:col-span-3">
          This preview is real output from BriefReady&apos;s basic rules, run
          instantly in your browser. Reviewing with AI runs the full agent,
          which also checks its own work.
        </figcaption>
      </figure>
    </section>
  );
}

const AGENT = [
  {
    title: "Reads",
    body: `An AI model goes through the message against a ${FIELD_KEYS.length}-point website checklist (pages, features, budget, deadline, hosting…) and notes the client's exact words for each point.`,
  },
  {
    title: "Checks every quote",
    body: "Code, not the AI, looks for each quote word for word in the message. Words the client never wrote can't be listed as agreed.",
  },
  {
    title: "Fixes or drops",
    body: "Quotes that don't match go back to the AI once, to correct or drop. This step runs only when something didn't match.",
  },
  {
    title: "Reviews itself",
    body: "A stricter second pass checks every point against the rules again: it demotes vague ones (like an “ASAP” deadline) and drops any its quote doesn't support.",
  },
];

export function HowItWorks() {
  return (
    <section
      id="how"
      aria-labelledby="how-h"
      className="scroll-mt-4 border-t border-rule bg-sheet"
    >
      <div className="mx-auto w-full max-w-[1200px] px-5 py-14">
        <h2 id="how-h" className="text-3xl font-semibold tracking-tight">
          What happens when you press Review
        </h2>
        <p className="mt-2 max-w-[62ch] text-ink-soft">
          An agent, not a single prompt: four steps, and you watch each one
          happen live. Without AI, the same checklist runs as rules in your
          browser.
        </p>
        <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {AGENT.map((s, i) => (
            <li key={s.title} className="border-t-2 border-ink pt-3">
              <p className="text-sm font-semibold text-ink-soft">
                Step {i + 1}
              </p>
              <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                {s.body}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-8 max-w-[70ch] rounded-lg bg-paper px-4 py-3 text-sm">
          <b>Then you decide.</b> Edit any point, copy the brief, send the
          questions. When the client replies, paste the reply: the points it
          settles turn green and the brief updates.
        </p>
      </div>
    </section>
  );
}

const COMPARE = [
  [
    "What's agreed",
    "Can fill gaps with guesses that read like facts",
    "Listed as agreed only with the client's exact words, checked by code",
  ],
  [
    "What's missing",
    "Only what you think to ask about",
    `All ${FIELD_KEYS.length} checklist points, every time, with the gaps listed`,
  ],
  [
    "What you get",
    "A wall of text",
    "Green, yellow and red at a glance, and a brief to copy",
  ],
  [
    "When the client replies",
    "Start the conversation over",
    "Paste the reply and the brief updates",
  ],
];

export function Compare() {
  return (
    <section
      aria-labelledby="cmp-h"
      className="mx-auto w-full max-w-[1200px] px-5 py-14"
    >
      <h2 id="cmp-h" className="text-3xl font-semibold tracking-tight">
        Why not just paste it into a chatbot?
      </h2>
      <table className="mt-6 w-full max-w-[900px] text-left text-sm">
        <thead>
          <tr className="border-b-2 border-ink">
            <td className="py-2" />
            <th scope="col" className="py-2 pr-4 font-semibold text-ink-soft">
              A general chatbot
            </th>
            <th scope="col" className="py-2 font-semibold">
              BriefReady
            </th>
          </tr>
        </thead>
        <tbody>
          {COMPARE.map(([k, them, us]) => (
            <tr key={k} className="border-b border-rule align-top">
              <th scope="row" className="py-3 pr-4 font-semibold">
                {k}
              </th>
              <td className="py-3 pr-4 text-ink-soft">{them}</td>
              <td className="py-3">{us}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
