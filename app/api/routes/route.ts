import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";

const DESTINATIONS = ["Task", "Learning Card", "Content", "Memory"] as const;

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; captureId?: string; destination?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "route_approver"]);
    if (!payload.captureId) throw new ApiError(422, "VALIDATION_ERROR", "A source entry is required.");
    if (!DESTINATIONS.includes(payload.destination as (typeof DESTINATIONS)[number])) throw new ApiError(422, "VALIDATION_ERROR", "Choose one LifeTilo destination.");
    const db = database();
    const capture = await db.prepare(
      "SELECT id, title_raw, body_raw, version FROM captures WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL LIMIT 1",
    ).bind(payload.captureId, context.tenantId).first<{ id: string; title_raw: string | null; body_raw: string | null; version: number }>();
    if (!capture) throw new ApiError(404, "CAPTURE_NOT_FOUND", "The source entry is not available.");
    const existing = await db.prepare(
      "SELECT id, destination, status, approved_at FROM route_requests WHERE capture_id = ? AND tenant_id = ? LIMIT 1",
    ).bind(capture.id, context.tenantId).first<{ id: string; destination: string; status: string; approved_at: string }>();
    const destination = (existing?.destination || payload.destination) as (typeof DESTINATIONS)[number];
    const routedTitle = (capture.title_raw || "Untitled entry").slice(0, 160);
    const routedBody = destination === "Task" ? null : capture.body_raw;
    const routedNotes = destination === "Task" ? capture.body_raw : null;
    const media = await db.prepare(
      "SELECT id, filename, mime_type, kind FROM media_assets WHERE capture_id = ? AND tenant_id = ? AND state = 'ready' ORDER BY created_at ASC",
    ).bind(capture.id, context.tenantId).all<{ id: string; filename: string; mime_type: string; kind: string }>();
    const attachments = media.results.map((asset) => ({ id: asset.id, filename: asset.filename, mimeType: asset.mime_type, kind: asset.kind, destinationField: "attachments" }));
    if (existing) {
      let routedRecord = await db.prepare("SELECT id FROM routed_records WHERE capture_id = ? AND tenant_id = ? LIMIT 1")
        .bind(capture.id, context.tenantId).first<{ id: string }>();
      if (!routedRecord) {
        const routedId = crypto.randomUUID();
        await db.prepare(
          `INSERT INTO routed_records
            (id, tenant_id, capture_id, destination, title_raw, body_raw, notes_raw, status, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'created', ?, ?)`,
        ).bind(routedId, context.tenantId, capture.id, destination, routedTitle, routedBody, routedNotes, context.actorId, existing.approved_at).run();
        routedRecord = { id: routedId };
      }
      if (attachments.length) await db.batch(attachments.map((attachment) => db.prepare(
        `INSERT OR IGNORE INTO routed_record_attachments
          (id, tenant_id, routed_record_id, media_asset_id, destination_field, created_at) VALUES (?, ?, ?, ?, 'attachments', ?)`,
      ).bind(crypto.randomUUID(), context.tenantId, routedRecord.id, attachment.id, existing.approved_at)));
      return Response.json({ route: { ...existing, captureId: capture.id, title: routedTitle, body: routedBody, notes: routedNotes, attachments }, idempotentReplay: true });
    }
    const routeId = crypto.randomUUID();
    const approvedAt = new Date().toISOString();
    const routedId = crypto.randomUUID();
    const payloadHash = await sha256(JSON.stringify({ captureId: capture.id, version: capture.version, destination, title: routedTitle, body: routedBody, notes: routedNotes, attachmentIds: attachments.map((attachment) => attachment.id) }));
    await db.batch([
      db.prepare(
        `INSERT INTO route_requests
          (id, tenant_id, capture_id, destination, status, payload_version, payload_hash, approved_by, approved_at, created_at)
         VALUES (?, ?, ?, ?, 'approved', 1, ?, ?, ?, ?)`,
      ).bind(routeId, context.tenantId, capture.id, destination, payloadHash, context.actorId, approvedAt, approvedAt),
      db.prepare(
        `INSERT INTO routed_records
          (id, tenant_id, capture_id, destination, title_raw, body_raw, notes_raw, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'created', ?, ?)`,
      ).bind(routedId, context.tenantId, capture.id, destination, routedTitle, routedBody, routedNotes, context.actorId, approvedAt),
      ...attachments.map((attachment) => db.prepare(
        `INSERT INTO routed_record_attachments
          (id, tenant_id, routed_record_id, media_asset_id, destination_field, created_at) VALUES (?, ?, ?, ?, 'attachments', ?)`,
      ).bind(crypto.randomUUID(), context.tenantId, routedId, attachment.id, approvedAt)),
    ]);
    await writeAuditEvent({ context, action: "route.approved", resourceType: "route_request", resourceId: routeId, outcome: "success", metadata: { destination, sourceVersion: capture.version, fieldMapping: destination === "Task" ? "title_to_title,body_to_notes,media_to_attachments" : "title_to_title,body_to_body,media_to_attachments", attachmentCount: attachments.length } });
    return Response.json({ route: { id: routeId, captureId: capture.id, destination, status: "approved", approvedAt, payloadHash, routedRecordId: routedId, title: routedTitle, body: routedBody, notes: routedNotes, attachments } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
