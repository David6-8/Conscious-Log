import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";

export async function POST(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; name?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const name = cleanCategory(payload.name);
    if (!name) throw new ApiError(422, "VALIDATION_ERROR", "Enter a category name.");
    const db = database();
    const existing = await db.prepare("SELECT id, name, color FROM tenant_categories WHERE tenant_id = ? AND lower(name) = lower(?) LIMIT 1").bind(context.tenantId, name).first<{ id: string; name: string; color: string }>();
    if (existing) return Response.json({ category: existing, existing: true });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO tenant_categories (id, tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, 'teal', ?, ?)").bind(id, context.tenantId, name, now, now).run();
    await writeAuditEvent({ context, action: "category.created", resourceType: "category", resourceId: id, outcome: "success", metadata: { name } });
    return Response.json({ category: { id, name, color: "teal" } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; categoryId?: string; name?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const name = cleanCategory(payload.name);
    if (!payload.categoryId || !name) throw new ApiError(422, "VALIDATION_ERROR", "Choose a category and enter its new name.");
    const db = database();
    const category = await db.prepare("SELECT id, name FROM tenant_categories WHERE id = ? AND tenant_id = ? LIMIT 1").bind(payload.categoryId, context.tenantId).first<{ id: string; name: string }>();
    if (!category) throw new ApiError(404, "CATEGORY_NOT_FOUND", "That category is no longer available.");
    const duplicate = await db.prepare("SELECT id FROM tenant_categories WHERE tenant_id = ? AND lower(name) = lower(?) AND id <> ? LIMIT 1").bind(context.tenantId, name, category.id).first<{ id: string }>();
    if (duplicate) throw new ApiError(409, "CATEGORY_EXISTS", "A category with that name already exists.");
    const now = new Date().toISOString();
    await db.batch([
      db.prepare("UPDATE tenant_categories SET name = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(name, now, category.id, context.tenantId),
      db.prepare("UPDATE capture_labels SET name = ? WHERE tenant_id = ? AND name = ?").bind(name, context.tenantId, category.name),
    ]);
    await writeAuditEvent({ context, action: "category.renamed", resourceType: "category", resourceId: category.id, outcome: "success", metadata: { previousName: category.name, name } });
    return Response.json({ category: { id: category.id, name, color: "teal" }, previousName: category.name });
  } catch (error) {
    return apiFailure(error);
  }
}

function cleanCategory(value?: string) {
  return (value || "").trim().replace(/^#/, "").replace(/\s+/g, " ").slice(0, 40);
}
