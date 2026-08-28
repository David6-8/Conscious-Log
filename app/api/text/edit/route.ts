import { ApiError, apiFailure, authorize, database, requireTenantContext } from "../../../../lib/security";
import { polishCaptureText } from "../../../../lib/ai";

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; body?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const body = payload.body?.trim() ?? "";
    if (!body) throw new ApiError(422, "VALIDATION_ERROR", "Add text before asking AI to edit it.");
    if (body.length > 20_000) throw new ApiError(422, "AI_EDIT_LIMIT", "AI editing supports entries up to 20,000 characters.");
    const result = await polishCaptureText({ tenantId: context.tenantId, body });
    const now = new Date().toISOString();
    await database().prepare(
      `INSERT INTO ai_call_logs
        (id, tenant_id, actor_id, capture_id, purpose, provider, model, status, input_chars, input_tokens, output_tokens, latency_ms, error_code, created_at)
       VALUES (?, ?, ?, NULL, 'text_cleanup_preview', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), context.tenantId, context.actorId, result.provider, result.model, result.status, result.inputChars, result.inputTokens, result.outputTokens, result.latencyMs, result.errorCode, now).run();
    if (result.status !== "succeeded") {
      if (result.errorCode === "AI_CREDITS_EXHAUSTED") throw new ApiError(402, result.errorCode, "OpenAI API credits are exhausted. Your text is still here and has not been saved.");
      if (result.status === "configuration_required") throw new ApiError(503, "AI_NOT_CONFIGURED", "AI editing needs setup. Your text is still here and has not been saved.");
      throw new ApiError(502, result.errorCode || "AI_EDIT_FAILED", "AI could not edit the text. Your text is still here and has not been saved.");
    }
    return Response.json({ edit: { text: result.text, model: result.model } });
  } catch (error) {
    return apiFailure(error);
  }
}
