import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../../lib/security";
import { DEFAULT_MODEL_ROUTING, MODEL_ROUTE_KEYS, getModelRouting, isOpenAIModel, isReasoningEffort } from "../../../../lib/model-routing";

export async function GET(request: Request) {
  try {
    const tenantId = new URL(request.url).searchParams.get("tenantId");
    const context = await requireTenantContext(tenantId);
    authorize(context, ["owner", "workspace_admin"]);
    return Response.json({ routing: await getModelRouting(context.tenantId) });
  } catch (error) { return apiFailure(error); }
}

export async function PUT(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; defaultModel?: unknown; reasoningEffort?: unknown; overrides?: unknown };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "workspace_admin"]);
    if (!isOpenAIModel(payload.defaultModel)) throw new ApiError(422, "MODEL_NOT_ALLOWED", "Choose an available OpenAI model.");
    if (!isReasoningEffort(payload.reasoningEffort)) throw new ApiError(422, "REASONING_EFFORT_NOT_ALLOWED", "Choose an available reasoning level.");
    const rawOverrides = payload.overrides && typeof payload.overrides === "object" ? payload.overrides as Record<string, unknown> : {};
    const overrides: Record<string, string> = {};
    for (const key of MODEL_ROUTE_KEYS) {
      const value = rawOverrides[key];
      if (value === undefined || value === null || value === "inherit") continue;
      if (!isOpenAIModel(value)) throw new ApiError(422, "MODEL_NOT_ALLOWED", `Choose an available model for ${key}.`);
      overrides[key] = value;
    }
    const now = new Date().toISOString();
    await database().prepare(
      `INSERT INTO ai_model_routing (tenant_id, default_model, reasoning_effort, overrides_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET default_model = excluded.default_model, reasoning_effort = excluded.reasoning_effort,
       overrides_json = excluded.overrides_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    ).bind(context.tenantId, payload.defaultModel, payload.reasoningEffort, JSON.stringify(overrides), context.actorId, now).run();
    await writeAuditEvent({ context, action: "ai.model_routing.updated", resourceType: "ai_model_routing", resourceId: context.tenantId, outcome: "success", metadata: { defaultModel: payload.defaultModel, reasoningEffort: payload.reasoningEffort, overrideCount: Object.keys(overrides).length } });
    return Response.json({ routing: { ...DEFAULT_MODEL_ROUTING, defaultModel: payload.defaultModel, reasoningEffort: payload.reasoningEffort, overrides, updatedAt: now } });
  } catch (error) { return apiFailure(error); }
}
