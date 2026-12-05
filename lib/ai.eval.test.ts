// Live evaluation of the AI reviewer on the golden and held-out sets. Runs only via `npm run eval`, which loads
// credentials from .env.local (vercel env pull). Plain `npm test` and CI skip it. Costs cents.
// Options: ADAPTION_MODEL, EVAL_SET=held|golden, EVAL_PACE_MS (gap between reviews; Adaption rate-limits per user),
// EVAL_REPEAT (runs per set; AI output varies between runs, so the summary gives the mean and range).
import { describe, expect, it } from "vitest";
import { analyze, fromAgent, maskContacts } from "./engine";
import { GOLDEN, HOLDOUT, report, scoreGolden } from "./golden";

// Adaption list prices per 1M tokens (docs.adaptionlabs.ai/inference-stacks/models); 1 credit = $1.
const PRICES: Record<string, [number, number]> = { "qwen3.5-397b": [0.55, 3.5], "deepseek-v4-flash": [0.045, 0.14], "glm-5.3-flash": [0.15, 0.5] };
const hasEnv = Boolean(process.env.ADAPTION_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runSet(set: typeof GOLDEN) {
  const { reviewWithAI } = await import("./ai");
  const out = [];
  const times: number[] = [];
  const tokens = { input: 0, output: 0 };
  let failures = 0;
  let critic = 0;
  for (const g of set) {
    const masked = maskContacts(g.text);
    const t0 = Date.now();
    try {
      const r = await reviewWithAI(masked);
      out.push(fromAgent(g.text, r, { verifyText: masked }));
      critic += r.trace.some((t) => t.step === "critic" && !t.detail.startsWith("skipped")) ? 1 : 0;
      tokens.input += r.usage.input;
      tokens.output += r.usage.output;
    } catch (e) {
      failures++;
      console.error("AI review failed:", e instanceof Error ? e.message.slice(0, 140) : e);
      out.push(analyze(g.text));
    }
    times.push(Date.now() - t0);
    await sleep(Number(process.env.EVAL_PACE_MS ?? 0));
  }
  times.sort((a, b) => a - b);
  return { results: out, failures, critic, tokens, median: times[Math.floor(times.length / 2)], p90: times[Math.floor(times.length * 0.9)] };
}

describe.runIf(hasEnv)("AI mode (live)", () => {
  it("scores the golden and held-out sets", { timeout: 3_600_000 }, async () => {
    const model = process.env.ADAPTION_MODEL ?? "glm-5.3-flash";
    const price = PRICES[model] ?? [0, 0];
    const sets = [["held-out (AI)", HOLDOUT], ["golden (AI)", GOLDEN]] as const;
    const repeat = Math.max(1, Math.floor(Number(process.env.EVAL_REPEAT)) || 1);
    for (const [name, set] of sets.filter(([n]) => !process.env.EVAL_SET || n.startsWith(process.env.EVAL_SET))) {
      const runs: ReturnType<typeof scoreGolden>[] = [];
      for (let k = 0; k < repeat; k++) {
        const { results, failures, critic, tokens, median, p90 } = await runSet(set);
        const score = scoreGolden(results.map((a) => a.items), set);
        runs.push(score);
        const rejected = results.reduce((n, a) => n + a.rejected.length, 0);
        const kept = results.reduce((n, a) => n + a.items.filter((i) => i.source === "ai").length, 0);
        const cost = (tokens.input * price[0] + tokens.output * price[1]) / 1e6;
        const lost = score.misses.filter((m) => m.includes(" got missing:")).length;
        console.log(
          `${report(`${name} run ${k + 1}/${repeat}`, score)}\n` +
            `  model ${model} | points kept ${kept}, rejected ${rejected} | critic ran ${critic}/${set.length} | failed ${failures} | stated but marked missing ${lost}\n` +
            `  latency median ${median} ms, p90 ${p90} ms | tokens in ${tokens.input} out ${tokens.output} | est. cost $${cost.toFixed(3)}`,
        );
        expect(failures).toBe(0);
      }
      const keys = ["accuracy", "confirmedPrecision", "missingRecall", "unclearRecall", "hinglish"] as const;
      const stat = (k: (typeof keys)[number]) => {
        const v = runs.map((r) => r[k]);
        return `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)} (${Math.min(...v).toFixed(3)}–${Math.max(...v).toFixed(3)})`;
      };
      console.log(`${name} summary over ${repeat} run(s): ${keys.map(stat).join(" | ")}`);
    }
  });
});
