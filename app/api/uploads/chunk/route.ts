import { env } from "cloudflare:workers";
import { ApiError, apiFailure, authorize, database, requireTenantContext } from "../../../../lib/security";

export async function POST(request: Request) {
  try {
    if (!env.BUCKET) throw new ApiError(503, "STORAGE_UNAVAILABLE", "Private file storage is unavailable.");
    const url = new URL(request.url);
    const context = await requireTenantContext(url.searchParams.get("tenantId"));
    authorize(context, ["owner", "collaborator_editor"]);
    const assetId = url.searchParams.get("assetId") ?? "";
    const index = Number(url.searchParams.get("index"));
    if (!assetId || !Number.isInteger(index) || index < 0 || index > 100) throw new ApiError(422, "VALIDATION_ERROR", "This upload chunk is invalid.");
    const asset = await database().prepare(
      "SELECT object_key FROM media_assets WHERE id = ? AND tenant_id = ? AND owner_id = ? AND state = 'uploading' LIMIT 1",
    ).bind(assetId, context.tenantId, context.actorId).first<{ object_key: string }>();
    if (!asset) throw new ApiError(404, "UPLOAD_NOT_FOUND", "This upload is no longer available.");
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 750_000) throw new ApiError(413, "CHUNK_TOO_LARGE", "The upload chunk is too large.");
    await env.BUCKET.put(`${asset.object_key}.part.${index}`, bytes, { customMetadata: { assetId, index: String(index) } });
    return Response.json({ chunk: { index, sizeBytes: bytes.byteLength } });
  } catch (error) {
    return apiFailure(error);
  }
}
