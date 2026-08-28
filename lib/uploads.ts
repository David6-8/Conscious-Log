export const UPLOAD_KINDS = ["image", "drawing", "audio", "file"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

const MIME_TYPES: Record<UploadKind, Set<string>> = {
  image: new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]),
  drawing: new Set(["image/png"]),
  audio: new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav"]),
  file: new Set([
    "application/pdf", "text/plain", "text/markdown", "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]),
};

export function normalizeMimeType(value: string) {
  return (value || "application/octet-stream").toLowerCase().split(";")[0];
}

export function isSupportedUpload(kind: string, mimeType: string): kind is UploadKind {
  return UPLOAD_KINDS.includes(kind as UploadKind) && MIME_TYPES[kind as UploadKind].has(normalizeMimeType(mimeType));
}

export function uploadMaximumBytes(kind: UploadKind) {
  return kind === "audio" ? 25_000_000 : 20_000_000;
}

export function sanitizeUploadFilename(value: string) {
  const normalized = value.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (normalized || "capture-file").slice(0, 120);
}
