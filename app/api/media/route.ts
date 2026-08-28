import { env } from "cloudflare:workers";
import { ApiError, apiFailure, database, requireTenantContext } from "../../../lib/security";

export async function GET(request: Request) {
  try {
    if (!env.BUCKET) throw new ApiError(503, "STORAGE_UNAVAILABLE", "Private file storage is unavailable.");
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const context = await requireTenantContext(url.searchParams.get("tenantId"));
    if (!id) throw new ApiError(422, "VALIDATION_ERROR", "A media asset is required.");
    const asset = await database().prepare(
      `SELECT ma.object_key, ma.mime_type, ma.filename, ma.size_bytes
       FROM media_assets ma JOIN captures c ON c.id = ma.capture_id AND c.tenant_id = ma.tenant_id
       WHERE ma.id = ? AND ma.tenant_id = ? AND ma.state = 'ready' AND c.deleted_at IS NULL
         AND (c.owner_id = ? OR c.visibility = 'tenant') LIMIT 1`,
    ).bind(id, context.tenantId, context.actorId).first<{ object_key: string; mime_type: string; filename: string; size_bytes: number }>();
    if (!asset) throw new ApiError(404, "MEDIA_NOT_FOUND", "That media asset is not available.");
    const object = await env.BUCKET.get(asset.object_key);
    if (!object) throw new ApiError(404, "MEDIA_NOT_FOUND", "That media asset is not available.");
    return new Response(object.body, {
      headers: {
        "cache-control": "private, max-age=300",
        "content-disposition": `inline; filename="${asset.filename.replace(/["\\]/g, "")}"`,
        "content-length": String(asset.size_bytes),
        "content-type": asset.mime_type,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return apiFailure(error);
  }
}
