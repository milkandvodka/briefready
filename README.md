# BriefReady

Paste a client's project request and see what they actually agreed, what's vague and what's missing. BriefReady then drafts an editable brief, a deliverables checklist and the questions to send back.

**Live:** https://briefready-ten.vercel.app · **AI:** reviewed by [Adaption AI](https://adaptionlabs.ai) (GLM 5.3 Flash)

![BriefReady reviewing a Hinglish request](docs/screenshot.png)

## How it works

1. **Paste** one request (WhatsApp, email, marketplace; English, Hinglish or a mix).
2. **An AI agent reviews it** (Adaption AI), in four steps:
   1. **Read:** return every point against the website checklist, with the client's exact words, as Confirmed or Unclear, plus the decisions never mentioned.
   2. **Verify:** code checks every quote is word-for-word in the message.
   3. **Repair:** unmatched quotes go back to the model to fix or drop.
   4. **Second review:** a stricter pass with the same rubric demotes or drops anything the quote doesn't prove.
3. **Review & edit** with click-to-trace highlights; points you confirm yourself are labelled as yours.
4. **Copy** the brief (Markdown or text, or download `.md`) and the ranked questions as a ready-to-send message.
5. **Client replied?** Paste the reply: the points it settles become Confirmed, quoted from the reply, with a v1 → v2 change list.

The app shows the agent's own trace for every review.

## Architecture

```
Browser (Next.js) ── AI off / unavailable ──► basic mode (keyword rules) in the browser
      │ AI on
POST /api/analyze: validate (≤6,000 chars, JSON only) → 20/min/IP → mask emails & phones
      ▼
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
- **The model was chosen by measurement.** We compared three Adaption models on our labelled requests; GLM 5.3 Flash won.
  - Reasoning is off and temperature is 0. Reasoning only added latency: Qwen 3.5 397B took 21 s with it and 4.5 s without, finding the same items.
- **Never stuck.** Adaption down, slow or rate-limited means basic mode, with a notice.
- **Pasted text is data.** Schema-only output plus the quote check means prompt injection can't add points.
- **No database, no login.** Drafts stay in the browser.

## Quality evidence

Requests were hand-labelled per checklist field. The golden set has 30 requests (8 Hinglish, plus emails, a voice note, Devanagari and a prompt injection). The held-out set has 12 requests, labelled before anything ran on them.

| | Accuracy | Confirmed precision | Missing recall | Unclear recall | Hinglish |
|---|---|---|---|---|---|
| AI (GLM 5.3 Flash), held-out | 0.912 | **0.972** | 0.988 | 0.615 | 0.958 |
| AI (GLM 5.3 Flash), golden | 0.900 | 0.908 | 0.971 | 0.743 | 0.967 |
| Rules, held-out (first, blind look) | 0.912 | 0.919 | 0.988 | 0.692 | 0.958 |
| Rules, golden (tuned on it, in-sample) | 0.994 | 0.980 | 0.990 | 1.000 | 1.000 |

**Model comparison on the held-out set:**

| Adaption model | Accuracy | Confirmed precision | Time per review | Cost per review |
|---|---|---|---|---|
| **GLM 5.3 Flash** (chosen) | **0.927** | **0.923** | **4.7 s** | ~$0.0006 |
| Qwen 3.5 397B | 0.905 | 0.864 | 16.8 s | ~$0.005 |
| DeepSeek V4 Flash | 0.876 | 0.818 | 6.6 s | ~$0.0002 |

**Other checks:**
- **Tests:** 68 unit tests, including the agent loop against a simulated model; guards mutation-checked.
- **Browser tests:** end-to-end runs on the production URL.
- **Accessibility:** axe-core finds 0 WCAG A/AA violations.
- **Lighthouse:** Performance 92, Accessibility 100, Best Practices 100, SEO 100.
- **CI:** runs on every push.
- **Cost:** a full 42-request evaluation costs about $0.03.

## Stack and services

- **AI:** Adaption AI `glm-5.3-flash`, via the Vercel AI SDK 7.1, `@ai-sdk/openai-compatible` and Zod 4.
- **App:** Next.js 16.5, React 19, TypeScript, Tailwind 4, chrono-node (basic mode).
- **Testing:** Vitest; Playwright and axe-core for local checks only.
- **Hosting and CI:** Vercel and GitHub Actions.

## Run locally

```bash
npm install && npm test && npm run dev
# AI mode: ADAPTION_API_KEY in .env.local, then: npm run eval
```

## Limitations

- The checklist is for websites and web apps; other requests get a notice.
- Adaption rate-limits per account, so heavy concurrent use falls back to basic mode.
- AI results vary slightly between runs. The quote check and the Missing rule do not.

## Disclosure and contribution

- **Built by:** Subham Shah (solo).
- **AI assistance:** developed with Claude (Anthropic) as an AI coding assistant, under his direction.
- **Runtime AI:** Adaption AI.
- **Boilerplate:** the first commit is the unmodified `create-next-app` scaffold.
