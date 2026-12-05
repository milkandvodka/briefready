// Live evaluation of AI mode on the golden and held-out sets. Runs only via `npm run eval`, which loads
// AI Gateway credentials from .env.local (vercel env pull). Plain `npm test` and CI skip it. Costs cents.
import { describe, expect, it } from "vitest";
import { analyze, maskContacts } from "./engine";
import { GOLDEN, HOLDOUT, report, scoreGolden } from "./golden";

const hasEnv = Boolean(process.env.ADAPTION_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY);

async function runSet(set: typeof GOLDEN) {
  const { extractWithAI } = await import("./ai");
  const out = [];
  let failures = 0;
  for (const g of set) {
    const masked = maskContacts(g.text);
    try {
      out.push(analyze(g.text, await extractWithAI(masked), { verifyText: masked }));
    } catch (e) {
      failures++;
      console.error("AI call failed:", e instanceof Error ? e.message : e);
      out.push(analyze(g.text, null));
    }
  }
  return { results: out, failures };
}

describe.runIf(hasEnv)("AI mode (live)", () => {
  it("scores the golden and held-out sets", { timeout: 600_000 }, async () => {
    for (const [name, set] of [["golden (AI + rules)", GOLDEN], ["held-out (AI + rules)", HOLDOUT]] as const) {
      const { results, failures } = await runSet(set);
      const rejected = results.reduce((n, a) => n + a.rejected.length, 0);
      const aiItems = results.reduce((n, a) => n + a.items.filter((i) => i.source === "ai").length, 0);
      console.log(`${report(name, scoreGolden(results.map((a) => a.items), set))}\n  AI points kept ${aiItems}, rejected by verifier ${rejected}, failed calls ${failures}`);
      expect(failures).toBe(0);
    }
  });
});
