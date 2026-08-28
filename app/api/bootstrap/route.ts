import { env } from "cloudflare:workers";
import { apiFailure, authorize, database, requireTenantContext } from "../../../lib/security";
import { DEFAULT_MODEL_ROUTING, getModelRouting } from "../../../lib/model-routing";

type RuntimeEnv = typeof env & { OPENAI_API_KEY?: string };

export async function GET(request: Request) {
  try {
    const tenantId = new URL(request.url).searchParams.get("tenantId");
    const context = await requireTenantContext(tenantId);
    const db = database();
    const captures = await db.prepare(
      `SELECT c.id, c.capture_type, c.title_raw, c.body_raw, c.state, c.classification,
              c.visibility, c.version, c.created_at, c.updated_at, c.pinned_at, c.background_key, c.reminder_at, c.reminder_location, c.archived_at,
              r.destination, r.status AS route_status,
              (SELECT group_concat(cl.name, '|') FROM capture_labels cl WHERE cl.capture_id = c.id AND cl.tenant_id = c.tenant_id) AS labels_raw,
              (SELECT coalesce(json_group_array(json_object('id', tf.id, 'name', tf.name, 'color', tf.color, 'active', tf.active)), '[]')
                 FROM capture_flags cf JOIN tenant_flags tf ON tf.id = cf.flag_id AND tf.tenant_id = cf.tenant_id
                WHERE cf.capture_id = c.id AND cf.tenant_id = c.tenant_id) AS flags_json,
              (SELECT ma.id FROM media_assets ma WHERE ma.capture_id = c.id AND ma.tenant_id = c.tenant_id AND ma.state = 'ready' ORDER BY ma.created_at ASC LIMIT 1) AS media_id,
              (SELECT ma.kind FROM media_assets ma WHERE ma.capture_id = c.id AND ma.tenant_id = c.tenant_id AND ma.state = 'ready' ORDER BY ma.created_at ASC LIMIT 1) AS media_kind,
              (SELECT ma.filename FROM media_assets ma WHERE ma.capture_id = c.id AND ma.tenant_id = c.tenant_id AND ma.state = 'ready' ORDER BY ma.created_at ASC LIMIT 1) AS media_filename,
              (SELECT ma.analysis_state FROM media_assets ma WHERE ma.capture_id = c.id AND ma.tenant_id = c.tenant_id AND ma.state = 'ready' ORDER BY ma.created_at ASC LIMIT 1) AS media_analysis_state,
              (SELECT ma.analysis_error_code FROM media_assets ma WHERE ma.capture_id = c.id AND ma.tenant_id = c.tenant_id AND ma.state = 'ready' ORDER BY ma.created_at ASC LIMIT 1) AS media_analysis_error_code,
              (SELECT group_concat(ci.checked, '|') FROM checklist_items ci WHERE ci.capture_id = c.id AND ci.tenant_id = c.tenant_id ORDER BY ci.position ASC) AS list_checked_raw
              ,(SELECT group_concat(cc.user_id, '|') FROM capture_collaborators cc WHERE cc.capture_id = c.id AND cc.tenant_id = c.tenant_id) AS collaborator_ids_raw,
              (SELECT group_concat(ct.team_id, '|') FROM capture_teams ct WHERE ct.capture_id = c.id AND ct.tenant_id = c.tenant_id) AS team_ids_raw
       FROM captures c
       LEFT JOIN route_requests r ON r.capture_id = c.id AND r.tenant_id = c.tenant_id
       WHERE c.tenant_id = ? AND c.deleted_at IS NULL AND (
         c.owner_id = ? OR c.visibility = 'tenant'
         OR EXISTS (SELECT 1 FROM capture_collaborators cc WHERE cc.capture_id = c.id AND cc.tenant_id = c.tenant_id AND cc.user_id = ?)
         OR EXISTS (
           SELECT 1 FROM capture_teams ct JOIN team_members tm ON tm.team_id = ct.team_id AND tm.tenant_id = ct.tenant_id
           WHERE ct.capture_id = c.id AND ct.tenant_id = c.tenant_id AND tm.user_id = ?
         )
       )
       ORDER BY CASE WHEN c.pinned_at IS NULL THEN 1 ELSE 0 END, c.pinned_at DESC, c.created_at DESC LIMIT 100`,
    ).bind(context.tenantId, context.actorId, context.actorId, context.actorId).all();

    const organizations = await db.prepare(
      `SELECT t.id, t.name, t.status, t.region, t.retention_days, t.created_at, m.role,
              (SELECT count(*) FROM memberships members WHERE members.tenant_id = t.id AND members.status = 'active') AS people_count
       FROM memberships m JOIN tenants t ON t.id = m.tenant_id
       WHERE m.user_id = ? AND m.status = 'active' ORDER BY t.created_at ASC`,
    ).bind(context.actorId).all();
    const categories = await db.prepare("SELECT id, name, color FROM tenant_categories WHERE tenant_id = ? ORDER BY lower(name) ASC").bind(context.tenantId).all();
    const flags = await db.prepare("SELECT id, name, color, active FROM tenant_flags WHERE tenant_id = ? AND active = 1 ORDER BY lower(name) ASC").bind(context.tenantId).all();
    const teamResult = await db.prepare(
      `SELECT t.id, t.name, t.created_at, t.updated_at,
              (SELECT group_concat(tm.user_id, '|') FROM team_members tm WHERE tm.team_id = t.id AND tm.tenant_id = t.tenant_id) AS member_ids_raw
       FROM teams t WHERE t.tenant_id = ? ORDER BY lower(t.name) ASC`,
    ).bind(context.tenantId).all();

    const activeMemberResult = await db.prepare(
      `SELECT u.id AS user_id, u.display_name, u.email, m.role,
              CASE WHEN m.role = 'owner' THEN 'active' ELSE 'accepted' END AS status,
              m.created_at, i.id AS invitation_id, i.created_at AS invited_at,
              i.expires_at, i.accepted_at, coalesce(i.resend_count, 0) AS resend_count
       FROM memberships m JOIN users u ON u.id = m.user_id
       LEFT JOIN invitations i ON i.tenant_id = m.tenant_id AND i.email = u.email
       WHERE m.tenant_id = ? AND m.status = 'active' ORDER BY m.created_at ASC`,
    ).bind(context.tenantId).all();
    let members: unknown[] = activeMemberResult.results;
    let aiCalls: unknown[] = [];
    let auditEvents: unknown[] = [];
    let modelRouting = DEFAULT_MODEL_ROUTING;
    if (["owner", "workspace_admin", "privacy_admin", "security_auditor"].includes(context.role)) {
      authorize(context, ["owner", "workspace_admin", "privacy_admin", "security_auditor"]);
      const invitationResult = await db.prepare(
        `SELECT '' AS user_id, substr(email, 1, instr(email, '@') - 1) AS display_name, email, role,
                CASE WHEN expires_at <= ? THEN 'expired' ELSE 'pending' END AS status,
                created_at, id AS invitation_id, created_at AS invited_at, expires_at, accepted_at, resend_count
         FROM invitations i
         WHERE tenant_id = ? AND status = 'pending'
           AND NOT EXISTS (
             SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
             WHERE m.tenant_id = i.tenant_id AND u.email = i.email AND m.status = 'active'
           )
         ORDER BY created_at ASC`,
      ).bind(new Date().toISOString(), context.tenantId).all();
      members = [...activeMemberResult.results, ...invitationResult.results];
      const aiResult = await db.prepare(
        `SELECT id, purpose, provider, model, status, input_chars, input_tokens, output_tokens, latency_ms, error_code, created_at
         FROM ai_call_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100`,
      ).bind(context.tenantId).all();
      aiCalls = aiResult.results;
      const auditResult = await db.prepare(
        `SELECT id, action, resource_type, outcome, reason_code, metadata_redacted, occurred_at
         FROM audit_events WHERE tenant_id = ? ORDER BY occurred_at DESC, id DESC LIMIT 100`,
      ).bind(context.tenantId).all();
      auditEvents = auditResult.results;
      if (["owner", "workspace_admin"].includes(context.role)) modelRouting = await getModelRouting(context.tenantId);
    }

    return Response.json({
      session: {
        user: { id: context.actorId, displayName: context.displayName, email: context.email },
        tenant: { id: context.tenantId, name: context.tenantName },
        role: context.role,
      },
      captures: captures.results,
      categories: categories.results,
      flags: flags.results,
      teams: teamResult.results,
      members,
      capabilities: { mediaAnalysisConfigured: Boolean((env as RuntimeEnv).OPENAI_API_KEY?.trim()) },
      admin: { organizations: organizations.results, aiCalls, auditEvents, modelRouting },
    });
  } catch (error) {
    return apiFailure(error);
  }
}
