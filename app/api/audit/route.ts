import { apiFailure, authorize, database, requireTenantContext } from "../../../lib/security";

export async function GET(request: Request) {
  try {
    const tenantId = new URL(request.url).searchParams.get("tenantId");
    const context = await requireTenantContext(tenantId);
    authorize(context, ["owner", "workspace_admin", "privacy_admin", "security_auditor"]);
    const events = await database().prepare(
      `SELECT id, actor_id, action, resource_type, resource_id, outcome, request_id,
              reason_code, metadata_redacted, previous_hash, entry_hash, occurred_at
       FROM audit_events WHERE tenant_id = ? ORDER BY occurred_at DESC, id DESC LIMIT 100`,
    ).bind(context.tenantId).all();
    return Response.json({ events: events.results });
  } catch (error) {
    return apiFailure(error);
  }
}
