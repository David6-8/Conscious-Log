import { env } from "cloudflare:workers";
import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../lib/security";

const KINDS = ["image", "drawing", "audio", "file"] as const;
const MIME_TYPES: Record<(typeof KINDS)[number], Set<string>> = {
  image: new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]),
  drawing: new Set(["image/png"]),
  audio: new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav"]),
  file: new Set([
    "application/pdf", "text/plain", "text/markdown", "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]),
};

export async function POST(request: Request) {
  let uploadedKey = "";
  try {
    if (!env.BUCKET) throw new ApiError(503, "STORAGE_UNAVAILABLE", "Private file storage is unavailable.");
    const form = await request.formData();
    const tenantId = String(form.get("tenantId") ?? "");
    const captureId = String(form.get("captureId") ?? "");
    const kind = String(form.get("kind") ?? "") as (typeof KINDS)[number];
    const file = form.get("file");
    const context = await requireTenantContext(tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    if (!captureId) throw new ApiError(422, "VALIDATION_ERROR", "A capture is required for this upload.");
    if (!KINDS.includes(kind)) throw new ApiError(422, "VALIDATION_ERROR", "Choose a supported media type.");
    if (!(file instanceof File)) throw new ApiError(422, "VALIDATION_ERROR", "Choose a file to upload.");
    if (!file.size) throw new ApiError(422, "VALIDATION_ERROR", "The selected file is empty.");
    const maximumBytes = kind === "audio" ? 25_000_000 : 20_000_000;
    if (file.size > maximumBytes) throw new ApiError(413, "FILE_TOO_LARGE", `This ${kind} exceeds the ${maximumBytes / 1_000_000} MB limit.`);
    const mimeType = (file.type || "application/octet-stream").toLowerCase().split(";")[0];
    if (!MIME_TYPES[kind].has(mimeType)) throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "That file format is not supported for this capture type.");

    const db = database();
    const capture = await db.prepare(
      "SELECT id FROM captures WHERE id = ? AND tenant_id = ? AND owner_id = ? AND deleted_at IS NULL LIMIT 1",
    ).bind(captureId, context.tenantId, context.actorId).first<{ id: string }>();
    if (!capture) throw new ApiError(404, "CAPTURE_NOT_FOUND", "That capture is not available for upload.");

    const bytes = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const assetId = crypto.randomUUID();
    const filename = sanitizeFilename(file.name || `${kind}-capture`);
    uploadedKey = `${context.tenantId}/${captureId}/${assetId}-${filename}`;
    await env.BUCKET.put(uploadedKey, bytes, {
      httpMetadata: { contentType: mimeType },
      customMetadata: { tenantId: context.tenantId, captureId, assetId, kind },
    });

    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO media_assets
        (id, tenant_id, capture_id, owner_id, kind, object_key, mime_type, filename, size_bytes, sha256, state, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?)`,
    ).bind(assetId, context.tenantId, captureId, context.actorId, kind, uploadedKey, mimeType, filename, file.size, sha256, now).run();
    await writeAuditEvent({ context, action: "media.uploaded", resourceType: "media_asset", resourceId: assetId, outcome: "success", metadata: { captureId, kind, mimeType, sizeBytes: file.size } });
    return Response.json({ asset: { id: assetId, captureId, kind, filename, mimeType, sizeBytes: file.size, createdAt: now } }, { status: 201 });
  } catch (error) {
    if (uploadedKey && env.BUCKET) await env.BUCKET.delete(uploadedKey).catch(() => undefined);
    return apiFailure(error);
  }
}

function sanitizeFilename(value: string) {
  const normalized = value.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (normalized || "capture-file").slice(0, 120);
}
