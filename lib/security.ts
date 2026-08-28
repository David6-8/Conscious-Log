import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../app/chatgpt-auth";

export const ROLES = [
  "owner", "collaborator_editor", "collaborator_viewer", "route_approver",
  "workspace_admin", "privacy_admin", "security_auditor", "support_engineer", "service_account",
] as const;

export type Role = (typeof ROLES)[number];

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export function database(): D1Database {
  if (!env.DB) throw new ApiError(503, "DATABASE_UNAVAILABLE", "The workspace database is unavailable.");
  return env.DB;
}

export type TenantContext = {
  actorId: string; displayName: string; email: string; tenantId: string; tenantName: string; role: Role;
};

export async function requireTenantContext(requestedTenantId?: string | null): Promise<TenantContext> {
  const identity = await getChatGPTUser();
  if (!identity) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in is required.");
  const db = database();
  const email = identity.email.trim().toLowerCase();
  let user = await db.prepare(
    "SELECT id, email, display_name FROM users WHERE email = ? AND status = 'active' LIMIT 1",
  ).bind(email).first<{ id: string; email: string; display_name: string }>();

  if (!user) {
    const userId = crypto.randomUUID();
    await db.prepare(
      "INSERT INTO users (id, email, display_name, status, created_at) VALUES (?, ?, ?, 'active', ?)",
    ).bind(userId, email, identity.displayName.slice(0, 160), new Date().toISOString()).run();
    user = { id: userId, email, display_name: identity.displayName };
  }

  const pendingInvitations = await db.prepare(
    `SELECT id, tenant_id, role
     FROM invitations
     WHERE email = ? AND status = 'pending' AND expires_at > ?
     ORDER BY created_at ASC`,
  ).bind(email, new Date().toISOString()).all<{ id: string; tenant_id: string; role: Role }>();

  if (pendingInvitations.results.length) {
    const acceptedAt = new Date().toISOString();
    const statements = pendingInvitations.results.flatMap((invitation) => [
      db.prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at)
         VALUES (?, ?, ?, ?, 'active', ?)
         ON CONFLICT(tenant_id, user_id) DO UPDATE SET role = excluded.role, status = 'active'`,
      ).bind(crypto.randomUUID(), invitation.tenant_id, user.id, invitation.role, acceptedAt),
      db.prepare(
        "UPDATE invitations SET status = 'accepted', accepted_at = ? WHERE id = ? AND tenant_id = ?",
      ).bind(acceptedAt, invitation.id, invitation.tenant_id),
      db.prepare(
        `INSERT INTO consent_records (id, tenant_id, user_id, purpose_code, policy_version, status, created_at)
         SELECT ?, ?, ?, 'core_capture', '2026-08', 'accepted', ?
         WHERE NOT EXISTS (
           SELECT 1 FROM consent_records WHERE tenant_id = ? AND user_id = ? AND purpose_code = 'core_capture' AND status = 'accepted'
         )`,
      ).bind(crypto.randomUUID(), invitation.tenant_id, user.id, acceptedAt, invitation.tenant_id, user.id),
    ]);
    await db.batch(statements);
    for (const invitation of pendingInvitations.results) {
      await writeAuditEvent({
        context: {
          actorId: user.id, displayName: user.display_name, email: user.email,
          tenantId: invitation.tenant_id, tenantName: "Invited workspace", role: invitation.role,
        },
        action: "membership.invitation_accepted",
        resourceType: "invitation",
        resourceId: invitation.id,
        outcome: "success",
        metadata: { acceptedByMatchingEmail: true },
      });
    }
  }

  const membershipQuery = requestedTenantId
    ? db.prepare(
        `SELECT m.tenant_id, m.role, t.name AS tenant_name
         FROM memberships m JOIN tenants t ON t.id = m.tenant_id
         WHERE m.user_id = ? AND m.tenant_id = ? AND m.status = 'active' AND t.status = 'active' LIMIT 1`,
      ).bind(user.id, requestedTenantId)
    : db.prepare(
        `SELECT m.tenant_id, m.role, t.name AS tenant_name
         FROM memberships m JOIN tenants t ON t.id = m.tenant_id
         WHERE m.user_id = ? AND m.status = 'active' AND t.status = 'active'
         ORDER BY m.created_at ASC LIMIT 1`,
      ).bind(user.id);
  let membership = await membershipQuery.first<{ tenant_id: string; tenant_name: string; role: Role }>();

  if (!membership && !requestedTenantId) {
    const tenantId = crypto.randomUUID();
    const now = new Date().toISOString();
    const tenantName = `${identity.displayName.split(" ")[0] || "My"}'s workspace`.slice(0, 160);
    await db.batch([
      db.prepare(
        "INSERT INTO tenants (id, name, status, region, retention_days, created_at) VALUES (?, ?, 'active', 'us', 365, ?)",
      ).bind(tenantId, tenantName, now),
      db.prepare(
        "INSERT INTO memberships (id, tenant_id, user_id, role, status, created_at) VALUES (?, ?, ?, 'owner', 'active', ?)",
      ).bind(crypto.randomUUID(), tenantId, user.id, now),
      db.prepare(
        "INSERT INTO consent_records (id, tenant_id, user_id, purpose_code, policy_version, status, created_at) VALUES (?, ?, ?, 'core_capture', '2026-08', 'accepted', ?)",
      ).bind(crypto.randomUUID(), tenantId, user.id, now),
    ]);
    membership = { tenant_id: tenantId, tenant_name: tenantName, role: "owner" };
  }

  if (!membership) throw new ApiError(404, "TENANT_NOT_FOUND", "That workspace is not available.");
  return { actorId: user.id, displayName: user.display_name, email: user.email, tenantId: membership.tenant_id, tenantName: membership.tenant_name, role: membership.role };
}

export function authorize(context: TenantContext, allowed: Role[]) {
  if (!allowed.includes(context.role)) throw new ApiError(403, "FORBIDDEN", "Your workspace role does not permit this action.");
}

export function apiFailure(error: unknown): Response {
  if (error instanceof ApiError) return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  const requestId = crypto.randomUUID();
  console.error("Conscious Log API failure", { requestId, error: error instanceof Error ? error.message : "unknown" });
  return Response.json({ error: { code: "INTERNAL_ERROR", message: "The request could not be completed.", requestId } }, { status: 500 });
}

export async function writeAuditEvent(input: {
  context: TenantContext; action: string; resourceType: string; resourceId: string;
  outcome: "success" | "denied" | "failed" | "partial"; requestId?: string;
  reasonCode?: string; metadata?: Record<string, string | number | boolean | null>;
}) {
  const db = database();
  const previous = await db.prepare(
    "SELECT entry_hash FROM audit_events WHERE tenant_id = ? ORDER BY occurred_at DESC, id DESC LIMIT 1",
  ).bind(input.context.tenantId).first<{ entry_hash: string }>();
  const id = crypto.randomUUID();
  const occurredAt = new Date().toISOString();
  const requestId = input.requestId ?? crypto.randomUUID();
  const metadata = JSON.stringify(input.metadata ?? {});
  const previousHash = previous?.entry_hash ?? "GENESIS";
  const entryHash = await sha256([previousHash, id, occurredAt, input.context.tenantId, input.context.actorId, input.action, input.resourceType, input.resourceId, input.outcome, requestId, input.reasonCode ?? "", metadata].join("|"));
  await db.prepare(
    `INSERT INTO audit_events
      (id, tenant_id, actor_id, action, resource_type, resource_id, outcome, request_id, reason_code, metadata_redacted, previous_hash, entry_hash, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(id, input.context.tenantId, input.context.actorId, input.action, input.resourceType, input.resourceId, input.outcome, requestId, input.reasonCode ?? null, metadata, previousHash, entryHash, occurredAt).run();
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
