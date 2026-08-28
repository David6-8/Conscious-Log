import { env } from "cloudflare:workers";
import { getModelRouting, resolveModel } from "./model-routing";
import { publicOpenAIError } from "./openai-errors";

type RuntimeEnv = typeof env & { OPENAI_API_KEY?: string; OPENAI_TITLE_MODEL?: string };

export type GeneratedTitle = {
  title: string;
  source: "openai" | "fallback" | "user";
  provider: "openai" | "local";
  model: string;
  status: "succeeded" | "fallback" | "user_supplied";
  latencyMs: number;
  inputChars: number;
  inputTokens: number | null;
  outputTokens: number | null;
  errorCode: string | null;
};

export type PolishedText = {
  text: string;
  provider: "openai" | "local";
  model: string;
  status: "succeeded" | "configuration_required" | "failed";
  latencyMs: number;
  inputChars: number;
  inputTokens: number | null;
  outputTokens: number | null;
  errorCode: string | null;
};

const EDITOR_PROMPT = "Act as an expert editor. Clean up the sentence provided below. Fix all grammar errors, correct every misspelling, and make the text extremely coherent, clear, and professional while keeping the original meaning. Respond ONLY with the final corrected text. No explanations.";

export async function polishCaptureText(input: { tenantId: string; body: string }): Promise<PolishedText> {
  const started = Date.now();
  const runtime = env as RuntimeEnv;
  const apiKey = runtime.OPENAI_API_KEY?.trim();
  const routing = await getModelRouting(input.tenantId);
  const model = resolveModel(routing, "text_cleanup");
  if (!apiKey) return {
    text: input.body, provider: "local", model, status: "configuration_required", latencyMs: Date.now() - started,
    inputChars: input.body.length, inputTokens: null, outputTokens: null, errorCode: "OPENAI_KEY_NOT_CONFIGURED",
  };
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 4_000,
        reasoning: { effort: routing.reasoningEffort },
        instructions: EDITOR_PROMPT,
        input: input.body,
      }),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({})) as { error?: { code?: string; message?: string } };
      const mapped = publicOpenAIError({ status: response.status, code: failure.error?.code, message: failure.error?.message });
      throw new Error(mapped.code);
    }
    const result = await response.json() as {
      output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const rawText = result.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text ?? "";
    const text = cleanEditedText(rawText);
    if (!text) throw new Error("OPENAI_EMPTY_EDIT");
    return {
      text, provider: "openai", model, status: "succeeded", latencyMs: Date.now() - started,
      inputChars: input.body.length, inputTokens: result.usage?.input_tokens ?? null, outputTokens: result.usage?.output_tokens ?? null, errorCode: null,
    };
  } catch (error) {
    return {
      text: input.body, provider: "openai", model, status: "failed", latencyMs: Date.now() - started,
      inputChars: input.body.length, inputTokens: null, outputTokens: null,
      errorCode: error instanceof Error ? error.message.slice(0, 80) : "OPENAI_EDIT_FAILED",
    };
  }
}

export async function generateCaptureTitle(input: { tenantId: string; body: string; captureType: string; userTitle?: string | null }): Promise<GeneratedTitle> {
  const started = Date.now();
  const userTitle = cleanTitle(input.userTitle ?? "");
  if (userTitle) return {
    title: userTitle, source: "user", provider: "local", model: "user-supplied", status: "user_supplied",
    latencyMs: Date.now() - started, inputChars: input.body.length, inputTokens: null, outputTokens: null, errorCode: null,
  };

  const fallback = fallbackTitle(input.body, input.captureType);
  const runtime = env as RuntimeEnv;
  const apiKey = runtime.OPENAI_API_KEY?.trim();
  const routing = await getModelRouting(input.tenantId);
  const model = resolveModel(routing, "capture_title");
  if (!apiKey || input.captureType === "check-in") return {
    title: fallback, source: "fallback", provider: "local", model: "extractive-title-v1", status: "fallback",
    latencyMs: Date.now() - started, inputChars: input.body.length, inputTokens: null, outputTokens: null,
    errorCode: input.captureType === "check-in" ? "RESTRICTED_CONTENT_LOCAL_ONLY" : "OPENAI_KEY_NOT_CONFIGURED",
  };

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        store: false,
        max_output_tokens: 300,
        reasoning: { effort: routing.reasoningEffort },
        instructions: "Create one useful subject line for a private journal entry. Use 3 to 9 words, plain text only. Preserve names when they matter. Do not add quotes, a period, a label, or commentary.",
        input: `Entry type: ${input.captureType}\nEntry content:\n${input.body.slice(0, 12_000)}`,
      }),
    });
    if (!response.ok) throw new Error(`OPENAI_HTTP_${response.status}`);
    const result = await response.json() as {
      output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const rawTitle = result.output?.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text")?.text ?? "";
    const title = cleanTitle(rawTitle);
    if (!title) throw new Error("OPENAI_EMPTY_TITLE");
    return {
      title, source: "openai", provider: "openai", model, status: "succeeded", latencyMs: Date.now() - started,
      inputChars: input.body.length, inputTokens: result.usage?.input_tokens ?? null, outputTokens: result.usage?.output_tokens ?? null, errorCode: null,
    };
  } catch (error) {
    return {
      title: fallback, source: "fallback", provider: "local", model: "extractive-title-v1", status: "fallback",
      latencyMs: Date.now() - started, inputChars: input.body.length, inputTokens: null, outputTokens: null,
      errorCode: error instanceof Error ? error.message.slice(0, 80) : "OPENAI_REQUEST_FAILED",
    };
  }
}

function fallbackTitle(body: string, captureType: string) {
  const normalized = body.replace(/https?:\/\/\S+/g, "").replace(/[#*_>`~\[\]()]/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) {
    if (captureType === "image") return "Image Note";
    if (captureType === "drawing") return "New Drawing";
    if (captureType === "audio") return "Audio Note";
    if (captureType === "list") return "New Checklist";
    return captureType === "check-in" ? "Private Check-in" : "Untitled Log Entry";
  }
  const firstThought = normalized.split(/[.!?\n]/)[0]
    .replace(/^(i\s+(need|want|have|am|was|will)\s+(to\s+)?|remember\s+to\s+|note\s+to\s+self\s*:?\s*|today\s+i\s+)/i, "")
    .trim();
  const words = (firstThought || normalized).split(/\s+/).filter(Boolean).slice(0, 9);
  const smallWords = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with"]);
  const title = words.map((word, index) => {
    const lower = word.toLowerCase();
    if (index > 0 && smallWords.has(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
  return cleanTitle(title) || "Untitled Log Entry";
}

function cleanTitle(value: string) {
  return value.replace(/^[\s"'`#*-]+|[\s"'`#*.,:;!?-]+$/g, "").replace(/\s+/g, " ").slice(0, 120).trim();
}

function cleanEditedText(value: string) {
  return value.replace(/\u0000/g, "").replace(/^```(?:text)?\s*/i, "").replace(/\s*```$/, "").trim().slice(0, 20_000);
}
