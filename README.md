# BriefReady

Paste a client's project request and see what they actually agreed, what's vague and what's missing. BriefReady then drafts an editable brief, a deliverables checklist and the questions to send back.

**Live:** https://briefready-ten.vercel.app · **AI:** reviewed by [Adaption AI](https://adaptionlabs.ai) (GLM 5.3 Flash)

![BriefReady: the agent's steps appear live, then the review, the questions and a client reply that settles three open points](docs/demo.gif)

*33-second recording of the live app: a Hinglish request reviewed by Adaption AI with each step shown as it happens, then a client reply that settles ordering, budget and deadline.*

## How it works

1. **Paste** one request (WhatsApp, email, marketplace; English, Hinglish or a mix).
2. **An AI agent reviews it** (Adaption AI), in four steps you can watch as they happen:
   1. **Read:** go through the 13-field website checklist one field at a time, returning every point with the client's exact words, as Confirmed or Unclear. Fields the client never mentioned stay empty.
   2. **Verify:** code checks every quote is word-for-word in the message.
   3. **Repair:** unmatched quotes go back to the model to fix or drop.
   4. **Second review:** a stricter pass with the same rubric demotes or drops anything the quote doesn't prove.
3. **Review & edit** with click-to-trace highlights; points you confirm yourself are labelled as yours.
4. **Copy** the brief (Markdown or text, or download `.md`) and the ranked questions as a ready-to-send message.
5. **Client replied?** Paste the reply: the points it settles become Confirmed, quoted from the reply, with a v1 → v2 change list.

Each step appears in the app as it finishes (streamed from the server), and the trace stays with the result.

## Architecture

```
Browser (Next.js) ── AI off / unavailable ──► basic mode (keyword rules) in the browser
      │ AI on
POST /api/analyze: validate (≤6,000 chars, JSON only) → 20/min/IP → mask emails & phones
      ▼                                         each step streamed to the browser as it finishes (NDJSON)
lib/agent.ts   read ─► verify (code) ─► repair (if needed) ─► second review   [Adaption, Zod schemas]
      ▼
lib/engine.ts  guarantees: a point survives only if its quote exists in the message;
               every checklist decision with no verified point is Missing → questions → brief
```

## Key technical decisions

- **The AI decides; code guarantees only what it can prove.** The model handles the language work (Hinglish, "budget is flexible", which field a phrase settles, tailored questions). Code enforces two rules:
  - no quote, no claim
  - Missing comes from the checklist

  Fuzzy quote matching never adds or drops a negation or a number.
- **One answer per checklist field.** The reading step used to return a free list of points, and it sometimes stopped early: one run returned a single point in 0.8 s and lost "Payments via Razorpay", Shopify and 40 products. The schema now requires an entry for each of the 13 fields, in order, so the model has to consider every one. A reply that leaves a field out fails validation and the review falls back to basic mode; it is never quietly reported as Missing.
- **The model was chosen by measurement.** We compared three Adaption models on our labelled requests; GLM 5.3 Flash won.
  - Reasoning is off and temperature is 0. Reasoning only added latency: Qwen 3.5 397B took 21 s with it and 4.5 s without, finding the same items.
- **Never stuck.** Adaption down, slow or rate-limited means basic mode, with a notice.
- **Pasted text is data.** Schema-only output plus the quote check means prompt injection can't add points.
- **No database, no login.** Drafts stay in the browser.

## Quality evidence

Requests were hand-labelled per checklist field. The golden set has 30 requests (8 Hinglish, plus emails, a voice note, Devanagari and a prompt injection). The held-out set has 12 requests, labelled before anything ran on them; rubric examples are never taken from it.

AI results vary between runs, so each AI row is the **mean of 3 full runs**, with the range for accuracy.

| | Accuracy | Confirmed precision | Missing recall | Unclear recall | Hinglish |
|---|---|---|---|---|---|
| **AI, held-out** | **0.942** (0.927–0.949) | 0.922 | 0.968 | 0.718 | 0.917 |
| **AI, golden** | **0.948** (0.935–0.956) | **0.931** | 0.969 | **0.895** | **0.974** |
| AI before the field-by-field reading, held-out | 0.929 (0.912–0.942) | 0.942 | 0.972 | 0.718 | 0.958 |
| AI before the field-by-field reading, golden | 0.897 (0.882–0.909) | 0.906 | 0.968 | 0.705 | 0.927 |
| Rules, held-out (first, blind look) | 0.912 | 0.919 | 0.988 | 0.692 | 0.958 |
| Rules, golden (tuned on it, in-sample) | 0.994 | 0.980 | 0.990 | 1.000 | 1.000 |

- **What the field-by-field reading changed:** points the client stated but the old agent reported as Missing fell from 4–9 per run to 2–3 on the held-out set, and from 14–27 to 1–4 on the golden set. Median time per review is about 6 s, p90 about 8 s.
- **The problem statement's own example**, "Build a modern website quickly.", comes out right in 5 runs out of 5: website Confirmed; "modern" (design) and "quickly" (deadline) Unclear; the other 10 decisions Missing.
- **Honest caveat:** while fixing the reading step we read the held-out misses to find failure patterns (they matched the golden ones), so it is no longer a perfectly blind set. Round 3 adds a fresh one.

**Model comparison on the held-out set** (one run each, with the earlier free-list reading step):

| Adaption model | Accuracy | Confirmed precision | Time per review | Cost per review |
|---|---|---|---|---|
| **GLM 5.3 Flash** (chosen) | **0.927** | **0.923** | **4.7 s** | ~$0.0006 |
| Qwen 3.5 397B | 0.905 | 0.864 | 16.8 s | ~$0.005 |
| DeepSeek V4 Flash | 0.876 | 0.818 | 6.6 s | ~$0.0002 |

**Other checks:**
- **Tests:** 83 unit tests, including the agent loop and its live progress against a simulated model, and the streamed response; guards mutation-checked.
- **Browser checks:** 21 checks run in CI on every push, against a production build (`npm run e2e`). They cover keyboard paths, the phone layout, editing the review, copying, and an axe scan of each screen. Scripted AI-mode runs also cover the production URL.
- **Usability walkthrough (6 Dec):** 5 personas did the core task on the live site: a laptop user with a long email, a phone user in Hinglish, a project manager editing after a call, a keyboard-only user, and a user with AI off. This is not user testing with real people. It found 8 problems, including questions 3 screens down on a phone, focus lost after a review, and an answer typed into a Missing point being ignored by the brief. All are fixed, and each has a browser check above.
- **Accessibility:** axe-core finds 0 WCAG 2.2 A/AA violations on every screen, checked in CI.
- **Lighthouse (production):** Performance 87–88 across 3 runs (after the 7 December redesign), Accessibility 100, Best Practices 100, SEO 100.
- **CI:** runs on every push.
- **Cost:** about $0.0007 per review; a full 42-request evaluation costs about $0.03.

## Stack and services

- **AI:** Adaption AI `glm-5.3-flash`, via the Vercel AI SDK 7.1, `@ai-sdk/openai-compatible` and Zod 4.
- **App:** Next.js 16.5, React 19, TypeScript, Tailwind 4, chrono-node (basic mode).
- **Testing:** Vitest; Playwright and axe-core browser checks, which use the installed Chrome.
- **Hosting and CI:** Vercel and GitHub Actions.

## Run locally

```bash
npm install && npm test && npm run dev
# AI mode: ADAPTION_API_KEY in .env.local, then: npm run eval
```

## Limitations

- The checklist is for websites and web apps; other requests get a notice.
- Adaption rate-limits per account, so heavy concurrent use falls back to basic mode.
- Long, detailed briefs are slower: a 4,000-character email takes about 20 s (the steps on screen show progress).
- AI results vary slightly between runs. The quote check and the Missing rule do not.

## Disclosure and contribution

- **Built by:** Subham Shah (solo).
- **AI assistance:** developed with Claude (Anthropic) as an AI coding assistant, under his direction.
- **Runtime AI:** Adaption AI.
- **Boilerplate:** the first commit is the unmodified `create-next-app` scaffold.
