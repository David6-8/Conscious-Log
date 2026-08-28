import { database } from "./security";

export const OPENAI_MODELS = ["gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"] as const;
export const REASONING_EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"] as const;
export const MODEL_ROUTE_KEYS = ["text_cleanup", "capture_title", "image_description", "document_summary", "audio_transcription", "assistant"] as const;

export type OpenAIModel = (typeof OPENAI_MODELS)[number];
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];
export type ModelRouteKey = (typeof MODEL_ROUTE_KEYS)[number];
export type ModelOverrides = Partial<Record<ModelRouteKey, OpenAIModel>>;
export type ModelRoutingConfig = {
  defaultModel: OpenAIModel;
  reasoningEffort: ReasoningEffort;
  overrides: ModelOverrides;
  updatedAt: string | null;
};

export const DEFAULT_MODEL_ROUTING: ModelRoutingConfig = {
  defaultModel: "gpt-5.6-luna",
  reasoningEffort: "medium",
  overrides: {},
  updatedAt: null,
};

export function isOpenAIModel(value: unknown): value is OpenAIModel {
  return typeof value === "string" && (OPENAI_MODELS as readonly string[]).includes(value);
}

export function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return typeof value === "string" && (REASONING_EFFORTS as readonly string[]).includes(value);
}

export async function getModelRouting(tenantId: string): Promise<ModelRoutingConfig> {
  const row = await database().prepare(
    "SELECT default_model, reasoning_effort, overrides_json, updated_at FROM ai_model_routing WHERE tenant_id = ? LIMIT 1",
  ).bind(tenantId).first<{ default_model: string; reasoning_effort: string; overrides_json: string; updated_at: string }>();
  if (!row) return DEFAULT_MODEL_ROUTING;
  let rawOverrides: Record<string, unknown> = {};
  try { rawOverrides = JSON.parse(row.overrides_json) as Record<string, unknown>; } catch { rawOverrides = {}; }
  const overrides: ModelOverrides = {};
  for (const key of MODEL_ROUTE_KEYS) if (isOpenAIModel(rawOverrides[key])) overrides[key] = rawOverrides[key];
  return {
    defaultModel: isOpenAIModel(row.default_model) ? row.default_model : DEFAULT_MODEL_ROUTING.defaultModel,
    reasoningEffort: isReasoningEffort(row.reasoning_effort) ? row.reasoning_effort : DEFAULT_MODEL_ROUTING.reasoningEffort,
    overrides,
    updatedAt: row.updated_at,
  };
}

export function resolveModel(config: ModelRoutingConfig, route: ModelRouteKey): OpenAIModel {
  return config.overrides[route] ?? config.defaultModel;
}
