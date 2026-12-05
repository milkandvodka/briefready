# BriefReady

Paste a client's project request and see what they actually agreed, what's vague and what's missing. BriefReady then drafts an editable brief, a deliverables checklist and the questions to send back.

**Live:** https://briefready-ten.vercel.app

![BriefReady reviewing a Hinglish request](docs/screenshot.png)

## The problem

A client writes "Build a modern website quickly." It reads like a request but settles almost nothing: how many pages, what the site must do, who provides the content, what "modern" looks like, what date "quickly" means. Freelancers either guess (and argue about scope later) or reply "can you share more details?" and get another vague answer. Generic AI tools make it worse: asked for "a brief", they write a confident document full of reasonable-sounding guesses.

BriefReady keeps three things apart: what the client **said**, what they said **vaguely**, and what they **never said**.

## How it works

1. **Paste** one request: WhatsApp, email or marketplace text, in English, Hinglish or a mix.
2. **Analyse.** Rules flag vague words (English + Hinglish), dates and open decisions. When AI is on, one LLM call proposes requirement points, each with a quote.
3. **Verify.** Code checks every quote against the original text. If the quote isn't there, the point is dropped (*no quote, no claim*). If the quote is vague, the point becomes Unclear, whatever the model said.
4. **Check gaps.** A fixed checklist of decisions every website needs (goal, pages, features, content, look, deadline, budget, hosting, updates, sign-off). Any decision with no grounded point is **Missing**. Missing is computed, never generated.
5. **Review & edit.** Click a highlight to find its point, or a point to see its words in the message. Change status, edit text, add points. A point you confirm yourself asks how it was confirmed, and the brief shows it as yours, not the client's.
6. **Copy.** Brief as Markdown or plain text, download `.md`, or copy the ranked questions as a ready-to-send message.
7. **Client replied?** Paste the reply. Points it settles become Confirmed, quoted from the reply, and you see what changed since the first review.

## Architecture

```
Browser (Next.js client component)
  paste → review → edit → copy        drafts in localStorage only
        │  AI on                          AI off: same engine runs in the browser
        ▼
POST /api/analyze  (stateless)
  validate (6,000 chars) → rate limit (20/min/IP) → mask emails & phones
        │
        ├─► LLM via Vercel AI Gateway (AI SDK generateText + Zod schema, 15 s timeout)
        │      fails or times out → rules-only result with a visible notice
        ▼
lib/engine.ts (pure TypeScript, shared by server and browser)
  clause splitter → rules (lexicon, chrono-node dates, checklist triggers)
  → quote verifier → status guards → Missing from checklist → ranked questions → brief
```

| File | What it does |
|---|---|
| `lib/engine.ts` | Checklist, English + Hinglish lexicon, clause splitting, rules extraction, quote verifier, status guards, questions, brief |
| `lib/ai.ts` | The single structured LLM call (`generateText` + `Output.object`) |
| `lib/server.ts` | Request validation, rate limit, masking, AI call with rules fallback (framework-free, unit-tested) |
| `lib/reply.ts` | Client-reply loop: merges a reply and computes the v1 → v2 diff |
| `lib/highlight.ts` | Splits the message into highlight runs for click-to-trace |
| `app/page.tsx`, `components/*` | The three-pane interface |

## Key technical decisions

- **Code decides status, not the model.** The model only suggests points. A point survives only if its quote is found in the request: case, spacing and punctuation are ignored; quotes of 10+ words may differ by at most 10% of words; anything else is rejected and listed in the interface. The same guards then run on every point:
  - a deadline is Confirmed only with an exact date or duration
  - a budget only with an amount
  - a vague word makes the point Unclear
  - an open feature decision ("online order", "booking", "login") stays Unclear unless the request settles it ("order on WhatsApp", "payments via Razorpay", "no online payment")
- **Missing comes from a checklist**, so it is the same on every run and can't be "hallucinated away".
- **Works without AI.** The rules engine is complete on its own. If the AI call fails, times out or is rate-limited, the user still gets a full review, with a notice saying so. Turning AI off keeps the text in the browser.
- **Pasted text is data.** Output is schema-only and every point must pass the verifier, so "ignore previous instructions" in a request changes nothing (it's in the test set).
- **No database, no login.** Nothing to store, secure or leak. Drafts stay in the user's browser.

## Quality evidence

`npm test` runs 40 unit tests plus two labelled request sets:

- **Golden set:** 30 requests (8 Hinglish, plus emails, one-liners, a voice-note transcript and a Devanagari message), 340 field labels. Used during development, so these are in-sample numbers.
- **Held-out set:** 12 requests labelled before the engine was first run on them. The first-look numbers below are the honest generalisation figure. Later fixes were informed by its misses, so the current held-out numbers are no longer blind.

| Rules-only mode | Accuracy | Confirmed precision | Missing recall | Unclear recall | Hinglish accuracy |
|---|---|---|---|---|---|
| Golden set (in-sample) | 0.994 | 0.980 | 0.990 | 1.000 | 1.000 |
| Held-out, first look (blind) | 0.912 | 0.919 | 0.988 | 0.692 | 0.958 |
| Held-out, after fixes | 0.993 | 0.976 | 1.000 | 0.923 | 1.000 |

Every guard was mutation-checked: breaking the verifier, the date guard, the "keep rule findings" merge or the decision-settling rule each makes named tests fail. AI-mode accuracy on the same sets is measured with `npm run eval` (needs AI Gateway credentials).

CI (GitHub Actions) runs type-check, lint, tests and a production build on every push.

## Models, APIs, libraries and services

| What | Used for |
|---|---|
| Next.js 16.5, React 19.3, TypeScript 5 | App and API route |
| Tailwind CSS 4.3 | Styling |
| AI SDK (`ai`) 7.1 + Zod 4.6 | Structured LLM output validated against a schema |
| Vercel AI Gateway, model `anthropic/claude-haiku-5.5` | Requirement extraction when AI is on (configurable with `AI_GATEWAY_MODEL`) |
| chrono-node 2.10 | Detecting exact dates in English text |
| Vitest 5.1 | Unit tests and the labelled-set evaluation |
| Instrument Sans, Literata (Google Fonts via `next/font`, OFL) | Typography |
| Vercel | Hosting |
| GitHub Actions | CI |

## Run locally

```bash
npm install
npm test          # unit tests + golden/held-out metrics (no network needed)
npm run dev       # http://localhost:3000 (rules-only unless AI credentials are set)

# Optional: AI mode
vercel link && vercel env pull .env.local
npm run eval      # scores AI mode on the labelled sets
```

## Limitations

- The checklist is tuned for websites and web apps. Other project types get a notice; more checklists are planned.
- Rules-only statements reuse the client's own clause, so they read less polished than AI-written ones.
- A reply that contradicts an earlier confirmed fact shows both; the user deletes the old one.
- The lexicon covers common English and Hinglish wording. Devanagari support is basic.

## Disclosure and contribution

- **Built by:** Subham Shah (solo): product idea, plan, requirements and decisions.
- **AI assistance:** developed with Claude (Anthropic) as an AI coding assistant, which drafted much of the code, tests and documentation under Subham's direction.
- **Boilerplate:** the first commit is the unmodified `create-next-app` scaffold.
- **Third-party code:** all libraries are used under their licences.
