import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";

type TeamPayload = { tenantId?: string; teamId?: string; name?: string; memberIds?: string[] };

async function validatedMemberIds(tenantId: string, values: unknown): Promise<string[]> {
  const requested = Array.isArray(values)
    ? [...new Set(values.filter((value): value is string => typeof value === "string"))].slice(0, 100)
    : [];
  const db = database();
  const valid: string[] = [];
  for (const userId of requested) {
    const row = await db.prepare(
      "SELECT 1 AS found FROM memberships WHERE tenant_id = ? AND user_id = ? AND status = 'active' LIMIT 1",
    ).bind(tenantId, userId).first<{ found: number }>();
    if (row) valid.push(userId);
  }
  return valid;
}

async function writeMembers(tenantId: string, teamId: string, memberIds: string[], now: string) {
  const db = database();
  const statements = [db.prepare("DELETE FROM team_members WHERE tenant_id = ? AND team_id = ?").bind(tenantId, teamId)];
  for (const userId of memberIds) {
    statements.push(db.prepare(
      "INSERT INTO team_members (id, tenant_id, team_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), tenantId, teamId, userId, now));
  }
  await db.batch(statements);
}

export async function POST(request: Request) {
  try {
    const payload = await request.json() as TeamPayload;
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "workspace_admin"]);
    const name = payload.name?.trim().slice(0, 80) ?? "";
    if (!name) throw new ApiError(422, "VALIDATION_ERROR", "Enter a team name.");
    const memberIds = await validatedMemberIds(context.tenantId, payload.memberIds);
    if (!memberIds.length) throw new ApiError(422, "VALIDATION_ERROR", "Choose at least one accepted member.");
    const db = database();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      await db.prepare(
        "INSERT INTO teams (id, tenant_id, name, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(id, context.tenantId, name, context.actorId, now, now).run();
    } catch {
      throw new ApiError(409, "TEAM_EXISTS", "A team with that name already exists.");
    }
    await writeMembers(context.tenantId, id, memberIds, now);
    await writeAuditEvent({ context, action: "team.created", resourceType: "team", resourceId: id, outcome: "success", metadata: { memberCount: memberIds.length } });
    return Response.json({ team: { id, name, memberIds, createdAt: now, updatedAt: now } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function PUT(request: Request) {
  try {
    const payload = await request.json() as TeamPayload;
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "workspace_admin"]);
    if (!payload.teamId) throw new ApiError(422, "VALIDATION_ERROR", "Choose a team.");
    const name = payload.name?.trim().slice(0, 80) ?? "";
    if (!name) throw new ApiError(422, "VALIDATION_ERROR", "Enter a team name.");
    const memberIds = await validatedMemberIds(context.tenantId, payload.memberIds);
    if (!memberIds.length) throw new ApiError(422, "VALIDATION_ERROR", "Choose at least one accepted member.");
    const db = database();
    const existing = await db.prepare("SELECT id FROM teams WHERE id = ? AND tenant_id = ? LIMIT 1")
      .bind(payload.teamId, context.tenantId).first<{ id: string }>();
    if (!existing) throw new ApiError(404, "TEAM_NOT_FOUND", "That team is no longer available.");
    const now = new Date().toISOString();
    try {
      await db.prepare("UPDATE teams SET name = ?, updated_at = ? WHERE id = ? AND tenant_id = ?")
        .bind(name, now, payload.teamId, context.tenantId).run();
    } catch {
      throw new ApiError(409, "TEAM_EXISTS", "A team with that name already exists.");
    }
    await writeMembers(context.tenantId, payload.teamId, memberIds, now);
    await writeAuditEvent({ context, action: "team.updated", resourceType: "team", resourceId: payload.teamId, outcome: "success", metadata: { memberCount: memberIds.length } });
    return Response.json({ team: { id: payload.teamId, name, memberIds, updatedAt: now } });
  } catch (error) {
    return apiFailure(error);
  }
}
