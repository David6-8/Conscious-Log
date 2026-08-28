import { env } from "cloudflare:workers";
import { ApiError, apiFailure, authorize, database, requireTenantContext } from "../../../../lib/security";
import { isSupportedUpload, normalizeMimeType, sanitizeUploadFilename, uploadMaximumBytes, type UploadKind } from "../../../../lib/uploads";

export async function POST(request: Request) {
  try {
    if (!env.BUCKET) throw new ApiError(503, "STORAGE_UNAVAILABLE", "Private file storage is unavailable.");
    const payload = await request.json() as { tenantId?: string; captureId?: string; kind?: string; filename?: string; mimeType?: string; sizeBytes?: number };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const captureId = payload.captureId?.trim() ?? "";
    const kind = payload.kind?.trim() ?? "";
    const mimeType = normalizeMimeType(payload.mimeType ?? "");
    const sizeBytes = Number(payload.sizeBytes ?? 0);
    if (!captureId) throw new ApiError(422, "VALIDATION_ERROR", "A capture is required for this upload.");
    if (!isSupportedUpload(kind, mimeType)) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "That file format is not supported.");
    if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) throw new ApiError(422, "VALIDATION_ERROR", "The selected file is empty.");
    if (sizeBytes > uploadMaximumBytes(kind as UploadKind)) throw new ApiError(413, "FILE_TOO_LARGE", `This ${kind} exceeds the upload limit.`);

    const db = database();
    const capture = await db.prepare("SELECT id FROM captures WHERE id = ? AND tenant_id = ? AND owner_id = ? AND deleted_at IS NULL LIMIT 1")
      .bind(captureId, context.tenantId, context.actorId).first<{ id: string }>();
    if (!capture) throw new ApiError(404, "CAPTURE_NOT_FOUND", "That capture is not available for upload.");

    const assetId = crypto.randomUUID();
    const filename = sanitizeUploadFilename(payload.filename || `${kind}-capture`);
    const objectKey = `${context.tenantId}/${captureId}/${assetId}-${filename}`;
    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO media_assets
        (id, tenant_id, capture_id, owner_id, kind, object_key, mime_type, filename, size_bytes, sha256, state, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'uploading', ?)`,
    ).bind(assetId, context.tenantId, captureId, context.actorId, kind, objectKey, mimeType, filename, sizeBytes, now).run();
    return Response.json({ upload: { assetId, chunkSize: 700_000 } }, { status: 201 });
  } catch (error) {
    return apiFailure(error);
  }
}
