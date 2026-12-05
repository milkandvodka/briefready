# BriefReady final pass: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Fix the agent's biggest visible failure, make its work visible while it runs, and refresh the evidence before the 8 Dec 10:00 IST deadline.

**Architecture:** Same agent loop (read → verify → repair → second review) on Adaption GLM 5.3 Flash. Two changes:
- The reading step returns one entry per checklist field instead of a free list of points.
- The route can stream each step as it finishes.

**Tech stack:** Next.js 16.5, AI SDK 7.1 (`Output.object`, Zod 4), Vitest with `MockLanguageModelV4`.

**Spec:** the Round 1 plan (`tra/round1/BriefReady_Round1_Plan.pdf`), sections 3–5 and 8, plus the judging criteria:
- core workflow 30
- technical depth and reliability 25
- progress against the plan 20
- three named improvements 15
- usability 10

## Evidence that set the priorities (6 Dec)

- **The problem statement's own example fails live.** For "Build a modern website quickly." the app marks design and deadline Missing. Round 1 §1.4 promises Unclear, quoting "modern" and "quickly".
- **The reading step sometimes stops early.** On golden #5 it returned 1 point and 0 open decisions in 0.8 s, and a Razorpay payment, Shopify and 40 products were all lost. Most evaluation misses are "stated, but marked Missing". The second review cannot add points, so these misses are never recovered.
- **The SaaS test request shows an invented detail.** The statement for "Budget around 20-30k" adds a ₹ the client never wrote.

## Global constraints

- No event name in the repo, app, commits or PDF.
- No keyword rules in AI mode. Code guarantees only quotes and the Missing checklist.
- Never handle API keys.
- Adaption budget: under $2 for this whole pass.
- Live evaluations are paced (`EVAL_PACE_MS=2500`).

## Review focus

1. A reading that leaves a field out must fail loudly, never produce a silent Missing.
2. A streamed response must still deliver errors (415/400/413/429) and the basic-mode fallback.
3. If the stream breaks midway, the browser falls back to basic mode and shows the notice.
4. Basic mode and the JSON API keep working, with no regressions in the existing 68 tests.
5. Hinglish and Devanagari quotes still verify.

---

### Task 1: The reading step answers every checklist field

**Files:**
- Modify: `lib/agent.ts` (`readSchema`, `READ`, the mapping to `AiPoint[]`, `RUBRIC`)
- Test: `lib/agent.test.ts`

**Interfaces:**
- `runAgent` keeps its signature and `AgentResult`.
- The read output becomes `{ kind, fields: Record<FieldKey, { points: {statement, quote, status, reason, question}[], question: string }> }`, with every key required and in `FIELD_KEYS` order.

Steps:
- [ ] Change the test fixtures to the per-field shape with a `reading()` helper.
- [ ] Add a test, `asks the model for every checklist field by name`. It asserts that the response-format schema's `fields` lists all 13 keys as required.
- [ ] Run the tests and watch them fail. Then implement the change and watch them pass.
- [ ] Rubric additions:
  - restate amounts and dates exactly as written, adding no currency, year or unit
  - "user-friendly" and "attractive" count as subjective words for look and feel
- [ ] Commit.

### Task 2: Measure before and after, with repeats

- [ ] Add `EVAL_REPEAT` (default 1) to `lib/ai.eval.test.ts`. It reports the mean and range of each metric.
- [ ] Run the old commit and the new one, 3 repeats each on both sets (about $0.20).
- [ ] Gate: the new version scores higher on accuracy and Unclear recall, and Confirmed precision stays at or above 0.90.
- [ ] Also gate on the problem-statement example: 5 runs out of 5 correct.
- [ ] If "stated but marked Missing" errors remain common, go to Task 2b. Otherwise skip it.
- [ ] **Task 2b (only if the data calls for it):** the second review also checks the fields the reading called missing, and returns quoted points for any it finds. These pass through code verification like all others.

### Task 3: Show the agent's steps live

**Files:**
- Modify: `lib/agent.ts` (an `onStep` option, called as each step finishes)
- Modify: `lib/ai.ts`, `lib/server.ts` (pass `onStep` through)
- Modify: `app/api/analyze/route.ts`: with `Accept: application/x-ndjson`, stream `{type:"step"}` lines, then one `{type:"done", status, body}` line. Otherwise the JSON response is unchanged.
- Modify: `app/page.tsx`: read the stream and show the steps in the waiting panel. On any stream error, use basic mode.
- Test: `lib/agent.test.ts` (`onStep receives each step as it finishes`), `lib/server.test.ts` (`passes onStep to the reviewer`).

### Task 4: Deploy and check like a judge

- [ ] Deploy to production.
- [ ] Run end to end on the live alias:
  - the problem-statement example
  - the café sample
  - the reply loop
  - stream errors
  - 0 page errors
  - axe and Lighthouse
- [ ] Record a short demo GIF of the live app for the README.

### Task 5: Refresh the evidence

- [ ] Put the new numbers (mean and range over repeats) in the README, the PDF and `submission_answers.md`.
- [ ] Rewrite the user-testing kit as a single WhatsApp message the user can forward.
- [ ] Run a final whole-branch review, fix Critical and Important findings test-first, then redeploy.

Skipped:
- An identical-request cache (add if Adaption rate limits show up in the live logs).
- More project types (Round 3).
