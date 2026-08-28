import { env } from "cloudflare:workers";
import { ApiError, apiFailure, authorize, database, requireTenantContext } from "../../../../lib/security";
import { publicOpenAIError } from "../../../../lib/openai-errors";

type RuntimeEnv = typeof env & { OPENAI_API_KEY?: string; OPENAI_TRANSCRIPTION_MODEL?: string };

const AUDIO_TYPES = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav"]);

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const tenantId = typeof form.get("tenantId") === "string" ? String(form.get("tenantId")) : undefined;
    const context = await requireTenantContext(tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    const audio = form.get("audio");
    if (!(audio instanceof File) || !audio.size) throw new ApiError(422, "AUDIO_REQUIRED", "Record a voice note before requesting transcription.");
    if (audio.size > 25_000_000) throw new ApiError(413, "AUDIO_TOO_LARGE", "Voice transcription supports recordings up to 25 MB.");
    const mimeType = (audio.type || "application/octet-stream").toLowerCase().split(";")[0];
    if (!AUDIO_TYPES.has(mimeType)) throw new ApiError(415, "AUDIO_TYPE_UNSUPPORTED", "This browser created an unsupported audio format.");

    const runtime = env as RuntimeEnv;
    const apiKey = runtime.OPENAI_API_KEY?.trim();
    if (!apiKey) throw new ApiError(503, "AI_NOT_CONFIGURED", "Voice transcription needs an OpenAI API key in the Conscious Log Site settings.");
    const model = runtime.OPENAI_TRANSCRIPTION_MODEL?.trim() || "gpt-4o-mini-transcribe";
    const started = Date.now();
    const upstream = new FormData();
    upstream.set("model", model);
    upstream.set("response_format", "json");
    upstream.set("prompt", "Transcribe this private voice note accurately. Preserve names, numbers, dates, and natural punctuation.");
    upstream.set("file", audio, safeFilename(audio.name));

    let response: Response;
    try {
      response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}` },
        body: upstream,
      });
    } catch {
      throw new ApiError(502, "AI_CONNECTION_FAILED", "The recording was saved, but voice transcription could not connect.");
    }
    const result = await response.json().catch(() => ({})) as {
      text?: string;
      usage?: { input_tokens?: number; output_tokens?: number };
      error?: { code?: string; message?: string };
    };
    if (!response.ok) {
      const failure = publicOpenAIError({ status: response.status, code: result.error?.code, message: result.error?.message });
      await logCall(context, model, "failed", audio.size, Date.now() - started, result.usage, failure.code);
      throw new ApiError(failure.status, failure.code, failure.message);
    }
    const text = cleanTranscript(result.text ?? "");
    if (!text) {
      await logCall(context, model, "failed", audio.size, Date.now() - started, result.usage, "AI_EMPTY_TRANSCRIPT");
      throw new ApiError(502, "AI_EMPTY_TRANSCRIPT", "No speech was detected. The recording is still available.");
    }
    await logCall(context, model, "succeeded", audio.size, Date.now() - started, result.usage, null);
    return Response.json({ transcription: { text, model } });
  } catch (error) {
    return apiFailure(error);
  }
}

async function logCall(
  context: Awaited<ReturnType<typeof requireTenantContext>>,
  model: string,
  status: string,
  inputBytes: number,
  latencyMs: number,
  usage?: { input_tokens?: number; output_tokens?: number },
  errorCode?: string | null,
) {
  await database().prepare(
    `INSERT INTO ai_call_logs
      (id, tenant_id, actor_id, capture_id, purpose, provider, model, status, input_chars, input_tokens, output_tokens, latency_ms, error_code, created_at)
     VALUES (?, ?, ?, NULL, 'audio_transcription', 'openai', ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    crypto.randomUUID(),
    context.tenantId,
    context.actorId,
    model,
    status,
    inputBytes,
    usage?.input_tokens ?? null,
    usage?.output_tokens ?? null,
    latencyMs,
    errorCode ?? null,
    new Date().toISOString(),
  ).run();
}

function safeFilename(value: string) {
  return (value || "voice-note.webm").normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 120) || "voice-note.webm";
}

function cleanTranscript(value: string) {
  return value.replace(/\u0000/g, "").replace(/\s+/g, " ").trim().slice(0, 20_000);
}
