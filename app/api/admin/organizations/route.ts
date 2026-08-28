import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../../lib/security";

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; name?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner"]);
    const name = payload.name?.trim().replace(/\s+/g, " ").slice(0, 160) ?? "";
    if (name.length < 2) throw new ApiError(422, "VALIDATION_ERROR", "Enter an organization name.");
    const db = database();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.batch([
      db.prepare(
        "INSERT INTO tenants (id, name, status, region, retention_days, created_at) VALUES (?, ?, 'active', 'us', 365, ?)",
      ).bind(id, name, now),
      db.prepare(
        "INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at) VALUES (?, ?, ?, 'owner', 'active', ?)",
      ).bind(crypto.randomUUID(), id, context.actorId, now),
      db.prepare(
        "INSERT INTO consent_records (id, tenant_id, user_id, purpose_code, policy_version, status, created_at) VALUES (?, ?, ?, 'core_capture', '2026-08', 'accepted', ?)",
      ).bind(crypto.randomUUID(), id, context.actorId, now),
    ]);
    await writeAuditEvent({ context, action: "organization.created", resourceType: "tenant", resourceId: id, outcome: "success", metadata: { newTenantId: id } });
    return Response.json({ organization: { id, name, status: "active", region: "us", retention_days: 365, created_at: now, role: "owner", people_count: 1 } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
