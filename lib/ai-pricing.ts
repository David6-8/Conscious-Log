export const OPENAI_PRICING_DATE = "2026-08-22";
export const OPENAI_PRICING_SOURCE = "https://developers.openai.com/api/docs/pricing";

export const OPENAI_STANDARD_TOKEN_RATES: Record<string, { input: number; output: number }> = {
  "gpt-5.6-sol": { input: 2, output: 10 },
  "gpt-5.6-terra": { input: 1, output: 6 },
  "gpt-5.6-luna": { input: 0.1, output: 0.6 },
};

export function estimatedOpenAICost(model: string, inputTokens: number | null, outputTokens: number | null) {
  const rate = OPENAI_STANDARD_TOKEN_RATES[model];
  if (!rate || inputTokens === null || outputTokens === null) return null;
  return ((inputTokens * rate.input) + (outputTokens * rate.output)) / 1_000_000;
}
