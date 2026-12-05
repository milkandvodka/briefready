// Model wiring for the AI reviewer (lib/agent.ts). Adaption (OpenAI-compatible) when ADAPTION_API_KEY is set,
// otherwise Vercel AI Gateway.
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { runAgent } from "./agent";

const ADAPTION_MODEL = process.env.ADAPTION_MODEL ?? "qwen3.5-397b";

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

export const reviewWithAI = (text: string, context?: { questions: string[] }) => runAgent(text, model(), { questions: context?.questions });
