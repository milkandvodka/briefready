// Model wiring for the AI reviewer (lib/agent.ts). Adaption (OpenAI-compatible) when ADAPTION_API_KEY is set,
// otherwise Vercel AI Gateway.
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { runAgent, type StepEvent } from "./agent";

// GLM 5.3 Flash won our evaluation on Adaption: best accuracy on the held-out set, ~5 s per review, ~$0.0006 each.
const ADAPTION_MODEL = process.env.ADAPTION_MODEL ?? "glm-5.3-flash";

// Shown in the app next to AI results, so users know which model reviewed their text.
export const aiEngine = () => (process.env.ADAPTION_API_KEY ? `Adaption (${ADAPTION_MODEL})` : "Vercel AI Gateway");

function model() {
  const apiKey = process.env.ADAPTION_API_KEY;
  if (!apiKey) return process.env.AI_GATEWAY_MODEL ?? "anthropic/claude-haiku-5.5";
  const adaption = createOpenAICompatible({
    name: "adaption",
    baseURL: process.env.ADAPTION_BASE_URL ?? "https://api.prod.adaptionlabs.ai/api/v1",
    apiKey,
    supportsStructuredOutputs: true,
  });
  return adaption(ADAPTION_MODEL);
}

// Adaption's hosted models reason before answering by default; for this extraction task that only adds
// latency (measured: Qwen 3.5 397B 21 s with reasoning vs 4.5 s without, same items found).
const providerOptions = { adaption: { reasoningEffort: process.env.ADAPTION_REASONING ?? "none" } };

export const reviewWithAI = (text: string, context?: { questions: string[] }, onStep?: (e: StepEvent) => void) =>
  runAgent(text, model(), { questions: context?.questions, providerOptions, onStep });
