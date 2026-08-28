import { ApiError, ROLES, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; email?: string; role?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "workspace_admin"]);
    const email = payload.email?.trim().toLowerCase() ?? "";
    const role = payload.role?.trim() ?? "";
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError(422, "VALIDATION_ERROR", "Enter a valid email address.");
    if (!ROLES.includes(role as (typeof ROLES)[number]) || ["owner", "service_account"].includes(role)) throw new ApiError(422, "VALIDATION_ERROR", "Choose an assignable workspace role.");
    const db = database();
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await db.prepare(
      `INSERT INTO invitations (id, tenant_id, email, role, status, invited_by, created_at, expires_at, accepted_at, resend_count)
       VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, NULL, 0)
       ON CONFLICT(tenant_id, email) DO UPDATE SET id = excluded.id, role = excluded.role, status = 'pending', invited_by = excluded.invited_by, created_at = excluded.created_at, expires_at = excluded.expires_at, accepted_at = NULL`,
    ).bind(id, context.tenantId, email, role, context.actorId, createdAt, expiresAt).run();
    await writeAuditEvent({ context, action: "membership.invited", resourceType: "invitation", resourceId: id, outcome: "success", metadata: { role } });
    return Response.json({ invitation: { id, email, role, status: "pending", invitedAt: createdAt, expiresAt, acceptedAt: null, resendCount: 0 } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; invitationId?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "workspace_admin"]);
    if (!payload.invitationId) throw new ApiError(422, "VALIDATION_ERROR", "Choose an invitation to resend.");
    const db = database();
    const invitation = await db.prepare(
      `SELECT id, email, role, status, resend_count
       FROM invitations WHERE id = ? AND tenant_id = ? LIMIT 1`,
    ).bind(payload.invitationId, context.tenantId).first<{ id: string; email: string; role: string; status: string; resend_count: number }>();
    if (!invitation) throw new ApiError(404, "INVITATION_NOT_FOUND", "That invitation is no longer available.");
    if (invitation.status === "accepted") throw new ApiError(409, "INVITATION_ACCEPTED", "This person has already accepted the invitation.");
    const invitedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const resendCount = Number(invitation.resend_count ?? 0) + 1;
    await db.prepare(
      `UPDATE invitations
       SET status = 'pending', invited_by = ?, created_at = ?, expires_at = ?, resend_count = ?
       WHERE id = ? AND tenant_id = ?`,
    ).bind(context.actorId, invitedAt, expiresAt, resendCount, invitation.id, context.tenantId).run();
    await writeAuditEvent({ context, action: "membership.invitation_resent", resourceType: "invitation", resourceId: invitation.id, outcome: "success", metadata: { role: invitation.role, resendCount } });
    return Response.json({ invitation: { ...invitation, status: "pending", invitedAt, expiresAt, acceptedAt: null, resendCount } });
  } catch (error) {
    return apiFailure(error);
  }
}
