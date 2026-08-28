export function publicOpenAIError(input: { code?: string; message?: string; status: number }) {
  const upstreamCode = input.code || `OPENAI_HTTP_${input.status}`;
  if (upstreamCode === "credit_balance_exhausted" || input.message?.toLowerCase().includes("credit balance")) return {
    status: 402,
    code: "AI_CREDITS_EXHAUSTED",
    message: "OpenAI API credits are exhausted. Add credits in OpenAI Platform Billing, then try the analysis again.",
  };
  if (upstreamCode === "rate_limit_exceeded") return {
    status: 429,
    code: "AI_RATE_LIMITED",
    message: "OpenAI is temporarily rate limited. Wait a moment, then try the analysis again.",
  };
  if (upstreamCode === "invalid_api_key") return {
    status: 503,
    code: "AI_KEY_INVALID",
    message: "The OpenAI API key is invalid. Replace it in the Conscious Log Site settings.",
  };
  return {
    status: 502,
    code: "AI_ANALYSIS_FAILED",
    message: input.message || "AI analysis could not finish. Please try again.",
  };
}
