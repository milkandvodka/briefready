"use client";
import type { StepEvent } from "@/lib/agent";
import { FIELD_KEYS, type TraceStep } from "@/lib/engine";

// Finished steps, as shown in "How this review was made".
export const STEP: Record<TraceStep["step"], string> = {
  read: "Read the message against the website checklist",
  verify: "Checked every quote word-for-word in the message",
  repair: "Sent unmatched quotes back to the model to fix or drop",
  critic: "Second, stricter review of every point",
};
const RUNNING: Record<TraceStep["step"], string> = {
  read: `Reading the message against the ${FIELD_KEYS.length}-point website checklist`,
  verify: "Checking every quote word for word",
  repair: "Sending unmatched quotes back to the model to fix or drop",
  critic: "Second review: demoting anything its quote doesn't prove",
};

// A step's duration; code-only steps finish in milliseconds, so times under 0.1 s are left out.
export const took = (ms?: number) => (ms && ms >= 100 ? ` (${(ms / 1000).toFixed(1)} s)` : "");

// The agent's steps as they happen (streamed from /api/analyze).
export function LiveSteps({ events }: { events: StepEvent[] }) {
  const latest = new Map<TraceStep["step"], StepEvent>();
  for (const e of events) latest.set(e.step, e); // a step keeps its first position as it goes from running to done
  const now = events.at(-1);
  // Screen readers hear only the newest step, not the whole box again after every update.
  const announce = !now ? "Sending the message to Adaption AI." : now.running ? `${RUNNING[now.step]}…` : `${STEP[now.step]}: ${now.detail ?? ""}`;
  const ORDER: TraceStep["step"][] = ["read", "verify", "repair", "critic"];
  return (
    <div className="rounded-xl bg-sheet px-4 py-3 text-sm ring-1 ring-rule">
      <p role="status" className="sr-only">
        {announce}
      </p>
      <p className="mb-2 text-ink-soft">Adaption AI (GLM 5.3 Flash) is reviewing the message and checking its own work. This usually takes 5 to 10 seconds; long messages take longer.</p>
      <ol className="flex flex-col gap-1">
        <StepLine done={latest.size > 0} running={latest.size === 0} text="Send the message, with emails and phone numbers masked" />
        {ORDER.map((step) => {
          const e = latest.get(step);
          // Repair runs only when a quote didn't match: once a later step has started without it, it was not needed.
          if (!e && step === "repair" && latest.has("critic")) return <StepLine key={step} done text={STEP.repair} detail="not needed, every quote matched" />;
          if (!e) return <StepLine key={step} text={STEP[step]} />;
          return e.running ? <StepLine key={step} running text={RUNNING[step]} /> : <StepLine key={step} done text={STEP[step]} detail={`${e.detail ?? ""}${took(e.ms)}`} />;
        })}
      </ol>
    </div>
  );
}

function StepLine({ running, done, text, detail }: { running?: boolean; done?: boolean; text: string; detail?: string }) {
  return (
    <li className={`flex gap-2 ${running || done ? "" : "text-ink-soft"}`}>
      <span aria-hidden className={running ? "text-pen motion-safe:animate-pulse" : done ? "text-ok" : ""}>
        {running ? "●" : done ? "✓" : "○"}
      </span>
      <span>
        {running ? `${text}…` : text}
        {detail && <span className="text-ink-soft">: {detail}</span>}
      </span>
    </li>
  );
}
