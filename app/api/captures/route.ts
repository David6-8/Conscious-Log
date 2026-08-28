import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";
import { generateCaptureTitle, polishCaptureText } from "../../../lib/ai";

const CAPTURE_TYPES = ["text", "list", "image", "drawing", "audio", "check-in", "note", "checklist"] as const;

export async function POST(request: Request) {
  try {
    const payload = await request.json() as {
      tenantId?: string; captureType?: string; title?: string; body?: string;
      timezone?: string; observedAt?: string; energyScore?: number | null; emotions?: string[];
      hasAttachment?: boolean; labels?: string[]; flagIds?: string[];
      textEditReady?: boolean;
      visibility?: "private" | "shared" | "tenant"; collaboratorIds?: string[]; teamIds?: string[];
      checklistItems?: Array<{ id?: string; text?: string; checked?: boolean; position?: number }>;
    };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const captureType = payload.captureType?.trim() ?? "";
    const body = payload.body?.trim() ?? "";
    if (!CAPTURE_TYPES.includes(captureType as (typeof CAPTURE_TYPES)[number])) throw new ApiError(422, "VALIDATION_ERROR", "Choose a supported entry type.");
    const checklistItems = Array.isArray(payload.checklistItems)
      ? payload.checklistItems.map((item, position) => ({
          id: crypto.randomUUID(),
          text: typeof item.text === "string" ? item.text.trim().slice(0, 5_000) : "",
          checked: Boolean(item.checked),
          position,
        })).filter((item) => item.text).slice(0, 250)
      : [];
    const labels = Array.isArray(payload.labels)
      ? payload.labels.filter((item): item is string => typeof item === "string").map((item) => item.trim().replace(/^#/, "").slice(0, 40)).filter(Boolean).slice(0, 20)
      : [];
    const requestedFlagIds = Array.isArray(payload.flagIds)
      ? [...new Set(payload.flagIds.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))].slice(0, 30)
      : [];
    if (!body && !payload.hasAttachment && !checklistItems.length) throw new ApiError(422, "VALIDATION_ERROR", "Add text, a list item, or media before saving.");
    if (body.length > 100_000) throw new ApiError(422, "VALIDATION_ERROR", "Entry text exceeds 100,000 characters.");
    const scores = [payload.energyScore].filter((value): value is number => value !== null && value !== undefined);
    if (scores.some((value) => !Number.isInteger(value) || value < 0 || value > 10)) throw new ApiError(422, "VALIDATION_ERROR", "Check-in scores must be whole numbers from 0 through 10.");

    const db = database();
    const flagIds: string[] = [];
    for (const flagId of requestedFlagIds) {
      const flag = await db.prepare("SELECT id FROM tenant_flags WHERE id = ? AND tenant_id = ? AND active = 1 LIMIT 1")
        .bind(flagId, context.tenantId).first<{ id: string }>();
      if (flag) flagIds.push(flag.id);
    }
    const captureId = crypto.randomUUID();
    const now = new Date().toISOString();
    const classification = captureType === "check-in" ? "restricted" : "confidential";
    const requestedVisibility = ["private", "shared", "tenant"].includes(payload.visibility ?? "") ? payload.visibility as "private" | "shared" | "tenant" : "private";
    const collaboratorIds: string[] = [];
    const teamIds: string[] = [];
    if (requestedVisibility === "shared") {
      for (const userId of [...new Set(Array.isArray(payload.collaboratorIds) ? payload.collaboratorIds.filter((value): value is string => typeof value === "string") : [])].slice(0, 50)) {
        const member = await db.prepare("SELECT 1 AS found FROM memberships WHERE tenant_id = ? AND user_id = ? AND status = 'active' LIMIT 1").bind(context.tenantId, userId).first<{ found: number }>();
        if (member && userId !== context.actorId) collaboratorIds.push(userId);
      }
      for (const teamId of [...new Set(Array.isArray(payload.teamIds) ? payload.teamIds.filter((value): value is string => typeof value === "string") : [])].slice(0, 30)) {
        const team = await db.prepare("SELECT 1 AS found FROM teams WHERE tenant_id = ? AND id = ? LIMIT 1").bind(context.tenantId, teamId).first<{ found: number }>();
        if (team) teamIds.push(teamId);
      }
      if (!collaboratorIds.length && !teamIds.length) throw new ApiError(422, "SHARE_TARGET_REQUIRED", "Choose at least one person or team, or keep the entry private.");
    }
    const visibility = requestedVisibility;
    const textEditingRequired = ["text", "audio", "note"].includes(captureType) && Boolean(body);
    if (textEditingRequired && body.length > 20_000) throw new ApiError(422, "AI_EDIT_LIMIT", "AI editing supports entries up to 20,000 characters.");
    const polishResult = textEditingRequired && !payload.textEditReady ? await polishCaptureText({ tenantId: context.tenantId, body }) : null;
    if (polishResult && polishResult.status !== "succeeded") {
      await db.prepare(
        `INSERT INTO ai_call_logs
          (id, tenant_id, actor_id, capture_id, purpose, provider, model, status, input_chars, input_tokens, output_tokens, latency_ms, error_code, created_at)
         VALUES (?, ?, ?, NULL, 'text_cleanup', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), context.tenantId, context.actorId, polishResult.provider, polishResult.model, polishResult.status, polishResult.inputChars, polishResult.inputTokens, polishResult.outputTokens, polishResult.latencyMs, polishResult.errorCode, now).run();
      const needsSetup = polishResult.status === "configuration_required";
      throw new ApiError(needsSetup ? 503 : 502, needsSetup ? "AI_NOT_CONFIGURED" : "AI_EDIT_FAILED", needsSetup
        ? "AI editing needs setup. Your draft is still here and was not saved."
        : "AI could not edit the text. Your draft is still here and was not saved. Please try again.");
    }
    const recordedBody = polishResult?.text ?? body;
    const titleResult = await generateCaptureTitle({ tenantId: context.tenantId, body: recordedBody, captureType, userTitle: payload.title });
    const title = titleResult.title;
    const textEdited = Boolean(polishResult || (textEditingRequired && payload.textEditReady));
    const snapshot = JSON.stringify({ captureType, title, body: recordedBody, classification, visibility, collaboratorIds, teamIds, textEdited });
    const statements = [
      db.prepare(
        `INSERT INTO captures
          (id, tenant_id, owner_id, capture_type, title_raw, body_raw, state, classification, visibility, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, 1, ?, ?)`,
      ).bind(captureId, context.tenantId, context.actorId, captureType, title, recordedBody, classification, visibility, now, now),
      db.prepare(
        `INSERT INTO capture_versions
          (id, tenant_id, capture_id, version_no, snapshot_json, changed_by, change_reason, created_at)
         VALUES (?, ?, ?, 1, ?, ?, 'initial_capture', ?)`,
      ).bind(crypto.randomUUID(), context.tenantId, captureId, snapshot, context.actorId, now),
      db.prepare(
        `INSERT INTO ai_call_logs
          (id, tenant_id, actor_id, capture_id, purpose, provider, model, status, input_chars, input_tokens, output_tokens, latency_ms, error_code, created_at)
         VALUES (?, ?, ?, ?, 'capture_title', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(crypto.randomUUID(), context.tenantId, context.actorId, captureId, titleResult.provider, titleResult.model, titleResult.status, titleResult.inputChars, titleResult.inputTokens, titleResult.outputTokens, titleResult.latencyMs, titleResult.errorCode, now),
    ];

    if (polishResult) statements.push(
      db.prepare(
        `INSERT INTO ai_call_logs
          (id, tenant_id, actor_id, capture_id, purpose, provider, model, status, input_chars, input_tokens, output_tokens, latency_ms, error_code, created_at)
         VALUES (?, ?, ?, ?, 'text_cleanup', ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      ).bind(crypto.randomUUID(), context.tenantId, context.actorId, captureId, polishResult.provider, polishResult.model, polishResult.status, polishResult.inputChars, polishResult.inputTokens, polishResult.outputTokens, polishResult.latencyMs, now),
    );

    for (const item of checklistItems) {
      statements.push(
        db.prepare(
          `INSERT INTO checklist_items (id, tenant_id, capture_id, position, text_raw, checked, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).bind(item.id, context.tenantId, captureId, item.position, item.text, item.checked ? 1 : 0, now),
      );
    }

    for (const label of [...new Set(labels)]) {
      statements.push(
        db.prepare(
          `INSERT INTO capture_labels (id, tenant_id, capture_id, name, created_at) VALUES (?, ?, ?, ?, ?)`,
        ).bind(crypto.randomUUID(), context.tenantId, captureId, label, now),
      );
      statements.push(
        db.prepare("INSERT OR IGNORE INTO tenant_categories (id, tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, 'teal', ?, ?)")
          .bind(crypto.randomUUID(), context.tenantId, label, now, now),
      );
    }

    for (const flagId of flagIds) {
      statements.push(
        db.prepare("INSERT INTO capture_flags (id, tenant_id, capture_id, flag_id, created_at) VALUES (?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), context.tenantId, captureId, flagId, now),
      );
    }

    for (const userId of collaboratorIds) {
      statements.push(db.prepare(
        "INSERT INTO capture_collaborators (id, tenant_id, capture_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), context.tenantId, captureId, userId, now));
    }

    for (const teamId of teamIds) {
      statements.push(db.prepare(
        "INSERT INTO capture_teams (id, tenant_id, capture_id, team_id, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind(crypto.randomUUID(), context.tenantId, captureId, teamId, now));
    }

    if (captureType === "check-in") {
      const emotions = Array.isArray(payload.emotions) ? payload.emotions.filter((item) => typeof item === "string").slice(0, 20) : [];
      statements.push(
        db.prepare(
          `INSERT INTO conscious_checkins
            (id, tenant_id, owner_id, capture_id, mode, observed_at, timezone, energy_score, emotion_json, analysis_state, version, created_at)
           VALUES (?, ?, ?, ?, 'quick', ?, ?, ?, ?, 'excluded', 1, ?)`,
        ).bind(crypto.randomUUID(), context.tenantId, context.actorId, captureId, payload.observedAt ?? now, (payload.timezone ?? "UTC").slice(0, 64), payload.energyScore ?? null, JSON.stringify(emotions), now),
      );
    }

    await db.batch(statements);
    await writeAuditEvent({ context, action: "capture.created", resourceType: "capture", resourceId: captureId, outcome: "success", metadata: { captureType, classification, visibility, collaboratorCount: collaboratorIds.length, teamCount: teamIds.length, version: 1, titleSource: titleResult.source, titleModel: titleResult.model, textEdited, textEditorModel: polishResult?.model ?? (payload.textEditReady ? "preview-approved" : null), hasAttachment: Boolean(payload.hasAttachment), listItemCount: checklistItems.length, labelCount: labels.length, flagCount: flagIds.length } });
    return Response.json({ capture: { id: captureId, captureType, title, titleSource: titleResult.source, body: recordedBody, textEdited, state: "active", classification, visibility, collaboratorIds, teamIds, version: 1, createdAt: now } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
