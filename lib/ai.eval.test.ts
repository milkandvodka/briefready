// Live evaluation of AI mode on the golden and held-out sets. Runs only via `npm run eval`, which loads
// AI Gateway credentials from .env.local (vercel env pull). Plain `npm test` and CI skip it. Costs cents.
import { describe, expect, it } from "vitest";
import { analyze, fromAgent, maskContacts } from "./engine";
import { GOLDEN, HOLDOUT, report, scoreGolden } from "./golden";

const hasEnv = Boolean(process.env.ADAPTION_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY);

async function runSet(set: typeof GOLDEN) {
  const { reviewWithAI } = await import("./ai");
  const out = [];
  let failures = 0;
  let ms = 0;
  let critic = 0;
  for (const g of set) {
    const masked = maskContacts(g.text);
    const t0 = Date.now();
    try {
      const r = await reviewWithAI(masked);
      out.push(fromAgent(g.text, r, { verifyText: masked }));
      critic += r.trace.some((t) => t.step === "critic" && !t.detail.startsWith("skipped")) ? 1 : 0;
    } catch (e) {
      failures++;
      console.error("AI review failed:", e instanceof Error ? e.message : e);
      out.push(analyze(g.text));
    }
    ms += Date.now() - t0;
  }
  return { results: out, failures, avgMs: Math.round(ms / set.length), critic };
}

describe.runIf(hasEnv)("AI mode (live)", () => {
  it("scores the golden and held-out sets", { timeout: 600_000 }, async () => {
    for (const [name, set] of [["golden (AI + rules)", GOLDEN], ["held-out (AI + rules)", HOLDOUT]] as const) {
      const { results, failures, avgMs, critic } = await runSet(set);
      const rejected = results.reduce((n, a) => n + a.rejected.length, 0);
      const aiItems = results.reduce((n, a) => n + a.items.filter((i) => i.source === "ai").length, 0);
      console.log(`${report(name, scoreGolden(results.map((a) => a.items), set))}\n  AI points kept ${aiItems}, rejected ${rejected}, critic ran ${critic}/${set.length}, failed ${failures}, avg ${avgMs} ms per review`);
      expect(failures).toBe(0);
    }
  });
});
