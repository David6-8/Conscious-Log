import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../../lib/security";

type ImportRow = { title?: string; entry?: string; categories?: string[] };

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; rows?: ImportRow[] };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const rows = (Array.isArray(payload.rows) ? payload.rows : []).map((row) => ({
      title: String(row.title || "").trim().slice(0, 160), entry: String(row.entry || "").trim().slice(0, 100_000),
      categories: [...new Set((Array.isArray(row.categories) ? row.categories : []).map((item) => String(item).trim().replace(/^#/, "").slice(0, 40)).filter(Boolean))].slice(0, 20),
    })).filter((row) => row.title && row.entry).slice(0, 500);
    if (!rows.length) throw new ApiError(422, "IMPORT_EMPTY", "There are no valid rows to import.");
    const db = database(); const createdIds: string[] = []; const now = new Date().toISOString();
    for (let offset = 0; offset < rows.length; offset += 25) {
      const statements = [];
      for (const row of rows.slice(offset, offset + 25)) {
        const captureId = crypto.randomUUID(); createdIds.push(captureId);
        statements.push(db.prepare("INSERT INTO captures (id, tenant_id, owner_id, capture_type, title_raw, body_raw, state, classification, visibility, version, created_at, updated_at) VALUES (?, ?, ?, 'text', ?, ?, 'active', 'confidential', 'private', 1, ?, ?)").bind(captureId, context.tenantId, context.actorId, row.title, row.entry, now, now));
        statements.push(db.prepare("INSERT INTO capture_versions (id, tenant_id, capture_id, version_no, snapshot_json, changed_by, change_reason, created_at) VALUES (?, ?, ?, 1, ?, ?, 'bulk_import', ?)").bind(crypto.randomUUID(), context.tenantId, captureId, JSON.stringify({ captureType: "text", title: row.title, body: row.entry, categories: row.categories }), context.actorId, now));
        for (const category of row.categories) {
          statements.push(db.prepare("INSERT INTO capture_labels (id, tenant_id, capture_id, name, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), context.tenantId, captureId, category, now));
          statements.push(db.prepare("INSERT OR IGNORE INTO tenant_categories (id, tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, 'teal', ?, ?)").bind(crypto.randomUUID(), context.tenantId, category, now, now));
        }
      }
      await db.batch(statements);
    }
    const batchId = crypto.randomUUID();
    await writeAuditEvent({ context, action: "capture.bulk_imported", resourceType: "import_batch", resourceId: batchId, outcome: "success", metadata: { count: rows.length } });
    return Response.json({ imported: rows.length, captureIds: createdIds, batchId }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
