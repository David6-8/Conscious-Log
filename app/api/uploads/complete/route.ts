import { env } from "cloudflare:workers";
import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../../lib/security";

export async function POST(request: Request) {
  try {
    if (!env.BUCKET) throw new ApiError(503, "STORAGE_UNAVAILABLE", "Private file storage is unavailable.");
    const payload = await request.json() as { tenantId?: string; assetId?: string; totalChunks?: number };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const totalChunks = Number(payload.totalChunks ?? 0);
    if (!payload.assetId || !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 101) throw new ApiError(422, "VALIDATION_ERROR", "This upload cannot be completed.");
    const db = database();
    const asset = await db.prepare(
      `SELECT id, capture_id, kind, object_key, mime_type, filename, size_bytes FROM media_assets
       WHERE id = ? AND tenant_id = ? AND owner_id = ? AND state = 'uploading' LIMIT 1`,
    ).bind(payload.assetId, context.tenantId, context.actorId).first<{ id: string; capture_id: string; kind: string; object_key: string; mime_type: string; filename: string; size_bytes: number }>();
    if (!asset) throw new ApiError(404, "UPLOAD_NOT_FOUND", "This upload is no longer available.");

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    for (let index = 0; index < totalChunks; index += 1) {
      const object = await env.BUCKET.get(`${asset.object_key}.part.${index}`);
      if (!object) throw new ApiError(409, "UPLOAD_INCOMPLETE", "One upload chunk is missing. Try the file again.");
      const bytes = new Uint8Array(await object.arrayBuffer());
      chunks.push(bytes);
      totalBytes += bytes.byteLength;
    }
    if (totalBytes !== asset.size_bytes) throw new ApiError(409, "UPLOAD_INCOMPLETE", "The uploaded file size did not match the original.");
    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    const digest = await crypto.subtle.digest("SHA-256", combined);
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    await env.BUCKET.put(asset.object_key, combined, { httpMetadata: { contentType: asset.mime_type }, customMetadata: { tenantId: context.tenantId, captureId: asset.capture_id, assetId: asset.id, kind: asset.kind } });
    await db.prepare("UPDATE media_assets SET sha256 = ?, state = 'ready' WHERE id = ? AND tenant_id = ?").bind(sha256, asset.id, context.tenantId).run();
    await Promise.all(Array.from({ length: totalChunks }, (_, index) => env.BUCKET.delete(`${asset.object_key}.part.${index}`)));
    await writeAuditEvent({ context, action: "media.uploaded", resourceType: "media_asset", resourceId: asset.id, outcome: "success", metadata: { captureId: asset.capture_id, kind: asset.kind, mimeType: asset.mime_type, sizeBytes: totalBytes, chunkCount: totalChunks } });
    return Response.json({ asset: { id: asset.id, captureId: asset.capture_id, kind: asset.kind, filename: asset.filename, mimeType: asset.mime_type, sizeBytes: totalBytes } });
  } catch (error) {
    return apiFailure(error);
  }
}
