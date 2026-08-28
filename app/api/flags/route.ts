import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";

const COLORS = ["violet", "mint", "rose", "amber", "sky", "sand"];

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; name?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const name = String(payload.name || "").trim().replace(/[|~]/g, "").slice(0, 40);
    if (!name) throw new ApiError(422, "VALIDATION_ERROR", "Enter a tag name.");
    const db = database();
    const existing = await db.prepare("SELECT id, name, color FROM tenant_flags WHERE tenant_id = ? AND lower(name) = lower(?) LIMIT 1")
      .bind(context.tenantId, name).first<{ id: string; name: string; color: string }>();
    const now = new Date().toISOString();
    if (existing) {
      await db.prepare("UPDATE tenant_flags SET active = 1, deleted_at = NULL WHERE id = ? AND tenant_id = ?").bind(existing.id, context.tenantId).run();
      return Response.json({ flag: { ...existing, active: true }, restored: true });
    }
    const count = await db.prepare("SELECT count(*) AS total FROM tenant_flags WHERE tenant_id = ?").bind(context.tenantId).first<{ total: number }>();
    const flag = { id: crypto.randomUUID(), name, color: COLORS[Number(count?.total || 0) % COLORS.length], active: true };
    await db.prepare("INSERT INTO tenant_flags (id, tenant_id, name, color, active, created_at, deleted_at) VALUES (?, ?, ?, ?, 1, ?, NULL)")
      .bind(flag.id, context.tenantId, flag.name, flag.color, now).run();
    await writeAuditEvent({ context, action: "flag.created", resourceType: "flag", resourceId: flag.id, outcome: "success", metadata: { name: flag.name } });
    return Response.json({ flag }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; flagId?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    if (!payload.flagId) throw new ApiError(422, "VALIDATION_ERROR", "Choose a tag to delete.");
    const now = new Date().toISOString();
    const result = await database().prepare("UPDATE tenant_flags SET active = 0, deleted_at = ? WHERE id = ? AND tenant_id = ? AND active = 1")
      .bind(now, payload.flagId, context.tenantId).run();
    if (!result.meta.changes) throw new ApiError(404, "FLAG_NOT_FOUND", "That tag is no longer active.");
    await writeAuditEvent({ context, action: "flag.deleted", resourceType: "flag", resourceId: payload.flagId, outcome: "success", metadata: { historicalAssignmentsPreserved: true } });
    return Response.json({ deleted: true, flagId: payload.flagId });
  } catch (error) {
    return apiFailure(error);
  }
}
