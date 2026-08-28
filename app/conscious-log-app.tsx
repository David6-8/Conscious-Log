"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { quoteSlides } from "./quote-slides";

type User = {
  displayName: string;
  email: string;
  authenticated: boolean;
};

type EntryType = "text" | "list" | "image" | "drawing" | "audio" | "check-in";
type View = "today" | "timeline" | "patterns" | "lifetilo" | "user-guide" | "admin";

type ListItem = { id: string; text: string; checked: boolean };
type MediaKind = "image" | "drawing" | "audio" | "file";
type EntryVisibility = "private" | "shared" | "tenant";
type ComposerSubmission = {
  entryType: EntryType;
  body: string;
  listItems: ListItem[];
  energyScore: number | null;
  emotions: string[];
  labels: string[];
  flagIds: string[];
  classification?: string;
  suggestedTitle?: string;
  imageAnalysisReady?: boolean;
  textEditReady?: boolean;
  visibility: EntryVisibility;
  collaboratorIds: string[];
  teamIds: string[];
  media?: { blob: Blob; filename: string; kind: MediaKind };
};

type SpeechRecognitionResultLike = { 0: { transcript: string }; isFinal: boolean };
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionLike = {
  continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void; stop: () => void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type AudioRecorderHandle = { stop: () => void; toggle: () => void };

type Entry = {
  id: string;
  type: EntryType;
  title: string;
  body: string;
  time: string;
  createdAt: string;
  labels: string[];
  flags: Flag[];
  classification?: string;
  mediaId?: string;
  mediaKind?: MediaKind;
  mediaFilename?: string;
  mediaUrl?: string;
  analysisStatus?: "uploading" | "analyzing" | "analyzed" | "configuration_required" | "failed" | "pending";
  analysisErrorCode?: string;
  listChecked?: boolean[];
  destination?: "Task" | "Learning Card" | "Content" | "Memory";
  state: "active" | "routed";
  pinned?: boolean;
  backgroundKey?: "plain" | "mint" | "sand" | "rose" | "lavender" | "sky" | "confetti" | "leaves";
  reminderAt?: string;
  reminderLocation?: string;
  archived?: boolean;
  shared?: boolean;
  visibility: EntryVisibility;
  collaboratorIds?: string[];
  teamIds?: string[];
};

type CardAction = "edit" | "remove_attachment" | "pin" | "background" | "reminder" | "archive" | "collaborator" | "sharing" | "visibility" | "categories" | "flags" | "label" | "copy" | "delete";

type Member = {
  userId: string;
  invitationId?: string;
  displayName: string;
  email: string;
  role: string;
  status: "Active" | "Accepted" | "Pending" | "Expired";
  invitedAt?: string;
  expiresAt?: string;
  acceptedAt?: string;
  resendCount: number;
};
type Category = { id: string; name: string; color: string };
type Flag = { id: string; name: string; color: string; active: boolean };
type Team = { id: string; name: string; memberIds: string[]; createdAt?: string; updatedAt?: string };
type TenantSession = { id: string; name: string; role: string; userId: string };
type Organization = { id: string; name: string; status: string; region: string; retentionDays: number; createdAt: string; role: string; peopleCount: number };
type AiCallLog = { id: string; purpose: string; provider: string; model: string; status: string; inputChars: number; inputTokens: number | null; outputTokens: number | null; latencyMs: number; errorCode: string | null; createdAt: string };
type AiUsageSummary = { cost: number; calls: number; openAICalls: number; inputTokens: number; outputTokens: number; pricedCalls: number; unpricedCalls: number };
type AiUsageReport = {
  range: { from: string; to: string; actorId: string | null; timezoneOffset: number };
  today: AiUsageSummary;
  selected: AiUsageSummary;
  byUser: Array<AiUsageSummary & { userId: string; displayName: string; email: string }>;
  pricing: { effectiveDate: string; source: string; basis: string; ratesPerMillionTokens: Record<string, { input: number; output: number }> };
};
type AuditEvent = { id: string; action: string; resourceType: string; outcome: string; reasonCode: string | null; metadata: string; occurredAt: string };
type OpenAIModel = "gpt-5.6-sol" | "gpt-5.6-terra" | "gpt-5.6-luna";
type ReasoningEffort = "none" | "low" | "medium" | "high" | "xhigh" | "max";
type ModelRouteKey = "text_cleanup" | "capture_title" | "image_description" | "document_summary" | "audio_transcription" | "assistant";
type ModelRoutingConfig = { defaultModel: OpenAIModel; reasoningEffort: ReasoningEffort; overrides: Partial<Record<ModelRouteKey, OpenAIModel>>; updatedAt: string | null };

const defaultModelRouting: ModelRoutingConfig = { defaultModel: "gpt-5.6-luna", reasoningEffort: "medium", overrides: {}, updatedAt: null };

const initialEntries: Entry[] = [
  {
    id: "entry-1",
    type: "text",
    title: "Proposal decision notes",
    body: "The client needs a simple comparison before Thursday's call. Keep the pricing assumptions attached to the source.",
    time: "9:42 AM",
    createdAt: new Date().toISOString(),
    labels: ["Client work", "Decision"],
    flags: [],
    state: "active",
    visibility: "private",
  },
  {
    id: "entry-2",
    type: "check-in",
    title: "Morning check-in",
    body: "Energy is steady. One deadline is taking up most of my attention, so I am clearing the smaller replies first.",
    time: "8:10 AM",
    createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    labels: ["Private check-in"],
    flags: [],
    state: "active",
    visibility: "private",
  },
  {
    id: "entry-3",
    type: "list",
    title: "Launch readiness",
    body: "Confirm owner access\nReview tenant roles\nApprove retention window",
    time: "Yesterday",
    createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    labels: ["Product", "SOC 2"],
    flags: [],
    destination: "Task",
    state: "routed",
    visibility: "private",
  },
];

const navItems: Array<{ view: View; label: string; icon: IconName }> = [
  { view: "today", label: "Today", icon: "home" },
  { view: "timeline", label: "Timeline", icon: "timeline" },
  { view: "patterns", label: "Patterns", icon: "spark" },
  { view: "lifetilo", label: "LifeTilo routes", icon: "route" },
  { view: "user-guide", label: "User Guide", icon: "note" },
  { view: "admin", label: "Admin", icon: "users" },
];

export default function ConsciousLogApp({ initialUser, initialView = "today" }: { initialUser: User; initialView?: View }) {
  const [view, setView] = useState<View>(initialView);
  const [entryType, setEntryType] = useState<EntryType>("text");
  const [entries, setEntries] = useState(initialEntries);
  const [query, setQuery] = useState("");
  const [composerRequest, setComposerRequest] = useState(0);
  const [routeEntry, setRouteEntry] = useState<Entry | null>(null);
  const [routeDestination, setRouteDestination] = useState<
    "Task" | "Learning Card" | "Content" | "Memory"
  >("Task");
  const [saveMessage, setSaveMessage] = useState("");
  const [tenant, setTenant] = useState<TenantSession | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [flags, setFlags] = useState<Flag[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [aiCalls, setAiCalls] = useState<AiCallLog[]>([]);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [mediaAnalysisConfigured, setMediaAnalysisConfigured] = useState(false);
  const [modelRouting, setModelRouting] = useState<ModelRoutingConfig>(defaultModelRouting);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const firstName = initialUser.displayName.split(" ")[0] || "there";

  useEffect(() => {
    if (!initialUser.authenticated) return;
    let active = true;
    fetch("/api/bootstrap", { headers: { accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("Workspace bootstrap failed");
        return response.json() as Promise<{
          session: { user: { id: string }; tenant: { id: string; name: string }; role: string };
          captures: Array<Record<string, unknown>>;
          categories?: Array<Record<string, unknown>>;
          flags?: Array<Record<string, unknown>>;
          teams?: Array<Record<string, unknown>>;
          members: Array<Record<string, unknown>>;
          capabilities?: { mediaAnalysisConfigured?: boolean };
          admin?: { organizations?: Array<Record<string, unknown>>; aiCalls?: Array<Record<string, unknown>>; auditEvents?: Array<Record<string, unknown>>; modelRouting?: ModelRoutingConfig };
        }>;
      })
      .then((data) => {
        if (!active) return;
        setTenant({ id: data.session.tenant.id, name: data.session.tenant.name, role: data.session.role, userId: data.session.user.id });
        setEntries(data.captures.map((capture) => ({
          id: String(capture.id),
          type: normalizeEntryType(String(capture.capture_type)),
          title: String(capture.title_raw ?? "Untitled entry"),
          body: String(capture.body_raw ?? ""),
          time: formatEntryTime(String(capture.created_at ?? "")),
          createdAt: String(capture.created_at ?? new Date().toISOString()),
          labels: String(capture.labels_raw ?? "").split("|").filter(Boolean),
          flags: parseFlags(capture.flags_json),
          classification: String(capture.classification ?? "confidential"),
          mediaId: capture.media_id ? String(capture.media_id) : undefined,
          mediaKind: capture.media_kind ? String(capture.media_kind) as MediaKind : undefined,
          mediaFilename: capture.media_filename ? String(capture.media_filename) : undefined,
          analysisStatus: String(capture.media_kind || "") === "audio" ? undefined : capture.media_analysis_state ? String(capture.media_analysis_state) as Entry["analysisStatus"] : undefined,
          analysisErrorCode: capture.media_analysis_error_code ? String(capture.media_analysis_error_code) : undefined,
          mediaUrl: capture.media_id
            ? `/api/media?tenantId=${encodeURIComponent(data.session.tenant.id)}&id=${encodeURIComponent(String(capture.media_id))}`
            : undefined,
          listChecked: capture.list_checked_raw ? String(capture.list_checked_raw).split("|").map((value) => value === "1") : undefined,
          destination: capture.destination ? String(capture.destination) as Entry["destination"] : undefined,
          state: capture.route_status ? "routed" : "active",
          pinned: Boolean(capture.pinned_at),
          backgroundKey: (String(capture.background_key ?? "plain") as Entry["backgroundKey"]),
          reminderAt: capture.reminder_at ? String(capture.reminder_at) : undefined,
          reminderLocation: capture.reminder_location ? String(capture.reminder_location) : undefined,
          archived: Boolean(capture.archived_at),
          shared: String(capture.visibility ?? "private") !== "private",
          visibility: (["private", "shared", "tenant"].includes(String(capture.visibility)) ? String(capture.visibility) : "private") as EntryVisibility,
          collaboratorIds: capture.collaborator_ids_raw ? String(capture.collaborator_ids_raw).split("|").filter(Boolean) : [],
          teamIds: capture.team_ids_raw ? String(capture.team_ids_raw).split("|").filter(Boolean) : [],
        })));
        setMembers(data.members.map((member) => ({
          userId: String(member.user_id ?? ""),
          invitationId: member.invitation_id ? String(member.invitation_id) : undefined,
          displayName: String(member.display_name ?? "Workspace member"),
          email: String(member.email ?? ""),
          role: formatRole(String(member.role ?? "collaborator_viewer")),
          status: capitalize(String(member.status ?? "active")) as Member["status"],
          invitedAt: member.invited_at ? String(member.invited_at) : undefined,
          expiresAt: member.expires_at ? String(member.expires_at) : undefined,
          acceptedAt: member.accepted_at ? String(member.accepted_at) : undefined,
          resendCount: Number(member.resend_count ?? 0),
        })));
        setCategories((data.categories ?? []).map((category) => ({ id: String(category.id), name: String(category.name), color: String(category.color ?? "teal") })));
        setFlags((data.flags ?? []).map((flag) => ({ id: String(flag.id), name: String(flag.name), color: String(flag.color ?? "violet"), active: Boolean(flag.active) })));
        setTeams((data.teams ?? []).map((team) => ({
          id: String(team.id), name: String(team.name ?? "Team"),
          memberIds: String(team.member_ids_raw ?? "").split("|").filter(Boolean),
          createdAt: team.created_at ? String(team.created_at) : undefined,
          updatedAt: team.updated_at ? String(team.updated_at) : undefined,
        })));
        setOrganizations((data.admin?.organizations ?? []).map((organization) => ({
          id: String(organization.id), name: String(organization.name ?? "Organization"), status: String(organization.status ?? "active"),
          region: String(organization.region ?? "us"), retentionDays: Number(organization.retention_days ?? 365),
          createdAt: String(organization.created_at ?? ""), role: String(organization.role ?? "owner"), peopleCount: Number(organization.people_count ?? 0),
        })));
        setAiCalls((data.admin?.aiCalls ?? []).map((call) => ({
          id: String(call.id), purpose: String(call.purpose ?? "capture_title"), provider: String(call.provider ?? "local"), model: String(call.model ?? "unknown"),
          status: String(call.status ?? "unknown"), inputChars: Number(call.input_chars ?? 0), inputTokens: call.input_tokens == null ? null : Number(call.input_tokens),
          outputTokens: call.output_tokens == null ? null : Number(call.output_tokens), latencyMs: Number(call.latency_ms ?? 0), errorCode: call.error_code ? String(call.error_code) : null,
          createdAt: String(call.created_at ?? ""),
        })));
        setAuditEvents((data.admin?.auditEvents ?? []).map((event) => ({
          id: String(event.id), action: String(event.action ?? "event"), resourceType: String(event.resource_type ?? "resource"), outcome: String(event.outcome ?? "unknown"),
          reasonCode: event.reason_code ? String(event.reason_code) : null, metadata: String(event.metadata_redacted ?? "{}"), occurredAt: String(event.occurred_at ?? ""),
        })));
        setMediaAnalysisConfigured(Boolean(data.capabilities?.mediaAnalysisConfigured));
        if (data.admin?.modelRouting) setModelRouting(data.admin.modelRouting);
      })
      .catch(() => active && setSaveMessage("Secure workspace data is temporarily unavailable."));
    return () => { active = false; };
  }, [initialUser.authenticated]);

  const filteredEntries = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const matching = normalized ? entries.filter((entry) =>
      [entry.title, entry.body, ...entry.labels, ...entry.flags.map((flag) => flag.name)]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    ) : entries;
    return [...matching].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [entries, query]);

  async function saveEntry(input: ComposerSubmission): Promise<boolean> {
    const listBody = input.listItems.map((item) => item.text.trim()).filter(Boolean).join("\n");
    const checkinSummary = [
      input.energyScore ? `Energy ${input.energyScore}/5` : "",
      input.emotions.length ? input.emotions.join(", ") : "",
    ].filter(Boolean).join(" - ");
    let body = (input.entryType === "list" ? listBody : input.body.trim()) || checkinSummary;
    const hasContent = Boolean(body || input.media);
    if (!hasContent) {
      setSaveMessage(input.entryType === "check-in" ? "Choose an energy level, a feeling, or add a note." : "Add something before saving.");
      return false;
    }

    let title = input.entryType === "check-in"
      ? "Private check-in"
      : input.entryType === "image"
        ? input.media?.filename || "Image note"
        : input.entryType === "drawing"
          ? "Drawing"
          : input.entryType === "audio"
            ? "Audio transcript"
            : body.split(/\n|[.!?]/)[0].slice(0, 62) || "Untitled entry";
    let persistedId = clientId();
    let mediaId: string | undefined;
    let entryAdded = false;
    const selectedFlags = flags.filter((flag) => input.flagIds.includes(flag.id));
    const addEntry = () => {
      if (entryAdded) return;
      entryAdded = true;
      setQuery("");
      const nextEntry: Entry = {
        id: persistedId,
        type: input.entryType,
        title,
        body,
        time: "Just now",
        createdAt: new Date().toISOString(),
        labels: input.labels,
        flags: selectedFlags,
        classification: input.entryType === "check-in" ? "restricted" : "confidential",
        mediaId,
        mediaKind: input.media?.kind,
        mediaFilename: input.media?.filename,
        analysisStatus: input.media ? "uploading" : undefined,
        mediaUrl: mediaId && tenant ? `/api/media?tenantId=${encodeURIComponent(tenant.id)}&id=${encodeURIComponent(mediaId)}` : undefined,
        listChecked: input.entryType === "list" ? input.listItems.filter((item) => item.text.trim()).map((item) => item.checked) : undefined,
        state: "active",
        visibility: input.visibility,
        shared: input.visibility !== "private",
        collaboratorIds: input.collaboratorIds,
        teamIds: input.teamIds,
      };
      setEntries((current) => [nextEntry, ...current]);
    };
    if (initialUser.authenticated) {
      if (!tenant) {
        setSaveMessage("The secure workspace is still loading.");
        return false;
      }
      try {
        const response = await fetch("/api/captures", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            tenantId: tenant.id,
            captureType: input.entryType,
            title: input.suggestedTitle,
            body,
            textEditReady: input.textEditReady,
            hasAttachment: Boolean(input.media),
            checklistItems: input.listItems.map((item, position) => ({ ...item, position })),
            energyScore: input.energyScore,
            emotions: input.emotions,
            labels: input.labels,
            flagIds: input.flagIds,
            visibility: input.visibility,
            collaboratorIds: input.collaboratorIds,
            teamIds: input.teamIds,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
            observedAt: new Date().toISOString(),
          }),
        });
        const result = await response.json() as { capture?: { id: string; title: string; titleSource: string; body: string; textEdited?: boolean }; error?: { message?: string } };
        if (!response.ok || !result.capture) throw new Error(result.error?.message || "Save failed");
        persistedId = result.capture.id;
        title = result.capture.title;
        body = result.capture.body;
        addEntry();
        if (input.media) {
          setSaveMessage(`${result.capture.textEdited ? "AI edited the text and saved" : "Entry saved"} as “${title}”. Uploading ${input.media.filename}...`);
          const uploaded = await uploadMediaInChunks(input.media, tenant.id, persistedId, (progress) => setSaveMessage(`Entry saved. Uploading ${input.media?.filename} (${progress}%)...`));
          if (!uploaded.asset) {
            setEntries((current) => current.map((entry) => entry.id === persistedId ? { ...entry, analysisStatus: "failed", analysisErrorCode: "UPLOAD_FAILED" } : entry));
            setSaveMessage(`The log entry was saved, but the attachment failed: ${uploaded.error || "upload failed"}`);
            window.setTimeout(() => setSaveMessage(""), 8000);
            return true;
          }
          mediaId = uploaded.asset.id;
          const mediaUrl = `/api/media?tenantId=${encodeURIComponent(tenant.id)}&id=${encodeURIComponent(mediaId)}`;
          setEntries((current) => current.map((entry) => entry.id === persistedId ? { ...entry, mediaId, mediaUrl, mediaKind: input.media?.kind, mediaFilename: input.media?.filename, analysisStatus: "analyzing" } : entry));
          if (input.media.kind === "audio") {
            setEntries((current) => current.map((entry) => entry.id === persistedId ? { ...entry, analysisStatus: undefined, analysisErrorCode: undefined } : entry));
            setSaveMessage(`Audio and transcript saved as “${title}”.`);
            window.setTimeout(() => setSaveMessage(""), 5200);
            return true;
          }
          setSaveMessage(`${input.media.kind === "image" ? "Image" : "Document"} saved. AI is reviewing it...`);
          const analysisResponse = await fetch("/api/media/analyze", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tenantId: tenant.id, assetId: mediaId, reuseExistingAnalysis: Boolean(input.imageAnalysisReady && input.media.kind === "image") }),
          });
          const analysisResult = await readJson<{ analysis?: { title: string; body: string }; error?: { code?: string; message?: string } }>(analysisResponse);
          if (analysisResponse.ok && analysisResult.analysis) {
            title = analysisResult.analysis.title;
            setEntries((current) => current.map((entry) => entry.id === persistedId ? { ...entry, title: analysisResult.analysis?.title || entry.title, body: analysisResult.analysis?.body || entry.body, analysisStatus: "analyzed", analysisErrorCode: undefined } : entry));
            setSaveMessage(`Saved and analyzed as “${title}”.`);
          } else {
            const analysisStatus: Entry["analysisStatus"] = analysisResult.error?.code === "AI_NOT_CONFIGURED" ? "configuration_required" : "failed";
            setEntries((current) => current.map((entry) => entry.id === persistedId ? { ...entry, analysisStatus, analysisErrorCode: analysisResult.error?.code } : entry));
            setSaveMessage(analysisResult.error?.message || "The attachment was saved, but AI analysis could not finish.");
          }
          window.setTimeout(() => setSaveMessage(""), 8000);
          return true;
        }
      } catch (error) {
        if (entryAdded) {
          setSaveMessage(error instanceof Error ? `The log entry was saved, but ${error.message.toLowerCase()}` : "The log entry was saved, but media processing could not finish.");
          return true;
        }
        setSaveMessage(error instanceof Error ? error.message : "The entry could not be saved.");
        return false;
      }
    }
    addEntry();
    setSaveMessage(`${["text", "audio"].includes(input.entryType) && initialUser.authenticated ? "AI edited and saved" : "Saved"} as “${title}”.`);
    window.setTimeout(() => setSaveMessage(""), 5200);
    return true;
  }

  async function confirmRoute() {
    if (!routeEntry) return;
    let confirmedDestination = routeDestination;
    if (initialUser.authenticated) {
      if (!tenant) return;
      const response = await fetch("/api/routes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id, captureId: routeEntry.id, destination: routeDestination }),
      });
      const result = await response.json() as { route?: { destination?: Entry["destination"]; title?: string }; idempotentReplay?: boolean; error?: { message?: string } };
      if (!response.ok || !result.route) {
        setSaveMessage(result.error?.message || "The route could not be approved.");
        setRouteEntry(null);
        return;
      }
      confirmedDestination = result.route.destination || routeDestination;
      setRouteDestination(confirmedDestination);
      setSaveMessage(result.idempotentReplay ? `Already routed to ${confirmedDestination} as “${result.route.title || routeEntry.title}”.` : `Created ${confirmedDestination}: “${result.route.title || routeEntry.title}”.`);
      window.setTimeout(() => setSaveMessage(""), 5200);
    }
    setEntries((current) =>
      current.map((entry) =>
        entry.id === routeEntry.id
          ? {
              ...entry,
              state: "routed",
              destination: confirmedDestination,
            }
          : entry,
      ),
    );
    setRouteEntry(null);
  }

  async function reanalyzeEntry(entry: Entry) {
    if (!tenant || !entry.mediaId) return;
    if (entry.mediaKind === "audio") {
      setSaveMessage("Audio is saved with its transcript. Document analysis is not used for recordings.");
      window.setTimeout(() => setSaveMessage(""), 5200);
      return;
    }
    setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, analysisStatus: "analyzing" } : item));
    setSaveMessage(`${entry.mediaKind === "file" ? "Document" : "Image"} is being reviewed...`);
    try {
      const response = await fetch("/api/media/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id, assetId: entry.mediaId }),
      });
      const result = await readJson<{ analysis?: { title: string; body: string }; error?: { code?: string; message?: string } }>(response);
      if (response.ok && result.analysis) {
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, title: result.analysis?.title || item.title, body: result.analysis?.body || item.body, analysisStatus: "analyzed", analysisErrorCode: undefined } : item));
        setSaveMessage(`AI analysis completed as “${result.analysis.title}”.`);
      } else {
        const analysisStatus: Entry["analysisStatus"] = result.error?.code === "AI_NOT_CONFIGURED" ? "configuration_required" : "failed";
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, analysisStatus, analysisErrorCode: result.error?.code } : item));
        setSaveMessage(result.error?.message || "AI analysis could not finish.");
      }
    } catch {
      setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, analysisStatus: "failed", analysisErrorCode: "AI_CONNECTION_FAILED" } : item));
      setSaveMessage("AI analysis could not connect. The attachment is still saved.");
    }
    window.setTimeout(() => setSaveMessage(""), 8000);
  }

  async function manageEntry(entry: Entry, action: CardAction, value?: string | null) {
    if (!tenant || !initialUser.authenticated) {
      if (action === "delete") setEntries((current) => current.filter((item) => item.id !== entry.id));
      if (action === "pin") setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, pinned: value === "on" } : item));
      return;
    }
    try {
      const response = await fetch("/api/captures/manage", {
        method: action === "delete" ? "DELETE" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId: tenant.id, captureId: entry.id, action, value }),
      });
      const result = await readJson<{ capture?: { id: string; title: string; body: string; captureType: string }; error?: { message?: string } }>(response);
      if (!response.ok) throw new Error(result.error?.message || "The card could not be updated.");
      if (action === "delete") setEntries((current) => current.filter((item) => item.id !== entry.id));
      if (action === "pin") setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, pinned: value === "on" } : item));
      if (action === "background") setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, backgroundKey: value as Entry["backgroundKey"] } : item));
      if (action === "reminder") {
        const reminder = value ? JSON.parse(value) as { at?: string; location?: string } : {};
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, reminderAt: reminder.at || undefined, reminderLocation: reminder.location || undefined } : item));
      }
      if (action === "archive") setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, archived: value === "on" } : item));
      if (action === "collaborator") {
        const collaboratorIds = value ? JSON.parse(value) as string[] : [];
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, shared: collaboratorIds.length > 0, visibility: collaboratorIds.length ? "shared" : "private", collaboratorIds } : item));
      }
      if (action === "sharing") {
        const sharing = value ? JSON.parse(value) as { visibility: EntryVisibility; collaboratorIds: string[]; teamIds: string[] } : { visibility: "private" as const, collaboratorIds: [], teamIds: [] };
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, shared: sharing.visibility !== "private", visibility: sharing.visibility, collaboratorIds: sharing.collaboratorIds, teamIds: sharing.teamIds } : item));
      }
      if (action === "visibility") {
        const visibility: EntryVisibility = value === "tenant" ? "tenant" : "private";
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, shared: visibility !== "private", visibility, collaboratorIds: [], teamIds: [] } : item));
      }
      if (action === "label" && value) setEntries((current) => current.map((item) => item.id === entry.id && !item.labels.includes(value) ? { ...item, labels: [...item.labels, value] } : item));
      if (action === "categories") {
        const labels = value ? JSON.parse(value) as string[] : [];
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, labels } : item));
      }
      if (action === "flags") {
        const flagIds = value ? JSON.parse(value) as string[] : [];
        const knownFlags = new Map([...flags, ...entry.flags].map((flag) => [flag.id, flag]));
        setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, flags: flagIds.map((id) => knownFlags.get(id)).filter((flag): flag is Flag => Boolean(flag)) } : item));
      }
      if (action === "edit" && result.capture) setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, title: result.capture?.title || item.title, body: result.capture?.body ?? item.body } : item));
      if (action === "remove_attachment") setEntries((current) => current.map((item) => item.id === entry.id ? { ...item, mediaId: undefined, mediaKind: undefined, mediaFilename: undefined, mediaUrl: undefined, analysisStatus: undefined, analysisErrorCode: undefined } : item));
      if (action === "copy" && result.capture) {
        const copy: Entry = { id: result.capture.id, type: normalizeEntryType(result.capture.captureType), title: result.capture.title, body: result.capture.body, time: "Just now", createdAt: new Date().toISOString(), labels: [], flags: [], classification: entry.classification, state: "active", backgroundKey: "plain", visibility: "private" };
        setEntries((current) => [copy, ...current]);
      }
      setSaveMessage(action === "delete" ? "Entry deleted." : action === "copy" ? "A copy was added to your log." : "Card updated.");
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : "The card could not be updated.");
    }
    window.setTimeout(() => setSaveMessage(""), 5200);
  }

  async function inviteMember(email: string, role: string) {
    if (!tenant) return "The secure workspace is still loading.";
    const response = await fetch("/api/members", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: tenant.id, email, role }),
    });
    const result = await response.json() as { invitation?: { id: string; email: string; role: string; status: string; invitedAt: string; expiresAt: string; acceptedAt: null; resendCount: number }; error?: { message?: string } };
    if (!response.ok || !result.invitation) return result.error?.message || "The invitation could not be created.";
    const invitedMember: Member = {
      userId: "", invitationId: result.invitation.id, displayName: email.split("@")[0], email,
      role: formatRole(role), status: "Pending", invitedAt: result.invitation.invitedAt,
      expiresAt: result.invitation.expiresAt, resendCount: result.invitation.resendCount,
    };
    setMembers((current) => [...current.filter((member) => member.email !== email), invitedMember]);
    setInviteOpen(false);
    const subject = encodeURIComponent(`Invitation to ${tenant.name} in Conscious Log`);
    const body = encodeURIComponent(`You have been invited to ${tenant.name} as ${formatRole(role)}.\n\nOpen ${window.location.origin} and sign in with ${email}. This invitation is valid for seven days.`);
    window.location.assign(`mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`);
    setSaveMessage("Invitation created. Your email app has a ready-to-send message, and the status will update after sign-in.");
    window.setTimeout(() => setSaveMessage(""), 5200);
    return "";
  }

  async function resendInvitation(member: Member) {
    if (!tenant || !member.invitationId) return "The invitation is no longer available.";
    const response = await fetch("/api/members", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: tenant.id, invitationId: member.invitationId }),
    });
    const result = await readJson<{ invitation?: { invitedAt: string; expiresAt: string; resendCount: number }; error?: { message?: string } }>(response);
    if (!response.ok || !result.invitation) return result.error?.message || "The invitation could not be resent.";
    setMembers((current) => current.map((item) => item.invitationId === member.invitationId ? {
      ...item, status: "Pending", invitedAt: result.invitation?.invitedAt,
      expiresAt: result.invitation?.expiresAt, resendCount: result.invitation?.resendCount ?? item.resendCount,
    } : item));
    const subject = encodeURIComponent(`Invitation to ${tenant.name} in Conscious Log`);
    const body = encodeURIComponent(`You have been invited to ${tenant.name} as ${member.role}.\n\nOpen ${window.location.origin} and sign in with ${member.email}. This invitation is valid for seven days.`);
    window.location.assign(`mailto:${encodeURIComponent(member.email)}?subject=${subject}&body=${body}`);
    return "Invitation renewed. Your email app has a ready-to-send message.";
  }

  async function createCategory(name: string) {
    if (!tenant) return null;
    const response = await fetch("/api/categories", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId: tenant.id, name }) });
    const result = await readJson<{ category?: Category; error?: { message?: string } }>(response);
    if (!response.ok || !result.category) { setSaveMessage(result.error?.message || "The category could not be added."); return null; }
    setCategories((current) => current.some((item) => item.id === result.category?.id) ? current : [...current, result.category as Category].sort((a, b) => a.name.localeCompare(b.name)));
    return result.category;
  }

  async function renameCategory(category: Category, name: string) {
    if (!tenant) return false;
    const response = await fetch("/api/categories", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId: tenant.id, categoryId: category.id, name }) });
    const result = await readJson<{ category?: Category; previousName?: string; error?: { message?: string } }>(response);
    if (!response.ok || !result.category) { setSaveMessage(result.error?.message || "The category could not be renamed."); return false; }
    setCategories((current) => current.map((item) => item.id === category.id ? result.category as Category : item).sort((a, b) => a.name.localeCompare(b.name)));
    setEntries((current) => current.map((entry) => ({ ...entry, labels: entry.labels.map((label) => label === (result.previousName || category.name) ? (result.category as Category).name : label) })));
    return true;
  }

  async function createFlag(name: string) {
    if (!tenant) return null;
    const response = await fetch("/api/flags", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId: tenant.id, name }) });
    const result = await readJson<{ flag?: Flag; error?: { message?: string } }>(response);
    if (!response.ok || !result.flag) { setSaveMessage(result.error?.message || "The tag could not be added."); return null; }
    const flag = { ...result.flag, active: true };
    setFlags((current) => [...current.filter((item) => item.id !== flag.id), flag].sort((a, b) => a.name.localeCompare(b.name)));
    return flag;
  }

  async function deleteFlag(flag: Flag) {
    if (!tenant) return false;
    const response = await fetch("/api/flags", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId: tenant.id, flagId: flag.id }) });
    const result = await readJson<{ deleted?: boolean; error?: { message?: string } }>(response);
    if (!response.ok || !result.deleted) { setSaveMessage(result.error?.message || "The tag could not be deleted."); return false; }
    setFlags((current) => current.filter((item) => item.id !== flag.id));
    setEntries((current) => current.map((entry) => ({ ...entry, flags: entry.flags.map((item) => item.id === flag.id ? { ...item, active: false } : item) })));
    setSaveMessage("Tag removed from future choices. Past entries keep it.");
    window.setTimeout(() => setSaveMessage(""), 5200);
    return true;
  }

  async function saveTeam(teamId: string | undefined, name: string, memberIds: string[]) {
    if (!tenant) return "The secure workspace is still loading.";
    const response = await fetch("/api/teams", {
      method: teamId ? "PUT" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: tenant.id, teamId, name, memberIds }),
    });
    const result = await readJson<{ team?: Team; error?: { message?: string } }>(response);
    if (!response.ok || !result.team) return result.error?.message || "The team could not be saved.";
    setTeams((current) => [...current.filter((team) => team.id !== result.team?.id), result.team as Team].sort((a, b) => a.name.localeCompare(b.name)));
    return "";
  }

  async function createOrganization(name: string) {
    if (!tenant) return "The secure workspace is still loading.";
    const response = await fetch("/api/admin/organizations", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId: tenant.id, name }),
    });
    const result = await response.json() as { organization?: Record<string, unknown>; error?: { message?: string } };
    if (!response.ok || !result.organization) return result.error?.message || "The organization could not be created.";
    const organization = result.organization;
    setOrganizations((current) => [...current, {
      id: String(organization.id), name: String(organization.name), status: String(organization.status), region: String(organization.region),
      retentionDays: Number(organization.retention_days), createdAt: String(organization.created_at), role: String(organization.role), peopleCount: Number(organization.people_count),
    }]);
    return "";
  }

  function startNewEntry() {
    setView("today");
    setEntryType("text");
    setComposerRequest((request) => request + 1);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div>
            <strong>Conscious Log</strong>
            <small>Private workspace</small>
          </div>
        </div>

        <button aria-label="Open tenant administration" className="workspace-switcher" onClick={() => setView("admin")} type="button">
          <span className="workspace-avatar">CL</span>
          <span>
            <strong>{tenant?.name || "Personal workspace"}</strong>
            <small>{formatRole(tenant?.role || "owner")}</small>
          </span>
          <Icon name="chevron" size={16} />
        </button>

        <nav className="nav-list">
          <p>Product</p>
          {navItems.map((item) => (
            <button
              key={item.view}
              className={view === item.view ? "active" : ""}
              onClick={() => setView(item.view)}
              type="button"
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.view === "today" && <b>3</b>}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />
        <div className="privacy-note">
          <Icon name="lock" size={18} />
          <div>
            <strong>Private by default</strong>
            <span>Sharing needs your approval</span>
          </div>
        </div>
        <div className="profile-row">
          <span className="profile-avatar">{initialUser.displayName.slice(0, 1)}</span>
          <div>
            <strong>{initialUser.displayName}</strong>
            <small>{initialUser.authenticated ? "Secure session" : "Demo workspace"}</small>
          </div>
          <button aria-label="Account menu" type="button">
            <Icon name="more" />
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="mobile-brand">
            <div className="brand-mark small" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <strong>Conscious Log</strong>
          </div>
          <label className="search-box">
            <Icon name="search" />
            <input
              aria-label="Search your log"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your private log"
              value={query}
            />
            <kbd>⌘ K</kbd>
          </label>
          <div className="top-actions">
            {!initialUser.authenticated && <a className="signin-link" href="/signin-with-chatgpt?return_to=%2F">Secure sign-in</a>}
            <button className="icon-button" aria-label="Notifications" type="button">
              <Icon name="bell" />
              <span className="notification-dot" />
            </button>
            <button
              className="secondary-top-button"
              onClick={() => setImportOpen(true)}
              type="button"
            >
              <Icon name="upload" size={16} /> Import
            </button>
            <button
              className="primary-button compact"
              onClick={startNewEntry}
              type="button"
            >
              <Icon name="plus" size={17} />
              New entry
            </button>
          </div>
        </header>

        <div className="mobile-nav" aria-label="Mobile navigation">
          {navItems.map((item) => (
            <button
              className={view === item.view ? "active" : ""}
              key={item.view}
              onClick={() => setView(item.view)}
              type="button"
            >
              <Icon name={item.icon} size={19} />
              {item.label.replace(" routes", "")}
            </button>
          ))}
        </div>

        <div className="content-wrap">
          {view === "today" && (
            <TodayView
              composerRequest={composerRequest}
              entries={filteredEntries.filter((entry) => !entry.archived)}
              categories={categories}
              flags={flags}
              entryType={entryType}
              firstName={firstName}
              mediaAnalysisConfigured={mediaAnalysisConfigured}
              members={members.filter((member) => member.userId && member.userId !== tenant?.userId && ["Active", "Accepted"].includes(member.status))}
              teams={teams}
              tenantId={tenant?.id ?? ""}
              onAnalyze={reanalyzeEntry}
              onCreateCategory={createCategory}
              onCreateFlag={createFlag}
              onDeleteFlag={deleteFlag}
              onManage={manageEntry}
              onRenameCategory={renameCategory}
              onEntryTypeChange={setEntryType}
              onRoute={setRouteEntry}
              onSave={saveEntry}
              saveMessage={saveMessage}
            />
          )}
          {view === "timeline" && (
            <TimelineView categories={categories} entries={filteredEntries} flags={flags} members={members.filter((member) => member.userId && member.userId !== tenant?.userId)} teams={teams} onAnalyze={reanalyzeEntry} onCreateCategory={createCategory} onCreateFlag={createFlag} onDeleteFlag={deleteFlag} onManage={manageEntry} onRenameCategory={renameCategory} onRoute={setRouteEntry} />
          )}
          {view === "patterns" && <PatternsView />}
          {view === "lifetilo" && (
            <RoutesView entries={entries} onRoute={setRouteEntry} />
          )}
          {view === "user-guide" && <UserGuideView />}
          {view === "admin" && <AdminView aiCalls={aiCalls} auditEvents={auditEvents} mediaAnalysisConfigured={mediaAnalysisConfigured} members={members} modelRouting={modelRouting} onCreateOrganization={createOrganization} onInvite={() => setInviteOpen(true)} onOpenImport={() => setImportOpen(true)} onModelRoutingChange={setModelRouting} onResendInvitation={resendInvitation} onSaveTeam={saveTeam} organizations={organizations} teams={teams} tenantId={tenant?.id ?? ""} user={initialUser} />}
        </div>
      </main>

      <KnowledgeChatbot entries={entries} />

      {routeEntry && (
        <RouteModal
          destination={routeDestination}
          entry={routeEntry}
          onClose={() => setRouteEntry(null)}
          onConfirm={confirmRoute}
          onDestinationChange={setRouteDestination}
        />
      )}
      {inviteOpen && <InviteModal onClose={() => setInviteOpen(false)} onInvite={inviteMember} />}
      {importOpen && tenant && <BulkImportModal onClose={() => setImportOpen(false)} onImported={() => window.location.reload()} tenantId={tenant.id} />}
      {saveMessage && view !== "today" && <div className="app-toast" role="status" aria-live="polite">{saveMessage}</div>}
    </div>
  );
}

function TodayView({
  categories,
  flags,
  composerRequest,
  entries,
  entryType,
  firstName,
  mediaAnalysisConfigured,
  members,
  teams,
  tenantId,
  onAnalyze,
  onCreateCategory,
  onCreateFlag,
  onDeleteFlag,
  onManage,
  onRenameCategory,
  onEntryTypeChange,
  onRoute,
  onSave,
  saveMessage,
}: {
  categories: Category[];
  flags: Flag[];
  composerRequest: number;
  entries: Entry[];
  entryType: EntryType;
  firstName: string;
  mediaAnalysisConfigured: boolean;
  members: Member[];
  teams: Team[];
  tenantId: string;
  onAnalyze: (entry: Entry) => void;
  onCreateCategory: (name: string) => Promise<Category | null>;
  onCreateFlag: (name: string) => Promise<Flag | null>;
  onDeleteFlag: (flag: Flag) => Promise<boolean>;
  onManage: (entry: Entry, action: CardAction, value?: string | null) => void;
  onRenameCategory: (category: Category, name: string) => Promise<boolean>;
  onEntryTypeChange: (value: EntryType) => void;
  onRoute: (entry: Entry) => void;
  onSave: (input: ComposerSubmission) => Promise<boolean>;
  saveMessage: string;
}) {
  const [draft, setDraft] = useState("");
  const [listItems, setListItems] = useState<ListItem[]>([{ id: clientId(), text: "", checked: false }]);
  const [energyScore, setEnergyScore] = useState<number | null>(null);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageAnalysisState, setImageAnalysisState] = useState<"idle" | "analyzing" | "ready" | "error">("idle");
  const [imageAnalysisMessage, setImageAnalysisMessage] = useState("");
  const [imageSuggestedTitle, setImageSuggestedTitle] = useState("");
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [drawingData, setDrawingData] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioFilename, setAudioFilename] = useState("voice-note.webm");
  const [audioRecording, setAudioRecording] = useState(false);
  const [audioTranscribing, setAudioTranscribing] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);
  const [labelOpen, setLabelOpen] = useState(false);
  const [selectedFlags, setSelectedFlags] = useState<Flag[]>([]);
  const [flagOpen, setFlagOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastPolishedDraft, setLastPolishedDraft] = useState("");
  const [editorMessage, setEditorMessage] = useState("");
  const [sharingOpen, setSharingOpen] = useState(false);
  const [visibility, setVisibility] = useState<EntryVisibility>("private");
  const [selectedCollaborators, setSelectedCollaborators] = useState<string[]>([]);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [videoOpen, setVideoOpen] = useState(false);
  const captureRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const audioRecorderRef = useRef<AudioRecorderHandle>(null);
  const imageUrl = useMemo(() => imageFile ? URL.createObjectURL(imageFile) : "", [imageFile]);

  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);

  useEffect(() => {
    if (!composerRequest) return;
    captureRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const focusTimer = window.setTimeout(() => textareaRef.current?.focus(), 350);
    return () => window.clearTimeout(focusTimer);
  }, [composerRequest]);

  function changeListItem(id: string, changes: Partial<ListItem>) {
    setListItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item));
  }

  function addListItem(afterId?: string) {
    const next = { id: clientId(), text: "", checked: false };
    setListItems((current) => {
      if (!afterId) return [...current, next];
      const position = current.findIndex((item) => item.id === afterId);
      return [...current.slice(0, position + 1), next, ...current.slice(position + 1)];
    });
  }

  async function selectImage(file: File | null) {
    setImageFile(file);
    setImageSuggestedTitle("");
    setImageAnalysisMessage("");
    if (!file) { setImageAnalysisState("idle"); return; }
    setImageAnalysisState("analyzing");
    setImageAnalysisMessage("Preparing a safe AI copy of the picture...");
    try {
      const previewFile = await prepareImagePreview(file);
      const preparedSize = `${Math.max(1, Math.round(previewFile.size / 1_000))} KB`;
      if (!tenantId) { setImageAnalysisState("error"); setImageAnalysisMessage(`Picture prepared for AI (${preparedSize}). The secure workspace is still loading.`); return; }
      if (!mediaAnalysisConfigured) { setImageAnalysisState("error"); setImageAnalysisMessage(`Picture prepared for AI (${preparedSize}). AI image reading needs setup.`); return; }
      setImageAnalysisMessage(`Picture prepared (${preparedSize}). AI is reading the text and understanding the picture...`);
      const form = new FormData();
      form.set("tenantId", tenantId);
      form.set("image", previewFile, previewFile.name);
      const response = await fetch("/api/media/preview", { method: "POST", body: form });
      const result = await readJson<{ analysis?: { title: string; note: string }; error?: { code?: string; message?: string } }>(response);
      if (!response.ok || !result.analysis) throw new Error(result.error?.message || "AI could not read this picture.");
      setImageSuggestedTitle(result.analysis.title);
      setDraft((current) => current.trim() ? `${current.trim()}\n\n${result.analysis?.note || ""}` : result.analysis?.note || current);
      setImageAnalysisState("ready");
      setImageAnalysisMessage("AI read the picture and placed the result in the caption field. You can edit it before saving.");
    } catch (error) {
      setImageAnalysisState("error");
      setImageAnalysisMessage(error instanceof Error ? error.message : "AI could not read this picture.");
    }
  }

  async function submit() {
    let media: ComposerSubmission["media"];
    if (entryType === "image" && imageFile) media = { blob: imageFile, filename: imageFile.name, kind: "image" };
    if (entryType === "drawing" && drawingData) media = { blob: await (await fetch(drawingData)).blob(), filename: "drawing.png", kind: "drawing" };
    if (entryType === "audio" && audioBlob) media = { blob: audioBlob, filename: audioFilename, kind: "audio" };
    if (!media && attachmentFile) media = {
      blob: attachmentFile,
      filename: attachmentFile.name,
      kind: attachmentFile.type.startsWith("image/") ? "image" : "file",
    };
    const needsEditorReview = ["text", "audio"].includes(entryType) && Boolean(draft.trim()) && lastPolishedDraft !== draft.trim();
    if (needsEditorReview) {
      if (!tenantId) { setEditorMessage("The secure workspace is still loading."); return; }
      setSaving(true);
      setEditorMessage("AI is correcting spelling and grammar, then saving your entry...");
      const response = await fetch("/api/text/edit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId, body: draft }) });
      const result = await readJson<{ edit?: { text: string }; error?: { message?: string } }>(response);
      if (!response.ok || !result.edit) { setSaving(false); setEditorMessage(result.error?.message || "AI could not edit the text. Your draft has not been saved."); return; }
      setDraft(result.edit.text);
      setLastPolishedDraft(result.edit.text.trim());
      setEditorMessage("AI corrected the text. Saving it to Recent Entries...");
      const saved = await onSave({ entryType, body: result.edit.text, listItems, energyScore, emotions, labels, flagIds: selectedFlags.map((flag) => flag.id), suggestedTitle: imageSuggestedTitle || undefined, imageAnalysisReady: false, textEditReady: true, visibility, collaboratorIds: selectedCollaborators, teamIds: selectedTeams, media });
      setSaving(false);
      if (!saved) {
        setEditorMessage("AI corrected the text, but the entry was not saved. Press Save to try again.");
        window.setTimeout(() => textareaRef.current?.focus(), 50);
        return;
      }
      resetComposer();
      return;
    }
    setSaving(true);
    const saved = await onSave({ entryType, body: draft, listItems, energyScore, emotions, labels, flagIds: selectedFlags.map((flag) => flag.id), suggestedTitle: imageSuggestedTitle || undefined, imageAnalysisReady: entryType === "image" && imageAnalysisState === "ready", textEditReady: ["text", "audio"].includes(entryType) && lastPolishedDraft === draft.trim(), visibility, collaboratorIds: selectedCollaborators, teamIds: selectedTeams, media });
    setSaving(false);
    if (!saved) return;
    resetComposer();
  }

  function resetComposer() {
    setDraft("");
    setListItems([{ id: clientId(), text: "", checked: false }]);
    setEnergyScore(null);
    setEmotions([]);
    setImageFile(null);
    setImageAnalysisState("idle");
    setImageAnalysisMessage("");
    setImageSuggestedTitle("");
    setAttachmentFile(null);
    setDrawingData(null);
    setAudioBlob(null);
    setAudioRecording(false);
    setAudioTranscribing(false);
    setLabels([]);
    setLabelOpen(false);
    setSelectedFlags([]);
    setFlagOpen(false);
    setLastPolishedDraft("");
    setEditorMessage("");
    setSharingOpen(false);
    setVisibility("private");
    setSelectedCollaborators([]);
    setSelectedTeams([]);
  }

  const modeOptions: Array<{ type: EntryType; label: string; icon: IconName }> = [
    { type: "text", label: "Text", icon: "note" },
    { type: "list", label: "List", icon: "check" },
    { type: "image", label: "Image", icon: "image" },
    { type: "audio", label: "Audio", icon: "mic" },
    { type: "drawing", label: "Drawing", icon: "pencil" },
    { type: "check-in", label: "Check-in", icon: "heart" },
  ];

  function selectEntryType(type: EntryType) {
    if (type === "audio") {
      if (entryType !== "audio") onEntryTypeChange("audio");
      audioRecorderRef.current?.toggle();
      return;
    }
    audioRecorderRef.current?.stop();
    onEntryTypeChange(type);
  }

  return (
    <>
      <section className="welcome-row">
        <div>
          <p className="eyebrow">SATURDAY, AUGUST 22</p>
          <p className="conscious-log-promise">Conscious Log turns the thoughts, worries, decisions, and unfinished business taking up space in your head into a living personal record that remembers what matters and helps you make sense of what comes next. <button onClick={() => setVideoOpen(true)} type="button">Video <Icon name="arrow" size={13} /></button></p>
          <h1>Good morning, {firstName}.</h1>
          <p>Make a little room for what is on your mind.</p>
        </div>
        <div className="streak-pill">
          <span>7</span>
          <div>
            <strong>day rhythm</strong>
            <small>Three entries this week</small>
          </div>
        </div>
      </section>

      <div className="dashboard-grid">
        <div className="main-column">
          <section className={`capture-card ${composerRequest ? "expanded" : ""}`} ref={captureRef}>
            <div className="capture-card-top">
              <div>
                <p className="section-kicker">QUICK CAPTURE</p>
                <h2>What has your attention?</h2>
              </div>
              <button aria-expanded={sharingOpen} className={`private-badge ${visibility !== "private" ? "shared" : ""}`} onClick={() => setSharingOpen((open) => !open)} type="button">
                <Icon name={visibility === "private" ? "lock" : "users"} size={14} />
                {visibility === "private" ? "Private" : visibility === "tenant" ? "Organization" : `${selectedCollaborators.length + selectedTeams.length} selected`}
                <Icon name="chevron" size={12} />
              </button>
            </div>
            {sharingOpen && (
              <div className="composer-sharing-panel">
                <div className="sharing-heading"><div><strong>Who can see this entry?</strong><span>Private is the default. Change it before saving when you want to share.</span></div><button aria-label="Close sharing settings" onClick={() => setSharingOpen(false)} type="button"><Icon name="close" size={15} /></button></div>
                <div className="visibility-options">
                  <button aria-pressed={visibility === "private"} className={visibility === "private" ? "active" : ""} onClick={() => { setVisibility("private"); setSelectedCollaborators([]); setSelectedTeams([]); }} type="button"><Icon name="lock" size={16} /><span><strong>Private</strong><small>Only you</small></span></button>
                  <button aria-pressed={visibility === "shared"} className={visibility === "shared" ? "active" : ""} onClick={() => setVisibility("shared")} type="button"><Icon name="user-plus" size={16} /><span><strong>People or teams</strong><small>Choose below</small></span></button>
                  <button aria-pressed={visibility === "tenant"} className={visibility === "tenant" ? "active" : ""} onClick={() => { setVisibility("tenant"); setSelectedCollaborators([]); setSelectedTeams([]); }} type="button"><Icon name="users" size={16} /><span><strong>Organization</strong><small>Every active member</small></span></button>
                </div>
                {visibility === "shared" && <div className="share-targets">
                  <div><strong>Teams</strong>{teams.length ? teams.map((team) => <label key={team.id}><input checked={selectedTeams.includes(team.id)} onChange={(event) => setSelectedTeams((current) => event.target.checked ? [...new Set([...current, team.id])] : current.filter((id) => id !== team.id))} type="checkbox" /><span>{team.name}<small>{team.memberIds.length} member{team.memberIds.length === 1 ? "" : "s"}</small></span></label>) : <p>Create a team in Admin to share with a group.</p>}</div>
                  <div><strong>People</strong>{members.length ? members.map((member) => <label key={member.userId}><input checked={selectedCollaborators.includes(member.userId)} onChange={(event) => setSelectedCollaborators((current) => event.target.checked ? [...new Set([...current, member.userId])] : current.filter((id) => id !== member.userId))} type="checkbox" /><span>{member.displayName}<small>{member.email}</small></span></label>) : <p>Accepted members will appear here.</p>}</div>
                </div>}
                {visibility === "shared" && !selectedCollaborators.length && !selectedTeams.length && <p className="sharing-warning">Choose at least one person or team before saving.</p>}
              </div>
            )}
            <div className="entry-tabs" role="tablist" aria-label="Entry type">
              {modeOptions.map((option) => (
                <button
                  aria-selected={entryType === option.type}
                  className={`${entryType === option.type ? "active" : ""}${option.type === "audio" && audioRecording ? " recording" : ""}`}
                  key={option.type}
                  onClick={() => selectEntryType(option.type)}
                  role="tab"
                  type="button"
                >
                  <Icon name={option.icon} size={17} />
                  {option.label}
                </button>
              ))}
            </div>

            {entryType === "list" && (
              <div className="list-editor" aria-label="Checklist editor">
                {listItems.map((item, index) => (
                  <div className="list-editor-row" key={item.id}>
                    <input
                      aria-label={`Mark item ${index + 1} complete`}
                      checked={item.checked}
                      onChange={(event) => changeListItem(item.id, { checked: event.target.checked })}
                      type="checkbox"
                    />
                    <input
                      aria-label={`List item ${index + 1}`}
                      autoFocus={index === listItems.length - 1 && index > 0}
                      onChange={(event) => changeListItem(item.id, { text: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") { event.preventDefault(); addListItem(item.id); }
                        if (event.key === "Backspace" && !item.text && listItems.length > 1) setListItems((current) => current.filter((candidate) => candidate.id !== item.id));
                      }}
                      placeholder={index ? "Another item" : "Add a list item"}
                      value={item.text}
                    />
                    <button aria-label={`Delete item ${index + 1}`} disabled={listItems.length === 1} onClick={() => setListItems((current) => current.filter((candidate) => candidate.id !== item.id))} type="button"><Icon name="close" size={15} /></button>
                  </div>
                ))}
                <button className="add-list-item" onClick={() => addListItem()} type="button"><Icon name="plus" size={15} /> Add item</button>
              </div>
            )}

            {entryType === "image" && (
              <div className="media-composer">
                {imageFile ? (
                  <div className="image-preview"><img alt="Selected upload preview" src={imageUrl} /><button aria-label="Remove image" onClick={() => selectImage(null)} type="button"><Icon name="close" size={16} /></button><span>{imageFile.name}</span></div>
                ) : (
                  <div className="image-source-grid">
                    <label className="file-drop"><Icon name="camera" size={28} /><strong>Take photo</strong><span>Open the mobile camera</span><input accept="image/*" capture="environment" onChange={(event) => selectImage(event.target.files?.[0] ?? null)} type="file" /></label>
                    <label className="file-drop"><Icon name="image" size={28} /><strong>Upload image</strong><span>Choose from this device</span><input accept="image/jpeg,image/png,image/webp" onChange={(event) => selectImage(event.target.files?.[0] ?? null)} type="file" /></label>
                  </div>
                )}
                <p className={`ai-processing-note ${imageAnalysisState === "ready" ? "ready" : imageAnalysisState === "error" ? "setup" : ""}`}><Icon name="spark" size={15} />{imageAnalysisMessage || (mediaAnalysisConfigured ? "AI will read visible text and place its understanding in the caption field." : "AI processing needs setup. The image will still be saved.")}</p>
              </div>
            )}

            {entryType === "drawing" && <DrawingPad onChange={setDrawingData} resetKey={drawingData === null ? 1 : 0} />}

            <div hidden={entryType !== "audio"}>
              <AudioRecorder
                tenantId={tenantId}
                onAudioChange={(blob, filename) => { setAudioBlob(blob); setAudioFilename(filename); }}
                onRecordingChange={setAudioRecording}
                onTranscribingChange={setAudioTranscribing}
                onTranscript={(text) => setDraft((current) => `${current}${current.trim() ? " " : ""}${text}`)}
                ref={audioRecorderRef}
              />
            </div>

            {entryType === "check-in" && (
              <div className="checkin-fields">
                <div>
                  <span>Energy</span>
                  <div className="scale-row" aria-label="Energy scale">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button aria-pressed={energyScore === value} className={energyScore === value ? "selected" : ""} key={value} onClick={() => setEnergyScore((current) => current === value ? null : value)} type="button">
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span>Right now</span>
                  <div className="emotion-row">
                    {["Clear", "Steady", "Tense", "Tired"].map((emotion) => (
                      <button aria-pressed={emotions.includes(emotion)} className={emotions.includes(emotion) ? "selected" : ""} key={emotion} onClick={() => setEmotions((current) => current.includes(emotion) ? current.filter((item) => item !== emotion) : [...current, emotion])} type="button">{emotion}</button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {entryType !== "list" && (
              <textarea
                aria-label={entryType === "audio" ? "Audio transcript" : "Entry content"}
                onChange={(event) => { setDraft(event.target.value); if (event.target.value.trim() !== lastPolishedDraft) { setLastPolishedDraft(""); setEditorMessage(""); } }}
                placeholder={entryType === "check-in"
                  ? "What are you noticing right now? (optional)"
                  : entryType === "audio"
                    ? "Add or paste the transcript here..."
                    : entryType === "image"
                      ? "Add a caption or note... (optional)"
                      : entryType === "drawing"
                        ? "Add a note about this drawing... (optional)"
                        : "Write it down before it slips away..."}
                ref={textareaRef}
                value={draft}
              />
            )}

            {attachmentFile && <div className="attachment-chip"><Icon name="paperclip" size={15} /><span>{attachmentFile.name} · AI summary after upload</span><button aria-label="Remove attachment" onClick={() => setAttachmentFile(null)} type="button"><Icon name="close" size={14} /></button></div>}
            {attachmentFile && <p className={`ai-processing-note ${mediaAnalysisConfigured ? "ready" : "setup"}`}><Icon name="spark" size={15} />{mediaAnalysisConfigured ? "AI will add a title and summary for this PDF, DOCX, or DOC file." : "AI summary needs setup. The document will still be saved and attached."}</p>}
            {labelOpen && (
              <div className="label-editor category-editor"><CategoryPicker categories={categories} onChange={setLabels} onCreate={onCreateCategory} onRename={onRenameCategory} selected={labels} /></div>
            )}
            <div className="composer-flag-field">
              <button aria-expanded={flagOpen} className={flagOpen || selectedFlags.length ? "active" : ""} onClick={() => setFlagOpen((open) => !open)} type="button"><Icon name="tag" size={15} /> Tags{selectedFlags.length ? ` (${selectedFlags.length})` : ""}<span>⌄</span></button>
              {flagOpen && <div className="composer-flag-dropdown"><div className="option-panel-heading"><div><strong>Tags</strong><span>Select several or create a new tag.</span></div><button aria-label="Close tags" onClick={() => setFlagOpen(false)} type="button"><Icon name="close" size={15} /></button></div><FlagPicker available={flags} onChange={(ids) => setSelectedFlags((current) => ids.map((id) => [...flags, ...current].find((flag) => flag.id === id)).filter((flag): flag is Flag => Boolean(flag)))} onCreate={async (name) => { const flag = await onCreateFlag(name); if (flag) setSelectedFlags((current) => current.some((item) => item.id === flag.id) ? current : [...current, flag]); return flag; }} onDelete={onDeleteFlag} selected={selectedFlags} /></div>}
            </div>
            <div className="capture-actions">
              <div>
                <input ref={attachmentInput} accept="image/*,.pdf,.txt,.md,.doc,.docx" className="visually-hidden" onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)} type="file" />
                <button aria-label="Attach file" className={attachmentFile ? "active" : ""} onClick={() => attachmentInput.current?.click()} type="button"><Icon name="paperclip" /></button>
                <button aria-label={audioRecording ? "Stop audio recording" : "Start audio recording"} aria-pressed={audioRecording} className={`${entryType === "audio" ? "active" : ""}${audioRecording ? " recording" : ""}`} onClick={() => selectEntryType("audio")} type="button"><Icon name="mic" /></button>
                <button aria-label="Choose categories" aria-expanded={labelOpen} className={labelOpen || labels.length ? "active" : ""} onClick={() => setLabelOpen((open) => !open)} title="Categories" type="button"><Icon name="tag" /></button>
              </div>
              <button className="primary-button" disabled={saving || audioRecording || audioTranscribing || (entryType === "image" && imageAnalysisState === "analyzing")} onClick={submit} type="button">
                {audioRecording ? "Stop recording first" : audioTranscribing ? "Transcribing voice..." : entryType === "image" && imageAnalysisState === "analyzing" ? "Reading image..." : saving ? (["text", "audio"].includes(entryType) ? "Correcting and saving..." : "Saving...") : lastPolishedDraft === draft.trim() && Boolean(draft.trim()) ? "Save corrected text" : "Save to my log"}
                <Icon name="arrow" size={17} />
              </button>
            </div>
            {editorMessage && <p className={`editor-review-message ${lastPolishedDraft ? "ready" : ""}`} role="status" aria-live="polite"><Icon name="spark" size={15} />{editorMessage}</p>}
            {saveMessage && <p className="save-confirmation" role="status" aria-live="polite">{saveMessage}</p>}
          </section>

          <section className="recent-section">
            <div className="section-heading-row">
              <div><p className="section-kicker">YOUR LOG</p><h2>Recent entries</h2></div>
              <button type="button">View timeline <Icon name="arrow" size={15} /></button>
            </div>
            <div className="entry-list">
              {entries.length ? entries.map((entry) => (
                <EntryCard categories={categories} entry={entry} flags={flags} key={entry.id} members={members} teams={teams} onAnalyze={onAnalyze} onCreateCategory={onCreateCategory} onCreateFlag={onCreateFlag} onDeleteFlag={onDeleteFlag} onManage={onManage} onRenameCategory={onRenameCategory} onRoute={onRoute} />
              )) : (
                <div className="empty-state"><Icon name="search" size={28} /><h3>No matching entries</h3><p>Try another word or clear the search.</p></div>
              )}
            </div>
          </section>
        </div>

        <aside className="insight-column">
          <QuoteCarousel />

          <section className="insight-card coral">
            <div className="insight-icon"><Icon name="heart" /></div>
            <p className="section-kicker">A QUIET CHECK-IN</p>
            <h2>How is your energy right now?</h2>
            <p>A quick private note can make the next decision feel lighter.</p>
            <button onClick={() => onEntryTypeChange("check-in")} type="button">Start a check-in <Icon name="arrow" size={16} /></button>
          </section>

          <section className="insight-card mint">
            <div className="insight-header"><span className="spark-icon"><Icon name="spark" /></span><span className="evidence-pill">5 source entries</span></div>
            <p className="section-kicker">GENTLE PATTERN</p>
            <h2>Planning first seems to steady the afternoon.</h2>
            <p>This appears across three workdays. It is an observation you can correct or dismiss.</p>
            <div className="confidence-row"><span>Pattern confidence</span><div><i style={{ width: "72%" }} /></div><strong>72%</strong></div>
            <button type="button">Review the pattern <Icon name="arrow" size={16} /></button>
          </section>

          <section className="week-card">
            <div><p className="section-kicker">THIS WEEK</p><h2>Your rhythm</h2></div>
            <div className="week-bars" aria-label="Weekly entry activity">
              {[42, 68, 52, 86, 64, 34, 18].map((height, index) => (
                <div key={index}><i style={{ height: `${height}%` }} /><span>{["M", "T", "W", "T", "F", "S", "S"][index]}</span></div>
              ))}
            </div>
            <div className="week-summary"><span><b>12</b> entries</span><span><b>4</b> check-ins</span><span><b>3</b> routes</span></div>
          </section>
        </aside>
      </div>
      {videoOpen && <div className="video-modal-backdrop" onMouseDown={() => setVideoOpen(false)} role="presentation"><section aria-label="Conscious Log overview video" aria-modal="true" className="video-modal" onMouseDown={(event) => event.stopPropagation()} role="dialog"><div><strong>Clutter to Action</strong><button aria-label="Close video and return to Today" onClick={() => setVideoOpen(false)} type="button"><Icon name="close" size={18} /></button></div><iframe allow="autoplay; encrypted-media" allowFullScreen src="https://drive.google.com/file/d/1ceqPcA1g_T6TI7igko4E0rZKBa5jsoNw/preview" title="Clutter to Action" /></section></div>}
    </>
  );
}

function QuoteCarousel() {
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const quote = quoteSlides[quoteIndex];

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const randomValues = new Uint32Array(1);
      window.crypto.getRandomValues(randomValues);
      setQuoteIndex(randomValues[0] % quoteSlides.length);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setQuoteIndex((current) => (current + 1) % quoteSlides.length), 5000);
    return () => window.clearInterval(timer);
  }, [paused]);

  function showPrevious() {
    setQuoteIndex((current) => (current - 1 + quoteSlides.length) % quoteSlides.length);
  }

  function showNext() {
    setQuoteIndex((current) => (current + 1) % quoteSlides.length);
  }

  const lengthClass = quote.text.length > 230 ? "compact" : quote.text.length > 135 ? "medium" : "short";
  return <section aria-label="Favorite quote rotation" className="quote-carousel-card">
    <div className="quote-carousel-top"><span className="quote-mark" aria-hidden="true">“</span><div><p>FAVORITE QUOTES</p><span>From the 199-slide collection</span></div></div>
    <div className="quote-carousel-content" key={`${quote.slide}-${quoteIndex}`}>
      <span>{quote.category}</span>
      <blockquote className={lengthClass}>{quote.text}</blockquote>
      {quote.author && <cite>{quote.author}</cite>}
    </div>
    <div className="quote-carousel-footer">
      <span>Slide {quote.slide} · Item {quoteIndex + 1} of {quoteSlides.length}</span>
      <div><button aria-label="Previous quote" onClick={showPrevious} type="button"><Icon name="arrow" size={15} /></button><button aria-label={paused ? "Resume quote rotation" : "Pause quote rotation"} aria-pressed={paused} onClick={() => setPaused((current) => !current)} type="button">{paused ? "▶" : "Ⅱ"}</button><button aria-label="Next quote" onClick={showNext} type="button"><Icon name="arrow" size={15} /></button></div>
    </div>
    {!paused && <div className="quote-progress" key={`progress-${quoteIndex}`} aria-hidden="true"><i /></div>}
  </section>;
}

function EntryCard({ categories = [], entry, flags = [], members = [], teams = [], onAnalyze, onCreateCategory, onCreateFlag, onDeleteFlag, onManage, onRenameCategory, onRoute, tile = false }: { categories?: Category[]; entry: Entry; flags?: Flag[]; members?: Member[]; teams?: Team[]; onAnalyze: (entry: Entry) => void; onCreateCategory: (name: string) => Promise<Category | null>; onCreateFlag: (name: string) => Promise<Flag | null>; onDeleteFlag: (flag: Flag) => Promise<boolean>; onManage: (entry: Entry, action: CardAction, value?: string | null) => void; onRenameCategory: (category: Category, name: string) => Promise<boolean>; onRoute: (entry: Entry) => void; tile?: boolean }) {
  const [panelOpen, setPanelOpen] = useState<"background" | "reminder" | "collaborator" | "categories" | "flags" | "more" | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(entry.title);
  const [editBody, setEditBody] = useState(entry.body);
  const [removeAttachment, setRemoveAttachment] = useState(false);
  const [reminderAt, setReminderAt] = useState(entry.reminderAt?.slice(0, 16) ?? "");
  const [reminderLocation, setReminderLocation] = useState(entry.reminderLocation ?? "");
  const [selectedCollaborators, setSelectedCollaborators] = useState(entry.collaboratorIds ?? []);
  const [selectedTeams, setSelectedTeams] = useState(entry.teamIds ?? []);
  const [shareVisibility, setShareVisibility] = useState<EntryVisibility>(entry.visibility ?? "private");
  const icon: IconName = entry.type === "list" ? "check" : entry.type === "image" ? "image" : entry.type === "drawing" ? "pencil" : entry.type === "audio" ? "mic" : entry.type === "check-in" ? "heart" : "note";
  const backgrounds: Array<{ key: NonNullable<Entry["backgroundKey"]>; label: string }> = [
    { key: "plain", label: "Plain" }, { key: "mint", label: "Mint" }, { key: "sand", label: "Sand" }, { key: "rose", label: "Rose" },
    { key: "lavender", label: "Lavender" }, { key: "sky", label: "Sky" }, { key: "confetti", label: "Confetti" }, { key: "leaves", label: "Leaves" },
  ];
  function togglePanel(panel: typeof panelOpen) {
    setPanelOpen((current) => current === panel ? null : panel);
  }
  function saveReminder() {
    const at = reminderAt ? new Date(reminderAt).toISOString() : "";
    onManage(entry, "reminder", JSON.stringify({ at, location: reminderLocation.trim() }));
    setPanelOpen(null);
  }
  function saveSharing() {
    onManage(entry, "sharing", JSON.stringify({ visibility: shareVisibility, collaboratorIds: selectedCollaborators, teamIds: selectedTeams }));
    setPanelOpen(null);
  }
  function openEditor() {
    setEditTitle(entry.title);
    setEditBody(entry.body);
    setRemoveAttachment(false);
    setReaderOpen(false);
    setPanelOpen(null);
    setEditOpen(true);
  }
  function saveEdit() {
    const title = editTitle.trim();
    if (!title) return;
    onManage(entry, "edit", JSON.stringify({ title, body: editBody.trim() }));
    if (removeAttachment && entry.mediaId) onManage(entry, "remove_attachment", entry.mediaId);
    setEditOpen(false);
  }
  const hasOverflow = tile && (entry.title.length > 70 || entry.body.length > 170 || entry.body.split("\n").length > 5);
  return (
    <article className={`entry-card ${tile ? "keep-card" : ""} bg-${entry.backgroundKey || "plain"} ${entry.pinned ? "pinned" : ""}`}>
      {tile && <div className="card-top-actions"><button aria-label={entry.pinned ? "Unpin entry" : "Pin entry"} className={entry.pinned ? "active" : ""} onClick={() => onManage(entry, "pin", entry.pinned ? "off" : "on")} title={entry.pinned ? "Unpin" : "Pin"} type="button"><Icon name="pin" size={17} /><span>{entry.pinned ? "Pinned" : "Pin"}</span></button></div>}
      <div className={`entry-type-icon ${entry.type}`}><Icon name={icon} /></div>
      <div className="entry-content">
        <div className="entry-title-row"><h3>{entry.title}</h3><time>{entry.time}</time></div>
        {entry.type === "list" ? (
          <div className="checklist-preview">{entry.body.split("\n").slice(0, 3).map((item, index) => (<span key={`${item}-${index}`}><i className={entry.listChecked?.[index] ? "checked" : ""} />{item}</span>))}</div>
        ) : entry.mediaKind === "image" || entry.mediaKind === "drawing" ? (
          <div className="entry-media-preview">{entry.mediaUrl && <img alt="" src={entry.mediaUrl} />}<p>{entry.body || entry.mediaFilename}</p></div>
        ) : entry.mediaKind === "audio" ? (
          <div className="entry-audio-preview"><Icon name="mic" size={16} /><span>{entry.body || "Recorded voice note"}</span></div>
        ) : (<p>{entry.body}</p>)}
        {entry.mediaKind === "file" && entry.mediaUrl && <a className="entry-attachment" href={entry.mediaUrl} rel="noreferrer" target="_blank"><Icon name="paperclip" size={15} /><span>{entry.mediaFilename || "Open attachment"}</span></a>}
        {hasOverflow && <button className="entry-see-more" onClick={() => setReaderOpen(true)} type="button">See More</button>}
        {entry.analysisStatus && <div className={`analysis-status ${entry.analysisStatus}`}><span><Icon name={entry.analysisStatus === "analyzed" ? "check" : "spark"} size={14} />{analysisStatusLabel(entry)}</span>{["AI_CREDITS_EXHAUSTED", "credit_balance_exhausted"].includes(entry.analysisErrorCode || "") && <a href="https://platform.openai.com/settings/organization/billing/overview" rel="noreferrer" target="_blank">Add API credits</a>}{entry.mediaId && ["pending", "configuration_required", "failed"].includes(entry.analysisStatus) && <button onClick={() => onAnalyze(entry)} type="button">Try AI analysis</button>}</div>}
        <div className="entry-meta">
          {entry.classification && <span className="classification-label"><Icon name="lock" size={11} /> {entry.classification}</span>}
          {entry.labels.map((label) => <span key={label}>{label}</span>)}
          {entry.flags.map((flag) => <span className={`entry-flag flag-${flag.color}`} key={flag.id}>{flag.name}{!flag.active ? " (retired)" : ""}</span>)}
          {!tile && <button aria-expanded={panelOpen === "flags"} className="entry-category-edit entry-flag-edit" onClick={() => togglePanel("flags")} type="button"><Icon name="tag" size={12} /> Tags{entry.flags.length ? ` (${entry.flags.length})` : ""} ⌄</button>}
          {!tile && <button className="entry-category-edit" onClick={() => togglePanel("categories")} type="button"><Icon name="tag" size={12} /> Categories</button>}
          {!tile && <button className="entry-category-edit" onClick={openEditor} type="button"><Icon name="pencil" size={12} /> Edit entry</button>}
          {!tile && <button className="entry-category-edit" onClick={() => onManage(entry, "archive", entry.archived ? "off" : "on")} type="button"><Icon name="archive" size={12} /> {entry.archived ? "Unarchive" : "Archive"}</button>}
          {entry.destination && <span className="routed-label"><Icon name="route" size={13} /> {entry.destination}</span>}
          {(entry.reminderAt || entry.reminderLocation) && <span><Icon name="clock" size={12} /> {entry.reminderAt ? formatReminder(entry.reminderAt) : entry.reminderLocation}</span>}
          {entry.collaboratorIds?.length ? <span><Icon name="user-plus" size={12} /> {entry.collaboratorIds.length} collaborator{entry.collaboratorIds.length === 1 ? "" : "s"}</span> : null}
          {entry.teamIds?.length ? <span><Icon name="users" size={12} /> {entry.teamIds.length} team{entry.teamIds.length === 1 ? "" : "s"}</span> : null}
          {entry.visibility === "tenant" ? <span><Icon name="users" size={12} /> Organization</span> : entry.visibility === "private" ? <span><Icon name="lock" size={12} /> Only you</span> : null}
        </div>
      </div>
      <button className="route-button" onClick={() => onRoute(entry)} type="button">{entry.state === "routed" ? "View route" : "Route"}<Icon name="arrow" size={15} /></button>
      {tile && <div className="keep-card-actions" aria-label="Card options">
        <button aria-expanded={panelOpen === "flags"} aria-label="Edit tags" className={`timeline-tags-action ${panelOpen === "flags" || entry.flags.length ? "active" : ""}`} onClick={() => togglePanel("flags")} title="Tags" type="button"><Icon name="tag" size={17} /><span>Tags{entry.flags.length ? ` (${entry.flags.length})` : ""}</span></button>
        <button aria-expanded={panelOpen === "categories"} aria-label="Edit categories" className={panelOpen === "categories" ? "active" : ""} onClick={() => togglePanel("categories")} title="Categories" type="button"><Icon name="tag" size={17} /></button>
        <button aria-expanded={panelOpen === "background"} aria-label="Choose background" className={panelOpen === "background" ? "active" : ""} onClick={() => togglePanel("background")} title="Background options" type="button"><Icon name="palette" size={17} /></button>
        <button aria-expanded={panelOpen === "reminder"} aria-label="Set reminder" className={entry.reminderAt || entry.reminderLocation ? "active" : ""} onClick={() => togglePanel("reminder")} title="Remind me" type="button"><Icon name="clock" size={17} /></button>
        <button aria-expanded={panelOpen === "collaborator"} aria-label="Choose collaborators" className={entry.shared ? "active" : ""} onClick={() => togglePanel("collaborator")} title="Collaborator" type="button"><Icon name="user-plus" size={17} /></button>
        <button aria-label={entry.archived ? "Unarchive entry" : "Archive entry"} className="archive-action" onClick={() => onManage(entry, "archive", entry.archived ? "off" : "on")} title={entry.archived ? "Unarchive" : "Archive"} type="button"><Icon name="archive" size={17} /><span>{entry.archived ? "Unarchive" : "Archive"}</span></button>
        <div className="card-more-wrap">
          <button aria-expanded={panelOpen === "more"} aria-label="More options" onClick={() => togglePanel("more")} title="More" type="button"><Icon name="more" size={17} /></button>
          {panelOpen === "more" && <div className="card-more-menu">
            <button onClick={openEditor} type="button"><Icon name="pencil" size={15} /> Edit entry</button>
            <button onClick={() => setPanelOpen("categories")} type="button"><Icon name="tag" size={15} /> Edit categories</button>
            <button onClick={() => setPanelOpen("flags")} type="button"><Icon name="tag" size={15} /> Edit tags</button>
            <button onClick={() => { onManage(entry, "copy"); setPanelOpen(null); }} type="button"><Icon name="copy" size={15} /> Make a copy</button>
            <button onClick={() => { onManage(entry, "archive", entry.archived ? "off" : "on"); setPanelOpen(null); }} type="button"><Icon name="archive" size={15} /> {entry.archived ? "Unarchive" : "Archive"}</button>
            <button className="danger" onClick={() => { if (window.confirm(`Delete “${entry.title}”?`)) onManage(entry, "delete"); setPanelOpen(null); }} type="button"><Icon name="trash" size={15} /> Delete</button>
          </div>}
        </div>
      </div>}
      {panelOpen === "categories" && <div className="card-option-panel category-card-panel"><div className="option-panel-heading"><strong>Categories</strong><button aria-label="Close categories" onClick={() => setPanelOpen(null)} type="button"><Icon name="close" size={15} /></button></div><CategoryPicker categories={categories} onChange={(names) => onManage(entry, "categories", JSON.stringify(names))} onCreate={onCreateCategory} onRename={onRenameCategory} selected={entry.labels} /></div>}
      {panelOpen === "flags" && <div className="card-option-panel flag-card-panel"><div className="option-panel-heading"><div><strong>Tags</strong><span>Select several, create a new one, or retire a tag.</span></div><button aria-label="Close tags" onClick={() => setPanelOpen(null)} type="button"><Icon name="close" size={15} /></button></div><FlagPicker available={flags} onChange={(ids) => onManage(entry, "flags", JSON.stringify(ids))} onCreate={onCreateFlag} onDelete={onDeleteFlag} selected={entry.flags} /></div>}
      {tile && panelOpen === "background" && <div className="card-option-panel background-panel"><div className="option-panel-heading"><strong>Background options</strong><button aria-label="Close background choices" onClick={() => setPanelOpen(null)} type="button"><Icon name="close" size={15} /></button></div><div className="background-choices">{backgrounds.map((background) => <button aria-label={`Use ${background.label} background`} className={`background-choice bg-${background.key} ${entry.backgroundKey === background.key ? "selected" : ""}`} key={background.key} onClick={() => { onManage(entry, "background", background.key); setPanelOpen(null); }} title={background.label} type="button"><span /> <small>{background.label}</small></button>)}</div></div>}
      {tile && panelOpen === "reminder" && <div className="card-option-panel"><div className="option-panel-heading"><strong>Remind me</strong><button aria-label="Close reminder" onClick={() => setPanelOpen(null)} type="button"><Icon name="close" size={15} /></button></div><label className="card-option-field"><span>Date and time</span><input onChange={(event) => setReminderAt(event.target.value)} type="datetime-local" value={reminderAt} /></label><label className="card-option-field"><span>Location (optional)</span><input onChange={(event) => setReminderLocation(event.target.value)} placeholder="Office, home, or an address" value={reminderLocation} /></label><div className="card-option-buttons"><button onClick={() => { setReminderAt(""); setReminderLocation(""); onManage(entry, "reminder", JSON.stringify({ at: "", location: "" })); setPanelOpen(null); }} type="button">Clear</button><button className="primary" disabled={!reminderAt && !reminderLocation.trim()} onClick={saveReminder} type="button">Save reminder</button></div></div>}
      {tile && panelOpen === "collaborator" && <div className="card-option-panel sharing-card-panel"><div className="option-panel-heading"><strong>Sharing and privacy</strong><button aria-label="Close sharing" onClick={() => setPanelOpen(null)} type="button"><Icon name="close" size={15} /></button></div><div className="card-visibility-options"><button className={shareVisibility === "private" ? "active" : ""} onClick={() => { setShareVisibility("private"); setSelectedCollaborators([]); setSelectedTeams([]); }} type="button">Only me</button><button className={shareVisibility === "shared" ? "active" : ""} onClick={() => setShareVisibility("shared")} type="button">People or teams</button><button className={shareVisibility === "tenant" ? "active" : ""} onClick={() => { setShareVisibility("tenant"); setSelectedCollaborators([]); setSelectedTeams([]); }} type="button">Organization</button></div>{shareVisibility === "shared" && <div className="collaborator-choices"><strong className="choice-group-title">Teams</strong>{teams.length ? teams.map((team) => <label key={team.id}><input checked={selectedTeams.includes(team.id)} onChange={(event) => setSelectedTeams((current) => event.target.checked ? [...new Set([...current, team.id])] : current.filter((id) => id !== team.id))} type="checkbox" /><span><strong>{team.name}</strong><small>{team.memberIds.length} member{team.memberIds.length === 1 ? "" : "s"}</small></span></label>) : <p className="card-option-empty">Create a team in Admin to share with a group.</p>}<strong className="choice-group-title">People</strong>{members.length ? members.map((member) => <label key={member.userId}><input checked={selectedCollaborators.includes(member.userId)} onChange={(event) => setSelectedCollaborators((current) => event.target.checked ? [...new Set([...current, member.userId])] : current.filter((id) => id !== member.userId))} type="checkbox" /><span><strong>{member.displayName}</strong><small>{member.email} · {member.role}</small></span></label>) : <p className="card-option-empty">Invite a workspace member from Admin before sharing this entry.</p>}</div>}<div className="card-option-buttons"><button onClick={() => { setShareVisibility("private"); setSelectedCollaborators([]); setSelectedTeams([]); onManage(entry, "sharing", JSON.stringify({ visibility: "private", collaboratorIds: [], teamIds: [] })); setPanelOpen(null); }} type="button">Make private</button><button className="primary" disabled={shareVisibility === "shared" && !selectedCollaborators.length && !selectedTeams.length} onClick={saveSharing} type="button">Save sharing</button></div></div>}
      {readerOpen && <div className="modal-backdrop entry-reader-backdrop" onMouseDown={() => setReaderOpen(false)} role="presentation"><section aria-label={`Read ${entry.title}`} aria-modal="true" className="entry-reader-modal" onMouseDown={(event) => event.stopPropagation()} role="dialog"><div className="modal-header"><div><p className="section-kicker">FULL ENTRY</p><h2>{entry.title}</h2></div><button aria-label="Close full entry" onClick={() => setReaderOpen(false)} type="button"><Icon name="close" size={17} /></button></div><div className="entry-reader-scroll">{(entry.mediaKind === "image" || entry.mediaKind === "drawing") && entry.mediaUrl && <img alt={entry.mediaFilename || entry.title} src={entry.mediaUrl} />}<p>{entry.body}</p>{entry.mediaKind === "file" && entry.mediaUrl && <a className="entry-attachment" href={entry.mediaUrl} rel="noreferrer" target="_blank"><Icon name="paperclip" size={15} />{entry.mediaFilename || "Open attachment"}</a>}</div><div className="modal-actions"><button onClick={() => setReaderOpen(false)} type="button">Close</button><button className="primary-button" onClick={openEditor} type="button"><Icon name="pencil" size={15} /> Edit entry</button></div></section></div>}
      {editOpen && <div className="modal-backdrop" onMouseDown={() => setEditOpen(false)} role="presentation"><section aria-label={`Edit ${entry.title}`} aria-modal="true" className="entry-edit-modal" onMouseDown={(event) => event.stopPropagation()} role="dialog"><div className="modal-header"><div><p className="section-kicker">EDIT SAVED ENTRY</p><h2>Edit title and content</h2></div><button aria-label="Close editor" onClick={() => setEditOpen(false)} type="button"><Icon name="close" size={17} /></button></div><label className="entry-edit-field"><span>Title</span><input maxLength={160} onChange={(event) => setEditTitle(event.target.value)} value={editTitle} /></label><label className="entry-edit-field"><span>Body</span><textarea maxLength={100000} onChange={(event) => setEditBody(event.target.value)} rows={10} value={editBody} /></label>{entry.mediaId && <label className="remove-attachment-choice"><input checked={removeAttachment} onChange={(event) => setRemoveAttachment(event.target.checked)} type="checkbox" /><span><strong>Remove {entry.mediaKind === "image" ? "picture" : "attachment"}</strong><small>{entry.mediaFilename || "Attached media"} will no longer appear on this entry.</small></span></label>}<div className="modal-actions"><button onClick={() => setEditOpen(false)} type="button">Cancel</button><button className="primary-button" disabled={!editTitle.trim()} onClick={saveEdit} type="button">Save changes</button></div></section></div>}
    </article>
  );
}

function analysisStatusLabel(entry: Entry) {
  if (entry.analysisStatus === "analyzed") return entry.mediaKind === "file" ? "AI document summary ready" : "AI image description ready";
  if (entry.analysisStatus === "configuration_required") return "AI setup required. File saved.";
  if (["AI_CREDITS_EXHAUSTED", "credit_balance_exhausted"].includes(entry.analysisErrorCode || "")) return "OpenAI API credits are exhausted";
  if (entry.analysisErrorCode === "AI_RATE_LIMITED") return "AI is temporarily rate limited";
  if (entry.analysisErrorCode === "AI_KEY_INVALID") return "OpenAI API key needs attention";
  if (entry.analysisErrorCode === "AI_CONNECTION_FAILED") return "AI connection failed. File saved.";
  if (entry.analysisStatus === "failed") return "AI analysis needs attention";
  if (entry.analysisStatus === "uploading") return "Uploading attachment";
  if (entry.analysisStatus === "analyzing") return "AI is reviewing this attachment";
  return "Awaiting AI analysis";
}

function CategoryPicker({ categories, onChange, onCreate, onRename, selected }: { categories: Category[]; onChange: (names: string[]) => void; onCreate: (name: string) => Promise<Category | null>; onRename: (category: Category, name: string) => Promise<boolean>; selected: string[] }) {
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  async function addCategory() {
    const value = newName.trim();
    if (!value) return;
    setBusy(true);
    const category = await onCreate(value);
    setBusy(false);
    if (category) {
      if (!selected.some((name) => name.toLowerCase() === category.name.toLowerCase())) onChange([...selected, category.name]);
      setNewName("");
    }
  }
  async function rename(category: Category) {
    const value = window.prompt("Rename category", category.name)?.trim();
    if (!value || value === category.name) return;
    const changed = await onRename(category, value);
    if (changed && selected.includes(category.name)) onChange(selected.map((name) => name === category.name ? value : name));
  }
  return <div className="category-picker"><div className="category-picker-list">{categories.length ? categories.map((category) => <div className="category-choice" key={category.id}><label><input checked={selected.includes(category.name)} onChange={(event) => onChange(event.target.checked ? [...selected, category.name] : selected.filter((name) => name !== category.name))} type="checkbox" /><span>{category.name}</span></label><button aria-label={`Rename ${category.name}`} onClick={() => rename(category)} title="Rename category" type="button"><Icon name="pencil" size={13} /></button></div>) : <p>No categories yet. Add the first one below.</p>}</div><div className="category-add"><input maxLength={40} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCategory(); } }} placeholder="New category, for example Project" value={newName} /><button disabled={busy || !newName.trim()} onClick={addCategory} type="button">{busy ? "Adding..." : "Add"}</button></div></div>;
}

function FlagPicker({ available, onChange, onCreate, onDelete, selected }: { available: Flag[]; onChange: (ids: string[]) => void; onCreate: (name: string) => Promise<Flag | null>; onDelete: (flag: Flag) => Promise<boolean>; selected: Flag[] }) {
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const selectedIds = selected.map((flag) => flag.id);
  const choices = [...available, ...selected.filter((flag) => !flag.active && !available.some((item) => item.id === flag.id))];
  async function addFlag() {
    const value = newName.trim();
    if (!value) return;
    setBusy(true);
    const flag = await onCreate(value);
    setBusy(false);
    if (flag) {
      if (!selectedIds.includes(flag.id)) onChange([...selectedIds, flag.id]);
      setNewName("");
    }
  }
  async function removeFlag(flag: Flag) {
    if (!window.confirm(`Delete “${flag.name}” from future tag choices? Entries that already use it will keep it.`)) return;
    await onDelete(flag);
  }
  return <div className="flag-picker"><div className="flag-picker-list">{choices.length ? choices.map((flag) => <div className={`flag-choice flag-${flag.color} ${flag.active ? "" : "retired"}`} key={flag.id}><label><input checked={selectedIds.includes(flag.id)} onChange={(event) => onChange(event.target.checked ? [...selectedIds, flag.id] : selectedIds.filter((id) => id !== flag.id))} type="checkbox" /><span>{flag.name}{!flag.active ? <small>Retired, kept on past entries</small> : null}</span></label>{flag.active && <button aria-label={`Delete ${flag.name} tag`} onClick={() => removeFlag(flag)} title="Delete tag" type="button"><Icon name="trash" size={13} /></button>}</div>) : <p>No tags yet. Create the first one below.</p>}</div><div className="category-add"><input maxLength={40} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addFlag(); } }} placeholder="Search or create tags..." value={newName} /><button disabled={busy || !newName.trim()} onClick={addFlag} type="button">{busy ? "Adding..." : "Add tag"}</button></div><p className="flag-history-note">Deleting a tag hides it from future choices. Earlier entries keep their tag history.</p></div>;
}

function DrawingPad({ onChange, resetKey }: { onChange: (value: string | null) => void; resetKey: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#fffdf9";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = 5;
    context.strokeStyle = "#287d75";
  }, [resetKey]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * (canvas.width / bounds.width), y: (event.clientY - bounds.top) * (canvas.height / bounds.height) };
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    drawing.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const next = point(event);
    context.beginPath();
    context.moveTo(next.x, next.y);
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const context = canvasRef.current?.getContext("2d");
    if (!context) return;
    const next = point(event);
    context.lineTo(next.x, next.y);
    context.stroke();
  }

  function finish() {
    if (!drawing.current) return;
    drawing.current = false;
    const canvas = canvasRef.current;
    if (canvas) onChange(canvas.toDataURL("image/png"));
  }

  function clear() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#fffdf9";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#287d75";
    context.lineWidth = 5;
    onChange(null);
  }

  return <div className="drawing-pad"><div><span><Icon name="pencil" size={16} /> Draw with your mouse, pen, or finger</span><button onClick={clear} type="button">Clear canvas</button></div><canvas aria-label="Drawing canvas" height={320} onPointerCancel={finish} onPointerDown={start} onPointerMove={move} onPointerUp={finish} ref={canvasRef} width={900} /></div>;
}

const AudioRecorder = forwardRef<AudioRecorderHandle, { tenantId: string; onAudioChange: (blob: Blob | null, filename: string) => void; onRecordingChange: (recording: boolean) => void; onTranscribingChange: (transcribing: boolean) => void; onTranscript: (text: string) => void }>(function AudioRecorder({ tenantId, onAudioChange, onRecordingChange, onTranscribingChange, onTranscript }, ref) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingRef = useRef(false);
  const audioUrlRef = useRef("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioUrl, setAudioUrl] = useState("");
  const [error, setError] = useState("");
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [transcriptionState, setTranscriptionState] = useState<"idle" | "working" | "ready" | "error">("idle");

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    onRecordingChange(false);
    onTranscribingChange(false);
  }, [onRecordingChange, onTranscribingChange]);

  function updateRecording(next: boolean) {
    recordingRef.current = next;
    setRecording(next);
    onRecordingChange(next);
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser. You can still type or paste a transcript below.");
      return;
    }
    try {
      setError("");
      setPermissionBlocked(false);
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = "";
      setAudioUrl("");
      onAudioChange(null, "voice-note.webm");
      setTranscriptionState("idle");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data); };
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const extension = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
        const filename = `voice-note-${Date.now()}.${extension}`;
        const nextAudioUrl = URL.createObjectURL(blob);
        audioUrlRef.current = nextAudioUrl;
        setAudioUrl(nextAudioUrl);
        onAudioChange(blob, filename);
        stream.getTracks().forEach((track) => track.stop());
        if (!blob.size || !tenantId) {
          setTranscriptionState("error");
          setError("The recording was saved, but transcription could not start. Please try again.");
          return;
        }
        setTranscriptionState("working");
        onTranscribingChange(true);
        try {
          const form = new FormData();
          form.set("tenantId", tenantId);
          form.set("audio", blob, filename);
          const response = await fetch("/api/audio/transcribe", { method: "POST", body: form });
          const result = await readJson<{ transcription?: { text: string }; error?: { message?: string } }>(response);
          if (!response.ok || !result.transcription?.text) throw new Error(result.error?.message || "The voice note could not be transcribed.");
          onTranscript(result.transcription.text);
          setTranscriptionState("ready");
        } catch (transcriptionError) {
          setTranscriptionState("error");
          setError(transcriptionError instanceof Error ? transcriptionError.message : "The recording was saved, but transcription failed.");
        } finally {
          onTranscribingChange(false);
        }
      };
      recorder.start(500);
      setSeconds(0);
      updateRecording(true);
      timerRef.current = setInterval(() => setSeconds((value) => value + 1), 1000);
    } catch {
      setPermissionBlocked(true);
      setError("Microphone access is blocked for this site. Use Grant microphone access below.");
    }
  }

  function stop() {
    recorderRef.current?.stop();
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    updateRecording(false);
  }

  function remove() {
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = "";
    setAudioUrl("");
    setSeconds(0);
    setTranscriptionState("idle");
    onTranscribingChange(false);
    onAudioChange(null, "voice-note.webm");
  }

  useImperativeHandle(ref, () => ({
    stop,
    toggle: () => { if (recordingRef.current) stop(); else void start(); },
  }));

  return <div className="audio-recorder"><div className={`recording-orb ${recording ? "live" : ""}`}><Icon name="mic" size={24} /></div><div><strong>{recording ? `Recording ${formatDuration(seconds)}` : transcriptionState === "working" ? "Transcribing voice..." : audioUrl ? "Recording ready" : permissionBlocked ? "Microphone permission needed" : "Tap Audio to record"}</strong><span>{recording ? "Tap Audio again to stop." : transcriptionState === "working" ? "The transcript will appear below in a moment." : transcriptionState === "ready" ? "Transcript added below. You can edit it before saving." : audioUrl ? "Tap Audio again to record a new voice note." : "Your browser may ask for microphone permission the first time."}</span>{audioUrl && <audio controls src={audioUrl} />}{error && <p>{error}</p>}{permissionBlocked && <div className="microphone-permission-help"><div><button onClick={() => void start()} type="button">Grant microphone access</button><a href="/" rel="noreferrer" target="_blank">Open in a new tab</a></div><details><summary>No permission popup? Show steps</summary><ol><li>Open Conscious Log in a new tab.</li><li>Click the site controls or lock icon beside the browser address.</li><li>Set Microphone to Allow, then reload the page and tap Audio.</li><li>On iPhone or iPad, also check Settings, Safari, Microphone and choose Ask or Allow.</li></ol></details></div>}</div>{audioUrl && !recording && transcriptionState !== "working" && <button onClick={remove} type="button">Remove</button>}</div>;
});

function TimelineView({ categories, entries, flags, members, teams, onAnalyze, onCreateCategory, onCreateFlag, onDeleteFlag, onManage, onRenameCategory, onRoute }: { categories: Category[]; entries: Entry[]; flags: Flag[]; members: Member[]; teams: Team[]; onAnalyze: (entry: Entry) => void; onCreateCategory: (name: string) => Promise<Category | null>; onCreateFlag: (name: string) => Promise<Flag | null>; onDeleteFlag: (flag: Flag) => Promise<boolean>; onManage: (entry: Entry, action: CardAction, value?: string | null) => void; onRenameCategory: (category: Category, name: string) => Promise<boolean>; onRoute: (entry: Entry) => void }) {
  const [filter, setFilter] = useState<"all" | "notes" | "check-ins" | "routed" | "archived">("all");
  const [timelineQuery, setTimelineQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [selectedFlagIds, setSelectedFlagIds] = useState<string[]>([]);
  const timelineFlags = Array.from(new Map([...flags, ...entries.flatMap((entry) => entry.flags)].map((flag) => [flag.id, flag])).values()).sort((a, b) => a.name.localeCompare(b.name));
  const query = timelineQuery.trim().toLowerCase();
  const fromTime = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
  const toTime = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
  const filtered = entries.filter((entry) => {
    if (filter === "archived") return entry.archived;
    if (entry.archived) return false;
    if (filter === "notes") return entry.type !== "check-in";
    if (filter === "check-ins") return entry.type === "check-in";
    if (filter === "routed") return entry.state === "routed";
    return true;
  }).filter((entry) => {
    if (query && ![entry.title, entry.body, entry.mediaFilename || "", ...entry.labels, ...entry.flags.map((flag) => flag.name)].join(" ").toLowerCase().includes(query)) return false;
    if (selectedFlagIds.length && !entry.flags.some((flag) => selectedFlagIds.includes(flag.id))) return false;
    const created = new Date(entry.createdAt).getTime();
    if (fromTime !== null && created < fromTime) return false;
    if (toTime !== null && created > toTime) return false;
    return true;
  }).sort((a, b) => {
    const pinOrder = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinOrder) return pinOrder;
    const difference = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return sortOrder === "newest" ? difference : -difference;
  });
  const filters: Array<{ id: typeof filter; label: string }> = [
    { id: "all", label: "All entries" },
    { id: "notes", label: "Notes" },
    { id: "check-ins", label: "Check-ins" },
    { id: "routed", label: "Routed" },
    { id: "archived", label: `Archived (${entries.filter((entry) => entry.archived).length})` },
  ];

  return (
    <section className="page-section">
      <PageHeading eyebrow="PRIVATE HISTORY" title="Your timeline" description="The original stays preserved as each entry changes, routes, or returns to your attention." />
      <div className="timeline-layout">
        <div className="timeline-tools">
          <label className="timeline-search"><Icon name="search" size={18} /><span className="sr-only">Search timeline entries</span><input onChange={(event) => setTimelineQuery(event.target.value)} placeholder="Search title, text, attachment, label, or tag" value={timelineQuery} /></label>
          <label className="timeline-date-field"><span>From</span><input max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} type="date" value={dateFrom} /></label>
          <label className="timeline-date-field"><span>To</span><input min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} type="date" value={dateTo} /></label>
          <label className="timeline-sort"><span>Sort</span><select onChange={(event) => setSortOrder(event.target.value as "newest" | "oldest")} value={sortOrder}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
          <details className="timeline-flag-filter"><summary>Tags{selectedFlagIds.length ? ` (${selectedFlagIds.length})` : ""}</summary><div><strong>Show entries with any selected tag</strong>{timelineFlags.length ? timelineFlags.map((flag) => <label key={flag.id}><input checked={selectedFlagIds.includes(flag.id)} onChange={(event) => setSelectedFlagIds((current) => event.target.checked ? [...current, flag.id] : current.filter((id) => id !== flag.id))} type="checkbox" /><span className={`flag-${flag.color}`}>{flag.name}{!flag.active ? " (retired)" : ""}</span></label>) : <p>No tags created yet.</p>}</div></details>
          {(timelineQuery || dateFrom || dateTo || selectedFlagIds.length > 0) && <button className="clear-timeline-filters" onClick={() => { setTimelineQuery(""); setDateFrom(""); setDateTo(""); setSelectedFlagIds([]); }} type="button">Clear filters</button>}
        </div>
        <div className="filter-strip" aria-label="Filter timeline">
          {filters.map((item) => (
            <button
              aria-pressed={filter === item.id}
              className={filter === item.id ? "active" : ""}
              key={item.id}
              onClick={() => setFilter(item.id)}
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="filter-result" aria-live="polite">Showing {filtered.length} {filtered.length === 1 ? "entry" : "entries"}</p>
        <div className="timeline-list">
          <div className="date-marker"><span>{sortOrder === "newest" ? "Newest first" : "Oldest first"}{filtered.some((entry) => entry.pinned) ? " · pinned entries stay on top" : ""}</span></div>
          {filtered.length ? filtered.map((entry) => <EntryCard categories={categories} entry={entry} flags={flags} key={entry.id} members={members} teams={teams} onAnalyze={onAnalyze} onCreateCategory={onCreateCategory} onCreateFlag={onCreateFlag} onDeleteFlag={onDeleteFlag} onManage={onManage} onRenameCategory={onRenameCategory} onRoute={onRoute} tile />) : (
            <div className="empty-state"><Icon name="timeline" size={28} /><h3>No entries in this filter</h3><p>Choose another filter or add a new entry.</p></div>
          )}
        </div>
      </div>
    </section>
  );
}

function PatternsView() {
  return (
    <section className="page-section">
      <PageHeading eyebrow="EXPLAINABLE INSIGHTS" title="Patterns you can inspect" description="Every observation includes its sources, confidence, and a way to correct or dismiss it." />
      <div className="pattern-grid">
        {[
          ["Workload", "Short planning notes appear alongside steadier afternoon check-ins.", "5 entries", "72%"],
          ["Environment", "Focused work shows up most often in the quiet room.", "7 entries", "64%"],
          ["Recovery", "A short walk is mentioned near four clearer evening reflections.", "4 entries", "58%"],
        ].map(([label, copy, sources, confidence]) => (
          <article className="pattern-card" key={label}><div className="pattern-top"><span>{label}</span><b>{confidence}</b></div><h2>{copy}</h2><p>{sources} across the last 14 days</p><div className="pattern-actions"><button type="button">Open sources</button><button type="button">Dismiss</button></div></article>
        ))}
      </div>
    </section>
  );
}

type GuideSection = {
  id: string;
  number: string;
  title: string;
  capability: "Start here" | "Capture" | "Organize" | "Collaborate" | "AI" | "Admin";
  summary: string;
  details: string[];
  steps?: string[];
  note?: string;
};

const consciousLogGuide: GuideSection[] = [
  { id: "start", number: "01", title: "Start here: What Conscious Log does", capability: "Start here", summary: "Conscious Log turns thoughts, worries, decisions, images, documents, voice notes, drawings, lists, and check-ins into a searchable personal record that can become a LifeTilo task, memory, learning card, or content item.", details: ["Each saved item is an entry. An entry has a title, body, time, privacy setting, optional categories, and optional media.", "The operating loop is Capture, AI review, human review, save, organize, route, and reuse. The original Conscious Log entry remains available after routing.", "The app is multiuser and multitenant. Workspace membership, roles, teams, sharing choices, and tenant boundaries control access."], steps: ["Sign in with the approved identity for your workspace.", "On Today, choose Text, List, Image, Drawing, Audio, or Check-in.", "Enter or capture the information, review any AI-created text, then press Save to my log.", "Find the saved entry under Recent entries or Timeline, add categories, share it if needed, or route it to LifeTilo."], note: "Verified in the current application. Billing plans, public API access, and external guest access are not currently presented as end-user features." },
  { id: "onboarding", number: "02", title: "Getting started and sign-in", capability: "Start here", summary: "A workspace owner creates the tenant, invites members, and assigns each person a role. Invited people sign in using the same email address that received the invitation.", details: ["A pending invitation becomes accepted after the first matching sign-in. Admin can see Pending, Accepted, Active, or Expired status and can resend a pending invitation.", "The left navigation opens Today, Timeline, Patterns, LifeTilo routes, User Guide, and Admin. The top bar provides private-log search, notifications, Import, and New entry.", "Private by default means a new entry starts as Only me. The author must deliberately select people, teams, or the organization before other members can read it."], steps: ["Open the Conscious Log URL and select Secure sign-in if prompted.", "Use the email address listed in Admin under People.", "Confirm the workspace name and role in the left workspace switcher.", "Open Today and save a first text note, then confirm it appears in Recent entries."], note: "If an invitation remains Pending after sign-in, confirm that the signed-in email exactly matches the invited address." },
  { id: "capture", number: "03", title: "Capture types and Save to my log", capability: "Capture", summary: "The Today composer supports six capture types. Save behavior changes by input type while producing the same core entry record.", details: ["Text: AI corrects spelling, grammar, clarity, and coherence, shows the corrected draft, then saves the approved text.", "List: each line becomes a checklist item and keeps its checked state.", "Image: mobile users can take a picture or choose one. AI reads visible text, understands the picture, proposes a title, and places a description in the caption area for review.", "Drawing: the drawing canvas is stored as image media with the note text.", "Audio: the browser records audio and may create a live transcript when speech recognition is supported. The transcript becomes the entry body.", "Check-in: stores the selected energy score, current feeling, and note as a restricted check-in entry."], steps: ["Choose the capture type.", "Enter text or select the media source.", "For media, wait for the preview or AI status and review the proposed caption.", "Choose categories and sharing if needed.", "Press Save to my log. A saved confirmation includes the generated title.", "Open Recent entries to confirm the entry and its attachment are present."], note: "If AI is unavailable, the entry and attachment can still save. The card shows a retry action and the specific setup, credit, key, connection, or rate-limit condition." },
  { id: "ai", number: "04", title: "AI editing, image reading, and document summaries", capability: "AI", summary: "AI improves user-provided text and creates useful descriptions from supported media while leaving the human in control of the final saved record.", details: ["Text cleanup uses the configured editor instruction and returns corrected text only. The user reviews the result and presses Save corrected text.", "Image analysis uses a vision-capable OpenAI model. It extracts visible wording, describes what the image communicates, and generates a short title.", "PDF, DOCX, DOC, TXT, and Markdown attachments can be summarized. The summary becomes the body and the original file remains attached.", "Admin selects the default model and purpose-specific models under Model routing. AI usage shows calls, tokens, estimated USD cost, date range, and per-user totals."], steps: ["Admin opens Admin, then Model routing.", "Select a default model and optional model for Text cleanup, Capture title, Image description, Document summary, Audio transcription, or Assistant.", "Confirm the OpenAI API key is configured and the API account has available credits.", "Save routing, return to Today, and test with a small image containing readable text."], note: "For image reading, use the least expensive configured model that supports image input. A text-only model cannot inspect a picture." },
  { id: "recent", number: "05", title: "Recent entries: review and edit", capability: "Organize", summary: "Recent entries gives a quick view of the newest active records immediately below the Today composer.", details: ["Each row shows the generated or edited title, body preview, time, privacy, categories, route state, and media status.", "Edit entry changes the title and body. If media is attached, the editor also offers Remove picture or Remove attachment.", "Categories can be added or edited without leaving the card. Archive hides the record from active lists while keeping it recoverable in Timeline.", "Try AI analysis reruns media review when setup or processing previously failed."], steps: ["Locate the entry under Recent entries.", "Select Edit entry, change the title or body, and optionally mark the media for removal.", "Press Save changes.", "Confirm the updated title and body appear on the card."], note: "A manual edit creates a new saved version and audit event. Removing media removes it from the visible entry." },
  { id: "timeline", number: "06", title: "Timeline, cards, search, and archive", capability: "Organize", summary: "Timeline is the searchable history of Conscious Log entries, presented as compact Google Keep-style cards.", details: ["Search matches title, body, attachment filename, and category. From and To dates restrict the result set, and Sort changes chronological order.", "Filters show All entries, Notes, Check-ins, Routed, or Archived. Pinned cards remain at the top.", "Long card text is shortened. Select the blue See More link to open a half-screen reader with scrolling, then choose Edit entry when changes are needed.", "Card controls include Pin, Categories, Background, Reminder, Collaborator, Archive, and More. More contains Edit, Make a copy, Archive or Unarchive, and Delete."], steps: ["Open Timeline and enter a word in Search.", "Add a date range or select a filter.", "Open See More to read long content.", "Use Archive to hide an entry. Select Archived to find it later, then choose Unarchive."], note: "Delete is a soft deletion in the application record and is intended for entries that should no longer be available in normal views." },
  { id: "categories", number: "07", title: "Categories, labels, pinning, and reminders", capability: "Organize", summary: "Organization tools help users group entries without moving or duplicating the underlying record.", details: ["An entry can have multiple categories such as Project, Idea, Brainstorming, or App DEV. Categories are tenant-scoped and can be created or renamed from the picker.", "Pin keeps a card above unpinned results. Background changes the visual card treatment. Reminder stores a date, time, and optional location.", "Make a copy creates a separate private entry. The copy can be edited and routed independently."], steps: ["Open Categories from a Recent entry or Timeline card.", "Select existing categories or type a new category and choose Add.", "Close the picker after the selected labels appear.", "Use Timeline search to find entries by any assigned category."], note: "Categories describe the entry. A LifeTilo route determines what operational record is created next." },
  { id: "sharing", number: "08", title: "Privacy, people, teams, and collaboration", capability: "Collaborate", summary: "Every entry starts private. The owner can share it with named people, selected teams, or the whole organization.", details: ["Only me limits access to the entry owner. People or teams requires at least one active workspace member or team. Organization makes the entry visible within the tenant.", "Teams are created in Admin by selecting a team name and active member names. Sharing with a team uses that managed membership list.", "Workspace roles currently include Owner, Workspace Admin, Collaborator Editor, Collaborator Viewer, and Auditor-style access where configured. Owners and permitted editors can manage records within their scope.", "Tenant boundaries prevent one organization from automatically accessing another organization’s records."], steps: ["Open the Collaborator control on a Timeline card or the sharing control in the composer.", "Choose Only me, People or teams, or Organization.", "For People or teams, select the recipients and press Save sharing.", "Confirm the privacy badges on the entry card."], note: "Admins receive operational and audit visibility according to role. That does not automatically make every private entry shared." },
  { id: "routing", number: "09", title: "Route entries to LifeTilo", capability: "Collaborate", summary: "Routing converts a reviewed Conscious Log entry into a LifeTilo destination while preserving the source entry and its history.", details: ["Task receives the Conscious Log title as the task title, the body as notes, and related media as an attachment when supported.", "Memory receives the title and body as reusable personal or organizational memory. Learning Card receives the title and explanatory body. Content receives the title and body for later publishing work.", "The source card shows its destination and a route count. Repeated routing is recorded, and Timeline can filter records that have or have not been routed.", "The routing confirmation is the human approval point. Review the title and body before approving the destination."], steps: ["Select Route on an entry.", "Choose Task, Memory, Learning Card, or Content.", "Review the destination fields and approve the route.", "Open LifeTilo routes to confirm the destination and source relationship."], note: "Routing is a handoff. The Conscious Log author owns the source until approval, then the destination workflow determines the next owner and status." },
  { id: "import", number: "10", title: "Bulk import", capability: "Organize", summary: "Import creates multiple Conscious Log entries from a prepared file and gives the administrator a review step before committing records.", details: ["Supported import formats shown in the app include CSV, JSON, TXT, and Markdown. The mass-import workflow is designed around Title, Entry or Body, and Category columns.", "CSV should use a header row such as title, entry, category. Multiple categories can be separated according to the preview guidance. JSON should contain an array of entry objects.", "The import page explains supported structure and file limits, parses the file into a preview, reports rejected rows, and requires confirmation before writing entries.", "Google Sheets should be exported as CSV before upload. PDF and Word files are supported as single entry attachments for AI summarization, not as the structured bulk-import format currently shown."], steps: ["Prepare a CSV with title, entry, and category headers.", "Select Import from the top bar or Admin.", "Choose the file and review the parsed rows and validation messages.", "Commit the approved rows, then confirm the imported records in Timeline."], note: "Use approved content only. Import records remain tenant-scoped and retain the visibility assigned by the import workflow." },
  { id: "troubleshooting", number: "11", title: "Troubleshooting and recovery", capability: "Start here", summary: "Status messages on the composer and cards identify whether saving, upload, or AI analysis needs attention.", details: ["413 while processing a file means the request exceeded the accepted server size. The current uploader uses chunked transfer for larger files; retry after refreshing and confirm the file is within the displayed limit.", "AI processing needs setup means the OpenAI API key or model route is missing. Admin must configure the environment and Model routing.", "OpenAI API credits are exhausted means billing credit is unavailable in the OpenAI Platform account connected to this tenant. Add credits, then select Try AI analysis.", "AI key needs attention indicates an invalid or revoked key. AI connection failed indicates a network or provider response problem. Rate limited means wait briefly and retry.", "If an entry saves without appearing, clear Timeline filters, check Archived, and search the generated title or body wording."], steps: ["Read the exact status message and confirm whether the entry itself saved.", "Open Timeline, clear search and date filters, and check All entries plus Archived.", "For AI errors, correct Admin setup or credits, then press Try AI analysis on the saved card.", "For recurring failures, record the time, user, file type, file size, entry title, and exact message for the administrator."], note: "Never place an API key, password, recovery code, or payment information inside an entry or support message." },
  { id: "patterns", number: "12", title: "Patterns and explainable insights", capability: "AI", summary: "Patterns surfaces observations supported by source entries and displays confidence so the user can inspect the evidence before acting.", details: ["A pattern names the observation, the number of source entries, and a confidence percentage.", "Users can review the supporting entries and should correct or dismiss an observation that does not match their situation.", "Patterns are guidance. They do not change, route, share, archive, or delete an entry without a separate user action."], steps: ["Open Patterns from the left navigation.", "Choose an observation and inspect its source-entry count and confidence.", "Review the underlying entries for context.", "Use the finding as input for a new entry or route only after human review."], note: "Verified screen captured from the current demo workspace. Pattern correction and dismissal persistence require a signed-in validation session." },
  { id: "integrations", number: "13", title: "Integrations and developer extensions", capability: "Collaborate", summary: "The verified external handoff is LifeTilo routing. A public developer API, webhooks, Slack, Microsoft Teams, email sync, and calendar sync are not exposed in the current interface.", details: ["LifeTilo receives approved Task, Memory, Learning Card, or Content records from Conscious Log.", "The route preserves the source capture ID and destination metadata for audit and repeat-route tracking.", "Google-based sign-in is an identity service. It is separate from importing Google Sheets content, which currently requires CSV export.", "Future API documentation must define authentication, scopes, pagination, rate limits, idempotency, webhook signatures, retries, and redacted logging before publication."], steps: ["Use LifeTilo routes for the currently supported external workflow.", "For bulk spreadsheet intake, export Google Sheets as CSV and use Import.", "Treat any unlisted integration as Not verified.", "Ask an administrator before connecting any new provider or sharing tenant data."], note: "Documented and screen-verified for LifeTilo routing. All other named integrations remain Not verified." },
  { id: "updates", number: "14", title: "Product updates, training, and maintenance", capability: "Start here", summary: "The guide should be reviewed whenever a navigation label, field, workflow, role, model route, error message, or privacy rule changes.", details: ["Release-note entries should include version and date, changed behavior, affected roles, privacy or security impact, required action, and updated guide links.", "Short tutorials should focus on one outcome, show the starting screen, list exact clicks, include captions or a transcript, and link back to the written procedure.", "Guide owners should review search terms and support failures monthly, then replace outdated screenshots after interface changes.", "Current guide evidence uses safe demo screens captured on August 22, 2026."], steps: ["Record the product version and owner for each guide revision.", "Update the affected chapter and its screenshot during the same release.", "Run navigation, link, keyboard, mobile, privacy, and error-recovery checks.", "Publish the guide change with the application release note."], note: "The embedded product overview video is the currently verified educational resource. A formal webinar library and public changelog are pending." },
  { id: "admin", number: "15", title: "Administration and governance", capability: "Admin", summary: "Admin manages organizations, membership, teams, capabilities, AI operations, imports, agents, scheduled prompts, and audit evidence.", details: ["People: invite members, assign roles, see invitation status, resend access, and verify acceptance after matching sign-in.", "Teams: create named groups and select active members. Teams become available in entry sharing.", "Capabilities: review tenant feature availability and RBAC boundaries. Model routing: select default and purpose-specific OpenAI models and reasoning effort.", "AI usage and AI call log: review call counts, token estimates, date-range USD cost, per-user usage, latency, model, purpose, and failures without copying private entry text into the admin report.", "Import: review supported formats and commit tenant-safe bulk records. Audit log: review actor, action, resource, outcome, time, and redacted metadata.", "Governance: use least privilege, review pending invitations, audit role changes, inspect AI failures and spend, and test recovery procedures on a recurring schedule."], steps: ["Invite the initial members and confirm each invitation status.", "Create teams and assign only the members who need group sharing.", "Review Model routing and run one approved AI test.", "Review AI usage and audit events weekly, then inspect roles and retention settings quarterly."], note: "Billing subscription management, SSO policy configuration, public API credentials, webhooks, and formal support SLAs are not currently verified in this application interface." },
];

const guideVisuals: Partial<Record<string, { src: string; alt: string; caption: string; status: string }>> = {
  start: { src: "/user-guide/today.jpg", alt: "Conscious Log Today dashboard with left navigation, quick capture composer, Recent entries, check-in card, and weekly insights", caption: "Today is the operating center for capturing and reviewing new entries.", status: "Verified screen, demo workspace, August 22, 2026" },
  onboarding: { src: "/user-guide/today.jpg", alt: "Conscious Log left navigation and workspace switcher beside the Today dashboard", caption: "The workspace switcher shows the active tenant and role. Primary navigation remains on the left on desktop.", status: "Verified screen, Owner demo role" },
  capture: { src: "/user-guide/today.jpg", alt: "Quick Capture composer showing Text, List, Image, Audio, Drawing, and Check-in choices", caption: "Choose the input type, review the content and privacy setting, then use Save to my log.", status: "Tested visual behavior in agent preview" },
  recent: { src: "/user-guide/today.jpg", alt: "Recent entries under the Conscious Log quick capture composer", caption: "Recent entries provide immediate confirmation after save and expose Edit, Categories, Archive, and Route.", status: "Verified screen" },
  timeline: { src: "/user-guide/timeline.jpg", alt: "Timeline with search, date range, filters, sorting, and three compact entry cards", caption: "Timeline combines retrieval controls with Google Keep-style cards and their action bars.", status: "Verified screen and tested navigation" },
  routing: { src: "/user-guide/routes.jpg", alt: "LifeTilo routes view showing routed entry totals and route history", caption: "LifeTilo routes is the handoff register for Task, Memory, Learning Card, and Content destinations.", status: "Verified screen and tested navigation" },
  patterns: { src: "/user-guide/patterns.jpg", alt: "Patterns page showing explainable observations with source counts and confidence", caption: "Patterns present inspectable observations supported by Conscious Log entries.", status: "Verified screen and tested navigation" },
  updates: { src: "/user-guide/user-guide.jpg", alt: "Conscious Log User Guide page with guide search, capability filters, and clickable contents", caption: "The guide itself is searchable and organized by capability and document section.", status: "Verified screen and tested navigation" },
  admin: { src: "/user-guide/admin.jpg", alt: "Conscious Log Admin page with organization navigation and tenant management panel", caption: "Admin groups tenant, people, team, AI, import, agent, scheduled prompt, and audit controls.", status: "Verified screen, Owner demo role" },
};

const guideFlows: Record<string, string[]> = {
  start: ["Thought or source", "Capture", "AI and human review", "Saved entry", "Organize or route"],
  onboarding: ["Admin invitation", "Matching sign-in", "Membership accepted", "Workspace opens", "First private entry"],
  capture: ["Choose input", "Enter or attach", "Validate and analyze", "Review result", "Save and confirm"],
  ai: ["User content", "Authorized model route", "AI proposal", "Human edit or retry", "Final stored value"],
  recent: ["Save succeeds", "Recent entry appears", "Review", "Edit or categorize", "Route or retain"],
  timeline: ["Open Timeline", "Search or filter", "Open card", "Read or edit", "Archive, share, or route"],
  categories: ["Open category picker", "Select or create", "Save labels", "Search by category", "Reuse entry"],
  sharing: ["Private entry", "Choose audience", "Validate members or teams", "Save sharing", "Authorized access"],
  routing: ["Approved entry", "Choose destination", "Confirm handoff", "Create LifeTilo record", "Record route evidence"],
  import: ["Prepare file", "Parse and validate", "Review rows", "Commit import", "Confirm in Timeline"],
  troubleshooting: ["Read exact message", "Confirm saved state", "Fix setup or filter", "Retry safely", "Escalate with evidence"],
  patterns: ["Source entries", "Pattern analysis", "Confidence shown", "Human inspection", "Use, correct, or dismiss"],
  integrations: ["Approved source entry", "Route contract", "LifeTilo destination", "Status and ownership", "Auditable link"],
  updates: ["Product change", "Identify affected guide", "Update text and screen", "Run checks", "Publish revision"],
  admin: ["Set tenant policy", "Assign least privilege", "Monitor AI and access", "Review audit evidence", "Correct and document"],
};

function GuideFlow({ items }: { items: string[] }) {
  return <div className="guide-flow" aria-label={`Process flow: ${items.join(" then ")}`}><h3>Process flow</h3><div>{items.map((item, index) => <div className="guide-flow-step" key={item}><span>{index + 1}</span><strong>{item}</strong>{index < items.length - 1 && <Icon name="arrow" size={16} />}</div>)}</div><p>Text alternative: {items.join(". Then ")}.</p></div>;
}

function GuideReferenceBlock({ id }: { id: string }) {
  if (id === "start") return <div className="guide-reference"><h3>Core records and terms</h3><div className="guide-table-wrap"><table><thead><tr><th>Record</th><th>Purpose</th><th>Key fields</th><th>Next destination</th></tr></thead><tbody><tr><td>Entry</td><td>Preserves the original capture</td><td>Title, body, type, privacy, categories, media</td><td>Timeline or LifeTilo route</td></tr><tr><td>Media asset</td><td>Keeps an image, drawing, audio file, or document</td><td>Filename, kind, size, analysis state</td><td>Entry and routed attachment</td></tr><tr><td>Route</td><td>Records an approved handoff</td><td>Destination, source entry, status, count</td><td>Task, Memory, Learning Card, Content</td></tr></tbody></table></div></div>;
  if (id === "capture") return <div className="guide-reference"><h3>Capture field dictionary</h3><div className="guide-table-wrap"><table><thead><tr><th>Field</th><th>Required</th><th>Who edits</th><th>Validation and effect</th></tr></thead><tbody><tr><td>Title</td><td>Yes at save</td><td>User or AI proposal</td><td>Maximum 160 characters, carried into routes</td></tr><tr><td>Body</td><td>Depends on type</td><td>User, transcript, or AI proposal</td><td>Stored as entry content and routed notes</td></tr><tr><td>Privacy</td><td>Yes</td><td>Entry owner</td><td>Private, people or teams, organization</td></tr><tr><td>Media</td><td>No</td><td>Entry owner</td><td>Type and size checked before chunked upload</td></tr></tbody></table></div></div>;
  if (id === "ai") return <div className="guide-reference"><h3>Before and after AI</h3><div className="guide-table-wrap"><table><thead><tr><th>Input</th><th>AI proposal</th><th>Human decision</th><th>Final evidence</th></tr></thead><tbody><tr><td>Rough text</td><td>Corrected sentence and title</td><td>Edit or save corrected text</td><td>Versioned title and body</td></tr><tr><td>Picture</td><td>Visible text, description, title</td><td>Edit caption or retry</td><td>Entry plus image</td></tr><tr><td>Document</td><td>Summary and title</td><td>Review or retry</td><td>Entry plus original attachment</td></tr></tbody></table></div></div>;
  if (id === "sharing") return <div className="guide-reference"><h3>Role and collaboration matrix</h3><div className="guide-table-wrap"><table><thead><tr><th>Capability</th><th>Owner</th><th>Workspace Admin</th><th>Editor</th><th>Viewer</th></tr></thead><tbody><tr><td>Create private entry</td><td>Yes</td><td>Yes</td><td>Yes</td><td>Pending role policy</td></tr><tr><td>Edit owned or shared entry</td><td>Yes</td><td>Within authority</td><td>When assigned</td><td>No</td></tr><tr><td>Change sharing or remove media</td><td>Yes</td><td>Within authority</td><td>Owner approval required</td><td>No</td></tr><tr><td>Manage members and teams</td><td>Yes</td><td>Yes</td><td>No</td><td>No</td></tr></tbody></table></div></div>;
  if (id === "routing") return <div className="guide-reference"><h3>Handoff contract</h3><div className="guide-table-wrap"><table><thead><tr><th>Destination</th><th>Title</th><th>Body</th><th>Attachment</th><th>Completion evidence</th></tr></thead><tbody><tr><td>Task</td><td>Task title</td><td>Notes</td><td>Carried when supported</td><td>Route record and destination ID</td></tr><tr><td>Memory</td><td>Memory title</td><td>Memory body</td><td>Linked when supported</td><td>Route record</td></tr><tr><td>Learning Card</td><td>Card title</td><td>Learning content</td><td>Linked when supported</td><td>Route record</td></tr><tr><td>Content</td><td>Content title</td><td>Draft body</td><td>Linked when supported</td><td>Route record</td></tr></tbody></table></div></div>;
  if (id === "troubleshooting") return <div className="guide-reference"><h3>Searchable error directory</h3><div className="guide-table-wrap"><table><thead><tr><th>Message</th><th>Likely cause</th><th>User-safe fix</th><th>Escalate with</th></tr></thead><tbody><tr><td>413 while processing the file</td><td>Request exceeded accepted size</td><td>Refresh and retry within displayed limit</td><td>File type, size, time</td></tr><tr><td>AI processing needs setup</td><td>Key or model route missing</td><td>Ask Admin to configure AI</td><td>Purpose and tenant</td></tr><tr><td>API credits exhausted</td><td>Provider balance unavailable</td><td>Add OpenAI API credits, then retry</td><td>Call time and model</td></tr><tr><td>Entry not visible</td><td>Filter, archive, or generated title</td><td>Clear filters and search body text</td><td>Save time and entry wording</td></tr></tbody></table></div></div>;
  if (id === "admin") return <div className="guide-reference"><h3>Admin recurring review</h3><div className="guide-table-wrap"><table><thead><tr><th>Cadence</th><th>Review</th><th>Evidence</th></tr></thead><tbody><tr><td>Weekly</td><td>Pending invites, failed AI calls, unusual access</td><td>People, AI call log, Audit log</td></tr><tr><td>Monthly</td><td>AI cost, model routes, teams, imports</td><td>AI usage and change events</td></tr><tr><td>Quarterly</td><td>Roles, tenant isolation, retention, recovery</td><td>Access review and test record</td></tr><tr><td>Offboarding</td><td>Remove access and reassign shared work</td><td>Membership and audit events</td></tr></tbody></table></div></div>;
  return null;
}

export function UserGuideView() {
  const [guideQuery, setGuideQuery] = useState("");
  const [capability, setCapability] = useState<"All" | GuideSection["capability"]>("All");
  const normalized = guideQuery.trim().toLowerCase();
  const capabilities: Array<"All" | GuideSection["capability"]> = ["All", "Start here", "Capture", "AI", "Organize", "Collaborate", "Admin"];
  const filtered = consciousLogGuide.filter((section) => {
    if (capability !== "All" && section.capability !== capability) return false;
    if (!normalized) return true;
    return [section.title, section.summary, section.capability, ...section.details, ...(section.steps || []), section.note || ""].join(" ").toLowerCase().includes(normalized);
  });
  function jumpTo(id: string) {
    document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return <section className="page-section user-guide-page">
    <div className="guide-heading"><p className="section-kicker">CONSCIOUS LOG KNOWLEDGE BASE</p><h1>User Guide</h1><p>Find the correct screen, complete the workflow, understand what AI changes, and see where each entry goes next.</p></div>
    <div className="guide-coverage" aria-label="Guide coverage"><div><strong>15</strong><span>Documented sections</span></div><div><strong>6</strong><span>Verified app screens</span></div><div><strong>15</strong><span>Process flows</span></div><div><strong>5</strong><span>Known role levels</span></div></div>
    <div className="guide-search-panel">
      <label className="guide-search"><Icon name="search" size={19} /><span className="sr-only">Search the User Guide</span><input onChange={(event) => setGuideQuery(event.target.value)} placeholder="Search the guide, for example image analysis, archive, sharing, or import" value={guideQuery} />{guideQuery && <button aria-label="Clear guide search" onClick={() => setGuideQuery("")} type="button"><Icon name="close" size={15} /></button>}</label>
      <div className="guide-capabilities" aria-label="Filter guide by capability">{capabilities.map((item) => <button aria-pressed={capability === item} className={capability === item ? "active" : ""} key={item} onClick={() => setCapability(item)} type="button">{item}</button>)}</div>
      <p aria-live="polite">{filtered.length} of {consciousLogGuide.length} guide sections shown</p>
    </div>
    <div className="guide-layout">
      <aside className="guide-toc" aria-label="User Guide table of contents"><div><p>DOCUMENT CONTENTS</p>{consciousLogGuide.map((section) => <button className={filtered.some((item) => item.id === section.id) ? "" : "filtered-out"} key={section.id} onClick={() => { if (!filtered.some((item) => item.id === section.id)) { setCapability("All"); setGuideQuery(""); window.setTimeout(() => jumpTo(section.id), 50); } else jumpTo(section.id); }} type="button"><span>{section.number}</span>{section.title}</button>)}</div></aside>
      <main className="guide-content">
        {filtered.length ? filtered.map((section) => <article id={`guide-${section.id}`} className="guide-article" key={section.id}>
          <header><span>{section.number}</span><div><small>{section.capability}</small><h2>{section.title}</h2></div></header>
          <p className="guide-answer">{section.summary}{section.id === "start" && <a className="public-guide-link" href="/user-guide" rel="noreferrer" target="_blank">Public User Guide Link <Icon name="arrow" size={14} /></a>}</p>
          {guideVisuals[section.id] && <figure className="guide-visual"><img alt={guideVisuals[section.id]?.alt || ""} src={guideVisuals[section.id]?.src} /><figcaption><strong>{guideVisuals[section.id]?.caption}</strong><span>{guideVisuals[section.id]?.status}</span></figcaption></figure>}
          <div className="guide-detail-list">{section.details.map((detail, index) => <div key={index}><Icon name="check" size={15} /><p>{detail}</p></div>)}</div>
          <GuideFlow items={guideFlows[section.id]} />
          <GuideReferenceBlock id={section.id} />
          {section.steps && <div className="guide-procedure"><h3>Step by step</h3><ol>{section.steps.map((step, index) => <li key={index}><span>{index + 1}</span><p>{step}</p></li>)}</ol></div>}
          {section.note && <div className="guide-evidence"><Icon name="audit" size={17} /><p><strong>Evidence and limits</strong>{section.note}</p></div>}
          <button className="guide-back-top" onClick={() => document.querySelector(".user-guide-page")?.scrollIntoView({ behavior: "smooth" })} type="button">Back to guide search <Icon name="arrow" size={14} /></button>
        </article>) : <div className="empty-state guide-empty"><Icon name="search" size={28} /><h3>No guide sections match</h3><p>Clear the search or choose another capability.</p></div>}
      </main>
    </div>
  </section>;
}

type KnowledgeSource = {
  id: string;
  kind: "Guide" | "Entry";
  title: string;
  excerpt: string;
};

type KnowledgeMessage = {
  id: string;
  role: "assistant" | "user";
  text: string;
  sources?: KnowledgeSource[];
};

const chatStopWords = new Set(["a", "all", "and", "are", "can", "do", "for", "from", "how", "i", "in", "is", "it", "me", "my", "of", "on", "the", "to", "what", "where", "with"]);

function searchTerms(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((term) => term.length > 1 && !chatStopWords.has(term));
}

function excerpt(value: string, limit = 260) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit).trim()}...` : clean;
}

export function KnowledgeChatbot({ entries = [], publicOnly = false }: { entries?: Array<Pick<Entry, "id" | "title" | "body" | "labels">>; publicOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [listening, setListening] = useState(false);
  const [speechMessage, setSpeechMessage] = useState("");
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [messages, setMessages] = useState<KnowledgeMessage[]>([{
    id: "welcome",
    role: "assistant",
    text: publicOnly
      ? "Ask me about the Conscious Log User Guide. This public assistant cannot read private workspace entries."
      : "Ask me about the User Guide or anything saved in your entry titles and content. I search only your authorized Conscious Log data and do not use the internet.",
  }]);
  const drag = useRef({ active: false, pointerId: -1, startX: 0, startY: 0, originX: 0, originY: 0, moved: false });
  const transcriptRef = useRef<HTMLDivElement>(null);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => () => speechRecognitionRef.current?.stop(), []);

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = { active: true, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: rect.left, originY: rect.top, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag.current.active || drag.current.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.current.startX;
    const deltaY = event.clientY - drag.current.startY;
    if (Math.abs(deltaX) + Math.abs(deltaY) > 6) drag.current.moved = true;
    const size = event.currentTarget.getBoundingClientRect().width;
    setPosition({
      x: Math.max(8, Math.min(window.innerWidth - size - 8, drag.current.originX + deltaX)),
      y: Math.max(8, Math.min(window.innerHeight - size - 8, drag.current.originY + deltaY)),
    });
  }

  function endDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (drag.current.pointerId === event.pointerId) drag.current.active = false;
  }

  function openChat() {
    if (drag.current.moved) {
      drag.current.moved = false;
      return;
    }
    setOpen(true);
  }

  function findAnswer(rawQuestion: string): KnowledgeMessage {
    const terms = searchTerms(rawQuestion);
    const normalizedQuestion = rawQuestion.trim().toLowerCase();
    if (!terms.length || /^(hello|hi|hey|help)$/.test(normalizedQuestion)) {
      return { id: clientId(), role: "assistant", text: publicOnly ? "Tell me which Conscious Log feature or workflow you want to find in the User Guide." : "Tell me a topic, entry title, phrase, category, or Conscious Log workflow you want to find." };
    }

    const candidates: Array<KnowledgeSource & { score: number }> = [];
    consciousLogGuide.forEach((section) => {
      const searchable = [section.title, section.summary, section.capability, ...section.details, ...(section.steps || []), section.note || ""].join(" ").toLowerCase();
      const score = terms.reduce((total, term) => total + (section.title.toLowerCase().includes(term) ? 5 : searchable.includes(term) ? 2 : 0), 0);
      if (score) candidates.push({ id: `guide-${section.id}`, kind: "Guide", title: section.title, excerpt: excerpt([section.summary, ...section.details.slice(0, 2)].join(" ")), score });
    });
    if (!publicOnly) entries.forEach((entry) => {
      const searchable = [entry.title, entry.body, ...entry.labels].join(" ").toLowerCase();
      const score = terms.reduce((total, term) => total + (entry.title.toLowerCase().includes(term) ? 7 : entry.labels.some((label) => label.toLowerCase().includes(term)) ? 4 : searchable.includes(term) ? 3 : 0), 0);
      if (score) candidates.push({ id: entry.id, kind: "Entry", title: entry.title, excerpt: excerpt(entry.body || `Categories: ${entry.labels.join(", ") || "None"}`), score });
    });
    const sources = candidates.sort((a, b) => b.score - a.score).slice(0, 4).map((source) => ({ id: source.id, kind: source.kind, title: source.title, excerpt: source.excerpt }));
    if (!sources.length) {
      return { id: clientId(), role: "assistant", text: publicOnly ? "I could not find that in the User Guide. Try a feature name such as image analysis, routing, archive, sharing, or import." : "I could not find that phrase in the User Guide or your entry titles and content. Try a title, category, or a more specific phrase from the entry." };
    }
    const entryCount = sources.filter((source) => source.kind === "Entry").length;
    const guideCount = sources.filter((source) => source.kind === "Guide").length;
    const parts = [entryCount ? `${entryCount} matching ${entryCount === 1 ? "entry" : "entries"}` : "", guideCount ? `${guideCount} relevant guide ${guideCount === 1 ? "section" : "sections"}` : ""].filter(Boolean);
    return { id: clientId(), role: "assistant", text: `I found ${parts.join(" and ")}. The closest results are shown below.`, sources };
  }

  function ask() {
    const cleanQuestion = question.trim();
    if (!cleanQuestion) return;
    setMessages((current) => [...current, { id: clientId(), role: "user", text: cleanQuestion }, findAnswer(cleanQuestion)]);
    setQuestion("");
  }

  function toggleDictation() {
    if (listening) {
      speechRecognitionRef.current?.stop();
      return;
    }
    const speechWindow = window as Window & { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setSpeechMessage("Voice transcription is not available in this browser. You can still type your question.");
      return;
    }
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = navigator.language || "en-US";
    recognition.onresult = (event) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        if (event.results[index].isFinal) transcript += `${event.results[index][0].transcript} `;
      }
      if (transcript.trim()) setQuestion((current) => `${current}${current.trim() ? " " : ""}${transcript.trim()}`);
    };
    recognition.onend = () => { setListening(false); speechRecognitionRef.current = null; };
    recognition.onerror = (event) => {
      setListening(false);
      speechRecognitionRef.current = null;
      setSpeechMessage(event.error === "not-allowed" ? "Microphone permission was not granted." : "Voice transcription stopped. Please try again.");
    };
    speechRecognitionRef.current = recognition;
    setSpeechMessage("");
    try {
      recognition.start();
      setListening(true);
    } catch {
      speechRecognitionRef.current = null;
      setSpeechMessage("Voice transcription could not start. Please try again.");
    }
  }

  return <>
    <button
      aria-label="Open Conscious Log assistant. Drag to move."
      className="knowledge-bot-launcher"
      onClick={openChat}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}
      type="button"
    >
      <img alt="" draggable={false} src="/conscious-log-assistant.png" />
      <span>Ask Conscious Log</span>
    </button>
    {open && <div className="knowledge-chat-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section aria-label="Conscious Log assistant" aria-modal="true" className="knowledge-chat-panel" role="dialog">
        <header>
          <div><span className="knowledge-chat-avatar"><img alt="" src="/conscious-log-assistant.png" /></span><div><strong>Conscious Log Assistant</strong><small>{publicOnly ? "User Guide knowledge" : "User Guide and your entries"}</small></div></div>
          <button aria-label="Close assistant" onClick={() => setOpen(false)} type="button"><Icon name="close" size={19} /></button>
        </header>
        <div className="knowledge-chat-privacy"><Icon name="lock" size={14} /><span>No internet access. {publicOnly ? "Public guide content only." : "Your private entries stay inside your authorized session."}</span></div>
        <div className="knowledge-chat-transcript" ref={transcriptRef}>
          {messages.map((message) => <div className={`knowledge-message ${message.role}`} key={message.id}>
            <p>{message.text}</p>
            {message.sources?.map((source) => <article key={`${message.id}-${source.kind}-${source.id}`}>
              <span>{source.kind}</span><strong>{source.title}</strong><p>{source.excerpt}</p>
            </article>)}
          </div>)}
        </div>
        {messages.length === 1 && <div className="knowledge-chat-suggestions">
          {(publicOnly ? ["How do I save an image?", "How does routing work?", "How do I archive an entry?"] : ["Find entries about projects", "How does image analysis work?", "Show information about routing"]).map((suggestion) => <button key={suggestion} onClick={() => setQuestion(suggestion)} type="button">{suggestion}</button>)}
        </div>}
        <form onSubmit={(event) => { event.preventDefault(); ask(); }}>
          <label><span className="sr-only">Ask the Conscious Log assistant</span><textarea onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ask(); } }} placeholder={publicOnly ? "Ask about the User Guide" : "Ask about the guide or your entries"} rows={2} value={question} /></label>
          <button aria-label={listening ? "Stop voice transcription" : "Start voice transcription"} aria-pressed={listening} className={`knowledge-chat-mic ${listening ? "listening" : ""}`} onClick={toggleDictation} type="button"><Icon name="mic" size={18} /></button>
          <button aria-label="Send question" disabled={!question.trim()} type="submit"><Icon name="arrow" size={18} /></button>
          {speechMessage && <p className="knowledge-chat-speech-message" role="status">{speechMessage}</p>}
        </form>
      </section>
    </div>}
  </>;
}

function RoutesView({ entries, onRoute }: { entries: Entry[]; onRoute: (entry: Entry) => void }) {
  const [routeFilter, setRouteFilter] = useState<"all" | "not-routed" | "routed">("all");
  const routed = entries.filter((entry) => entry.state === "routed");
  const displayed = entries.filter((entry) => routeFilter === "all" || (routeFilter === "routed" ? entry.state === "routed" : entry.state !== "routed"));
  return (
    <section className="page-section">
      <PageHeading eyebrow="HUMAN APPROVED ROUTING" title="LifeTilo routes" description="Review the destination and selected fields before one downstream record is created." />
      <div className="route-overview">
        {(["Task", "Learning Card", "Content", "Memory"] as const).map((destination, index) => (
          <article key={destination}><span className={`destination-icon d${index + 1}`}><Icon name={index === 0 ? "check" : index === 1 ? "spark" : index === 2 ? "note" : "memory"} /></span><div><h3>{destination}</h3><p>Confirmed routes</p></div><strong className="route-count" aria-label={`${routed.filter((entry) => entry.destination === destination).length} routes to ${destination}`}>{routed.filter((entry) => entry.destination === destination).length}</strong></article>
        ))}
      </div>
      <div className="route-controls"><div><strong>{displayed.length}</strong><span>{routeFilter === "not-routed" ? "entries waiting to be routed" : routeFilter === "routed" ? "routed entries" : "total entries"}</span></div><label><span>Show</span><select onChange={(event) => setRouteFilter(event.target.value as typeof routeFilter)} value={routeFilter}><option value="all">All entries</option><option value="not-routed">Not routed</option><option value="routed">Routed</option></select></label></div>
      <div className="route-table-card">
        <div className="route-table-header"><span>Source entry</span><span>Destination</span><span>Status</span><span /></div>
        {displayed.map((entry) => (
          <div className="route-table-row" key={entry.id}><div><strong>{entry.title}</strong><small>{entry.time}</small></div><span>{entry.destination || "Not selected"}</span><span className={entry.state === "routed" ? "status-success" : "status-draft"}>{entry.state === "routed" ? "Confirmed" : "In log"}</span><button onClick={() => onRoute(entry)} type="button">Review <Icon name="arrow" size={14} /></button></div>
        ))}
        {!displayed.length && <div className="admin-empty">No entries match this routing filter.</div>}
      </div>
    </section>
  );
}

type AdminSection = "organizations" | "people" | "teams" | "capabilities" | "ai-usage" | "embedding" | "model-routing" | "ai-log" | "import" | "agents" | "scheduled" | "audit";

function AdminView({ user, members, teams, organizations, aiCalls, auditEvents, mediaAnalysisConfigured, modelRouting, tenantId, onInvite, onOpenImport, onCreateOrganization, onModelRoutingChange, onResendInvitation, onSaveTeam }: {
  user: User;
  members: Member[];
  teams: Team[];
  organizations: Organization[];
  aiCalls: AiCallLog[];
  auditEvents: AuditEvent[];
  mediaAnalysisConfigured: boolean;
  modelRouting: ModelRoutingConfig;
  tenantId: string;
  onInvite: () => void;
  onOpenImport: () => void;
  onCreateOrganization: (name: string) => Promise<string>;
  onModelRoutingChange: (routing: ModelRoutingConfig) => void;
  onResendInvitation: (member: Member) => Promise<string>;
  onSaveTeam: (teamId: string | undefined, name: string, memberIds: string[]) => Promise<string>;
}) {
  const [section, setSection] = useState<AdminSection>("organizations");
  const [organizationOpen, setOrganizationOpen] = useState(false);
  const [routingDraft, setRoutingDraft] = useState<ModelRoutingConfig>(modelRouting);
  const [routingMessage, setRoutingMessage] = useState("");
  const [routingSaving, setRoutingSaving] = useState(false);
  const [resendingInvitationId, setResendingInvitationId] = useState("");
  const [peopleMessage, setPeopleMessage] = useState("");
  const [teamOpen, setTeamOpen] = useState<Team | "new" | null>(null);
  const [usageFrom, setUsageFrom] = useState(() => new Date(Date.now() - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [usageTo, setUsageTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [usageActorId, setUsageActorId] = useState("");
  const [usageReport, setUsageReport] = useState<AiUsageReport | null>(null);
  const [usageMessage, setUsageMessage] = useState("");
  const [usageLoading, setUsageLoading] = useState(false);

  async function saveModelRouting() {
    if (!tenantId) { setRoutingMessage("The organization is still loading."); return; }
    setRoutingSaving(true);
    setRoutingMessage("");
    try {
      const response = await fetch("/api/admin/model-routing", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId, defaultModel: routingDraft.defaultModel, reasoningEffort: routingDraft.reasoningEffort, overrides: routingDraft.overrides }),
      });
      const data = await response.json() as { routing?: ModelRoutingConfig; error?: { message?: string } };
      if (!response.ok || !data.routing) throw new Error(data.error?.message || "Model routing could not be saved.");
      setRoutingDraft(data.routing);
      onModelRoutingChange(data.routing);
      setRoutingMessage("Model routing saved. New AI requests will use this configuration.");
    } catch (error) { setRoutingMessage(error instanceof Error ? error.message : "Model routing could not be saved."); }
    finally { setRoutingSaving(false); }
  }

  async function loadUsageReport() {
    if (!tenantId) return;
    setUsageLoading(true);
    setUsageMessage("");
    const query = new URLSearchParams({ tenantId, from: usageFrom, to: usageTo, timezoneOffset: String(new Date().getTimezoneOffset()) });
    if (usageActorId) query.set("actorId", usageActorId);
    try {
      const response = await fetch(`/api/admin/ai-usage?${query.toString()}`, { headers: { accept: "application/json" } });
      const result = await readJson<AiUsageReport & { error?: { message?: string } }>(response);
      if (!response.ok || !result.selected) throw new Error(result.error?.message || "AI cost usage could not be loaded.");
      setUsageReport(result);
    } catch (error) { setUsageMessage(error instanceof Error ? error.message : "AI cost usage could not be loaded."); }
    finally { setUsageLoading(false); }
  }

  const people: Member[] = members.length
    ? members
    : [{ userId: "owner", displayName: user.displayName, email: user.email, role: "Owner", status: "Active", resendCount: 0 }];

  async function resend(member: Member) {
    if (!member.invitationId) return;
    setResendingInvitationId(member.invitationId);
    setPeopleMessage("");
    const message = await onResendInvitation(member);
    setPeopleMessage(message);
    setResendingInvitationId("");
  }
  const sections: Array<{ id: AdminSection; label: string }> = [
    { id: "organizations", label: "Organizations" },
    { id: "people", label: "People" },
    { id: "teams", label: "Teams" },
    { id: "capabilities", label: "Capabilities" },
    { id: "ai-usage", label: "AI usage" },
    { id: "embedding", label: "Embedding coverage" },
    { id: "model-routing", label: "Model routing" },
    { id: "ai-log", label: "AI call log" },
    { id: "import", label: "Import" },
    { id: "agents", label: "Agents" },
    { id: "scheduled", label: "Scheduled prompts" },
    { id: "audit", label: "Audit log" },
  ];

  return (
    <section className="page-section admin-page">
      <PageHeading eyebrow="TENANT ADMINISTRATION" title="Admin" description="Manage organizations, people, permissions, AI operations, and compliance evidence." />
      <div className="admin-shell">
        <nav className="admin-nav" aria-label="Admin sections">
          {sections.map((item) => <button className={section === item.id ? "active" : ""} key={item.id} onClick={() => { setSection(item.id); if (item.id === "ai-usage" && !usageReport && !usageLoading) void loadUsageReport(); }} type="button">{item.label}</button>)}
        </nav>
        <div className="admin-content">
          {section === "organizations" && (
            <AdminPanel title="Organizations" description="Each organization is an isolated tenant with its own membership and data boundary." action={<button className="primary-button" onClick={() => setOrganizationOpen(true)} type="button"><Icon name="plus" size={16} />New organization</button>}>
              <div className="admin-table admin-organizations"><div className="admin-table-head"><span>Name</span><span>Handle</span><span>People</span><span>Status</span><span>Created</span></div>
                {organizations.length ? organizations.map((organization) => <div className="admin-table-row" key={organization.id}><strong>{organization.name}</strong><span>{organization.id.slice(0, 8)}</span><span>{organization.peopleCount}</span><span className="status-success">{capitalize(organization.status)}</span><span>{formatAdminDate(organization.createdAt)}</span></div>) : <div className="admin-empty">No organizations are available for this role.</div>}
              </div>
            </AdminPanel>
          )}
          {section === "people" && (
            <AdminPanel title="People" description="Pending means the person has not signed in with the invited email. Resend renews access for seven days and opens a ready-to-send email; Accepted updates after their first matching sign-in." action={<button className="primary-button" onClick={onInvite} type="button"><Icon name="plus" size={16} />Invite member</button>}>
              <div className="member-table-header"><span>Member</span><span>Role</span><span>Invitation status</span><span>Action</span></div>
              {people.map((member) => {
                const canResend = Boolean(member.invitationId && ["Pending", "Expired"].includes(member.status));
                const activity = member.status === "Accepted" && member.acceptedAt
                  ? `Accepted ${formatAdminDate(member.acceptedAt)}`
                  : member.invitedAt
                    ? `${member.status === "Expired" ? "Expired" : "Sent"} ${formatAdminDate(member.invitedAt)}${member.resendCount ? ` · resent ${member.resendCount} time${member.resendCount === 1 ? "" : "s"}` : ""}`
                    : "Workspace owner";
                return <div className="member-row" key={`${member.email}-${member.invitationId ?? member.userId}`}><div className="member-name"><span>{member.displayName.slice(0, 1)}</span><div><strong>{member.displayName}</strong><small>{member.email}</small></div></div><span className="member-role">{member.role}</span><div className="member-status"><span className={["Active", "Accepted"].includes(member.status) ? "status-success" : member.status === "Expired" ? "status-error" : "status-draft"}>{member.status}</span><small>{activity}</small></div><div className="member-actions">{canResend ? <button disabled={resendingInvitationId === member.invitationId} onClick={() => resend(member)} type="button"><Icon name="arrow" size={14} />{resendingInvitationId === member.invitationId ? "Sending..." : "Resend invitation"}</button> : <span>{member.status === "Accepted" ? "Access granted" : ""}</span>}</div></div>;
              })}
              {peopleMessage && <p className="people-message" role="status" aria-live="polite">{peopleMessage}</p>}
            </AdminPanel>
          )}
          {section === "teams" && (
            <AdminPanel title="Teams" description="Create a reusable group from accepted organization members, then select that team when sharing an entry." action={<button className="primary-button" onClick={() => setTeamOpen("new")} type="button"><Icon name="plus" size={16} />Create team</button>}>
              <div className="team-grid">{teams.length ? teams.map((team) => {
                const teamPeople = team.memberIds.map((id) => members.find((member) => member.userId === id)).filter((member): member is Member => Boolean(member));
                return <article className="team-card" key={team.id}><div className="team-card-heading"><span><Icon name="users" size={18} /></span><div><strong>{team.name}</strong><small>{team.memberIds.length} member{team.memberIds.length === 1 ? "" : "s"}</small></div><button onClick={() => setTeamOpen(team)} type="button">Edit team</button></div><div className="team-member-list">{teamPeople.map((member) => <span key={member.userId}>{member.displayName}</span>)}</div></article>;
              }) : <div className="admin-empty">No teams yet. Create one and choose accepted members by name.</div>}</div>
              {teamOpen && <TeamModal members={members.filter((member) => member.userId && ["Active", "Accepted"].includes(member.status))} onClose={() => setTeamOpen(null)} onSave={onSaveTeam} team={teamOpen === "new" ? undefined : teamOpen} />}
            </AdminPanel>
          )}
          {section === "capabilities" && (
            <AdminPanel title="Capabilities" description="RBAC separates content access, routing approval, administration, privacy, security, and support.">
              <div className="capability-grid"><div className="capability-head"><span>Role</span><span>Read log</span><span>Route</span><span>Manage people</span><span>Audit</span></div>
                {[["Owner","Yes","Approve","Yes","Yes"],["Workspace admin","No","No","Yes","Yes"],["Collaborator editor","Assigned","Request","No","No"],["Route approver","Assigned","Approve","No","No"],["Security auditor","No","No","No","Yes"]].map((row) => <div key={row[0]}>{row.map((cell) => <span key={cell}>{cell}</span>)}</div>)}
              </div>
            </AdminPanel>
          )}
          {section === "ai-usage" && (
            <AdminPanel title="AI usage and estimated cost" description="Review recorded OpenAI usage for today, a selected date range, or one organization member.">
              <div className="usage-filter-bar"><label><span>From</span><input max={usageTo} onChange={(event) => setUsageFrom(event.target.value)} type="date" value={usageFrom} /></label><label><span>To</span><input min={usageFrom} onChange={(event) => setUsageTo(event.target.value)} type="date" value={usageTo} /></label><label className="usage-user-filter"><span>User</span><select onChange={(event) => setUsageActorId(event.target.value)} value={usageActorId}><option value="">All users</option>{members.filter((member) => member.userId).map((member) => <option key={member.userId} value={member.userId}>{member.displayName} ({member.email})</option>)}</select></label><button className="primary-button" disabled={usageLoading || !usageFrom || !usageTo} onClick={loadUsageReport} type="button">{usageLoading ? "Calculating..." : "Calculate cost"}</button></div>
              {usageMessage && <p className="form-error">{usageMessage}</p>}
              {usageReport && <><div className="admin-metrics usage-metrics"><article><strong>{formatAiCost(usageReport.today.cost)}</strong><span>Today&apos;s estimated cost</span></article><article><strong>{formatAiCost(usageReport.selected.cost)}</strong><span>Selected range cost</span></article><article><strong>{usageReport.selected.openAICalls}</strong><span>OpenAI calls in range</span></article><article><strong>{(usageReport.selected.inputTokens + usageReport.selected.outputTokens).toLocaleString()}</strong><span>Priced tokens in range</span></article></div><div className="usage-user-table"><div className="usage-user-head"><span>User</span><span>Calls</span><span>Input tokens</span><span>Output tokens</span><span>Estimated cost</span></div>{usageReport.byUser.length ? usageReport.byUser.map((row) => <div className="usage-user-row" key={row.userId}><div><strong>{row.displayName}</strong><small>{row.email}</small></div><span>{row.openAICalls}</span><span>{row.inputTokens.toLocaleString()}</span><span>{row.outputTokens.toLocaleString()}</span><strong>{formatAiCost(row.cost)}</strong></div>) : <div className="admin-empty">No AI calls were recorded for this selection.</div>}</div><div className="usage-pricing-note"><div><strong>Pricing basis</strong><p>Estimated with standard short-context token rates effective {formatDateOnly(usageReport.pricing.effectiveDate)}. Calls with missing token counts or an unknown model are excluded from the dollar total ({usageReport.selected.unpricedCalls} in this selection).</p></div><a href={usageReport.pricing.source} rel="noreferrer" target="_blank">Official OpenAI pricing</a></div></>}
            </AdminPanel>
          )}
          {section === "embedding" && <AdminPanel title="Embedding coverage" description="Embedding search is not configured for this tenant."><div className="coverage-card"><strong>0%</strong><div><h3>Not configured</h3><p>No log entries have been embedded. Private keyword search continues to work.</p></div></div></AdminPanel>}
          {section === "model-routing" && (
            <AdminPanel title="Model routing" description="Choose the default ChatGPT model and set a different model for a specific Conscious Log function." action={<button className="primary-button" disabled={routingSaving} onClick={saveModelRouting} type="button">{routingSaving ? "Saving..." : "Save routing"}</button>}>
              <div className="model-routing-config">
                <div className="model-routing-default">
                  <label><span>Default ChatGPT model</span><select onChange={(event) => setRoutingDraft((current) => ({ ...current, defaultModel: event.target.value as OpenAIModel }))} value={routingDraft.defaultModel}>{modelOptions()}</select></label>
                  <label><span>Reasoning level</span><select onChange={(event) => setRoutingDraft((current) => ({ ...current, reasoningEffort: event.target.value as ReasoningEffort }))} value={routingDraft.reasoningEffort}>{(["none", "low", "medium", "high", "xhigh", "max"] as ReasoningEffort[]).map((effort) => <option key={effort} value={effort}>{capitalize(effort)}</option>)}</select></label>
                  <span className={mediaAnalysisConfigured ? "model-connection connected" : "model-connection setup"}>{mediaAnalysisConfigured ? "OpenAI key connected" : "OpenAI key setup required"}</span>
                </div>
                <div className="model-routing-rows">
                  {([
                    ["text_cleanup", "Text editor", "Corrects grammar and spelling, then saves the improved text while preserving its meaning"],
                    ["capture_title", "Capture titles", "Creates a useful subject line for text, list, image, and audio entries"],
                    ["image_description", "Image descriptions", "Scans uploaded or captured pictures and writes the title and visible-content description"],
                    ["document_summary", "Document summaries", "Reads PDF, DOC, and DOCX attachments and writes the title and summary"],
                    ["audio_transcription", "Audio transcription", "Reserved for server-side speech transcription when enabled"],
                    ["assistant", "AI assistant", "Reserved for future tenant-aware assistant requests"],
                  ] as Array<[ModelRouteKey, string, string]>).map(([key, label, description]) => (
                    <div className="model-routing-row" key={key}><div><strong>{label}</strong><p>{description}</p></div><label><span className="sr-only">Model for {label}</span><select onChange={(event) => setRoutingDraft((current) => { const overrides = { ...current.overrides }; const value = event.target.value; if (value === "inherit") delete overrides[key]; else overrides[key] = value as OpenAIModel; return { ...current, overrides }; })} value={routingDraft.overrides[key] ?? "inherit"}><option value="inherit">Inherit default</option>{modelOptions()}</select></label></div>
                  ))}
                </div>
                <div className="model-routing-note"><span>{routingMessage || (routingDraft.updatedAt ? `Last changed ${formatAdminDate(routingDraft.updatedAt)}.` : "No tenant override has been saved yet.")}</span><span>Restricted check-ins continue to use local title extraction.</span></div>
              </div>
            </AdminPanel>
          )}
          {section === "ai-log" && <AdminPanel title="AI call log" description="Provider, model, status, latency, and token metadata for title generation."><div className="admin-table admin-ai-log"><div className="admin-table-head"><span>Time</span><span>Provider</span><span>Model</span><span>Status</span><span>Latency</span></div>{aiCalls.length ? aiCalls.map((call) => <div className="admin-table-row" key={call.id}><span>{formatAdminDate(call.createdAt)}</span><strong>{call.provider}</strong><span>{call.model}</span><span className={call.status === "succeeded" ? "status-success" : "status-draft"}>{capitalize(call.status)}</span><span>{call.latencyMs} ms</span></div>) : <div className="admin-empty">No AI title calls have been recorded yet.</div>}</div></AdminPanel>}
          {section === "import" && <AdminPanel title="Import" description="Bring existing notes into Conscious Log, review every row, then approve the final import." action={<button className="primary-button" onClick={onOpenImport} type="button"><Icon name="upload" size={16} />Open mass import</button>}><div className="import-guide"><article><span><Icon name="note" size={20} /></span><div><strong>What can be imported</strong><p>Text entries with a title, body, and optional categories. Every imported record starts as a private text entry owned by the person running the import.</p></div></article><article><span><Icon name="check" size={20} /></span><div><strong>Required structure</strong><p>Use columns named <b>Title</b> and <b>Entry</b>. Add an optional <b>Category</b> or <b>Categories</b> column. Separate multiple categories with commas, semicolons, or vertical bars.</p><code>Title,Entry,Categories</code></div></article><article><span><Icon name="paperclip" size={20} /></span><div><strong>File types</strong><p>Upload CSV, TSV, XLS, XLSX, or PDF. You can also paste a Google Sheets sharing link. CSV and TSV work directly; spreadsheet and PDF extraction use the configured AI document model.</p></div></article><article><span><Icon name="audit" size={20} /></span><div><strong>Size and record limits</strong><p>Files can be up to 20 MB. CSV and TSV imports accept up to 500 valid rows. Excel and PDF extraction returns up to 200 rows. A title can contain 160 characters, an entry can contain 100,000 characters, and each row can include up to 20 categories.</p></div></article></div><div className="import-example"><strong>Example</strong><div><span>Title</span><span>Entry</span><span>Categories</span><span>Launch decision</span><span>Confirm the release owner before Thursday&apos;s call.</span><span>Project, Decision</span></div><p>You will see a preview where rows can be edited or removed before anything is written to the log.</p></div></AdminPanel>}
          {section === "agents" && <AdminPanel title="Agents" description="No autonomous agents are configured for this tenant."><div className="admin-empty-card"><Icon name="spark" /><h3>No agents configured</h3><p>Agent creation stays disabled until a policy, allowed data scope, and owner are defined.</p></div></AdminPanel>}
          {section === "scheduled" && <AdminPanel title="Scheduled prompts" description="No scheduled prompts are configured for this tenant."><div className="admin-empty-card"><Icon name="timeline" /><h3>No schedules configured</h3><p>Scheduled processing requires explicit tenant policy and a human-approved destination.</p></div></AdminPanel>}
          {section === "audit" && <AdminPanel title="Audit log" description="Content-free evidence records actor, tenant, action, outcome, time, and request context."><div className="admin-table admin-audit-log"><div className="admin-table-head"><span>Time</span><span>Action</span><span>Resource</span><span>Outcome</span></div>{auditEvents.length ? auditEvents.map((event) => <div className="admin-table-row" key={event.id}><span>{formatAdminDate(event.occurredAt)}</span><strong>{event.action}</strong><span>{event.resourceType}</span><span className={event.outcome === "success" ? "status-success" : "status-draft"}>{capitalize(event.outcome)}</span></div>) : <div className="admin-empty">No audit events are available for this role.</div>}</div></AdminPanel>}
        </div>
      </div>
      {organizationOpen && <NewOrganizationModal onClose={() => setOrganizationOpen(false)} onCreate={async (name) => { const error = await onCreateOrganization(name); if (!error) setOrganizationOpen(false); return error; }} />}
    </section>
  );
}

function AdminPanel({ title, description, action, children }: { title: string; description: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <section className="admin-panel"><div className="admin-panel-heading"><div><h2>{title}</h2><p>{description}</p></div>{action}</div>{children}</section>;
}

function modelOptions() {
  return <>
    <option value="gpt-5.6-sol">GPT-5.6 Sol - highest capability</option>
    <option value="gpt-5.6-terra">GPT-5.6 Terra - balanced</option>
    <option value="gpt-5.6-luna">GPT-5.6 Luna - lowest cost</option>
  </>;
}

function NewOrganizationModal({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string) => Promise<string> }) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit() {
    if (!name.trim()) { setMessage("Enter an organization name."); return; }
    setSaving(true); setMessage(await onCreate(name.trim())); setSaving(false);
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><section className="invite-modal" aria-labelledby="organization-title" aria-modal="true" onMouseDown={(event) => event.stopPropagation()} role="dialog"><div className="modal-header"><div><p className="section-kicker">TENANT ADMINISTRATION</p><h2 id="organization-title">New organization</h2></div><button aria-label="Close" onClick={onClose} type="button"><Icon name="close" /></button></div><p className="invite-copy">This creates a separate tenant boundary and makes you its owner.</p><label className="form-field"><span>Organization name</span><input autoFocus maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="Organization name" value={name} /></label>{message && <p className="form-error">{message}</p>}<div className="modal-actions"><button onClick={onClose} type="button">Cancel</button><button className="primary-button" disabled={saving} onClick={submit} type="button">{saving ? "Creating..." : "Create organization"}<Icon name="arrow" size={16} /></button></div></section></div>;
}

function InviteModal({ onClose, onInvite }: { onClose: () => void; onInvite: (email: string, role: string) => Promise<string> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("collaborator_viewer");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    const error = await onInvite(email.trim(), role);
    setSaving(false);
    setMessage(error);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="invite-modal" aria-labelledby="invite-title" aria-modal="true" onMouseDown={(event) => event.stopPropagation()} role="dialog">
        <div className="modal-header"><div><p className="section-kicker">WORKSPACE ACCESS</p><h2 id="invite-title">Invite a member</h2></div><button aria-label="Close invitation" onClick={onClose} type="button"><Icon name="close" /></button></div>
        <p className="invite-copy">Choose the smallest role that covers this person&apos;s work. The invitation expires after seven days.</p>
        <label className="form-field"><span>Email address</span><input autoFocus onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" type="email" value={email} /></label>
        <label className="form-field"><span>Workspace role</span><select onChange={(event) => setRole(event.target.value)} value={role}><option value="collaborator_viewer">Collaborator viewer</option><option value="collaborator_editor">Collaborator editor</option><option value="route_approver">Route approver</option><option value="workspace_admin">Workspace admin</option><option value="privacy_admin">Privacy admin</option><option value="security_auditor">Security auditor</option><option value="support_engineer">Support engineer</option></select></label>
        <div className="role-explainer"><Icon name="lock" size={17} /><p>Workspace administrators manage access and policy. They do not receive journal-content access without a separate grant.</p></div>
        {message && <p className="form-error">{message}</p>}
        <div className="modal-actions"><button onClick={onClose} type="button">Cancel</button><button className="primary-button" disabled={saving} onClick={submit} type="button">{saving ? "Creating invitation..." : "Create invitation"}<Icon name="arrow" size={16} /></button></div>
      </section>
    </div>
  );
}

function TeamModal({ members, onClose, onSave, team }: { members: Member[]; onClose: () => void; onSave: (teamId: string | undefined, name: string, memberIds: string[]) => Promise<string>; team?: Team }) {
  const [name, setName] = useState(team?.name ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(team?.memberIds ?? []);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  async function submit() {
    if (!name.trim()) { setMessage("Enter a team name."); return; }
    if (!memberIds.length) { setMessage("Choose at least one accepted member."); return; }
    setSaving(true);
    const error = await onSave(team?.id, name.trim(), memberIds);
    setSaving(false);
    if (error) { setMessage(error); return; }
    onClose();
  }
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><section className="invite-modal team-modal" aria-labelledby="team-title" aria-modal="true" onMouseDown={(event) => event.stopPropagation()} role="dialog"><div className="modal-header"><div><p className="section-kicker">TEAM BUILDER</p><h2 id="team-title">{team ? "Edit team" : "Create a team"}</h2></div><button aria-label="Close team builder" onClick={onClose} type="button"><Icon name="close" /></button></div><p className="invite-copy">Give the team a recognizable name, then choose accepted organization members. This team will appear in entry sharing controls.</p><label className="form-field"><span>Team name</span><input autoFocus maxLength={80} onChange={(event) => setName(event.target.value)} placeholder="For example, Product team" value={name} /></label><fieldset className="team-member-picker"><legend>Team members</legend>{members.length ? members.map((member) => <label key={member.userId}><input checked={memberIds.includes(member.userId)} onChange={(event) => setMemberIds((current) => event.target.checked ? [...new Set([...current, member.userId])] : current.filter((id) => id !== member.userId))} type="checkbox" /><span><strong>{member.displayName}</strong><small>{member.email} · {member.role}</small></span></label>) : <p>Invite a member and wait for acceptance before building a team.</p>}</fieldset>{message && <p className="form-error">{message}</p>}<div className="modal-actions"><button onClick={onClose} type="button">Cancel</button><button className="primary-button" disabled={saving || !members.length} onClick={submit} type="button">{saving ? "Saving..." : team ? "Save team" : "Create team"}<Icon name="arrow" size={16} /></button></div></section></div>;
}

type ImportRow = { title: string; entry: string; categories: string[] };

function BulkImportModal({ onClose, onImported, tenantId }: { onClose: () => void; onImported: (count: number) => void; tenantId: string }) {
  const [source, setSource] = useState<"file" | "google">("file");
  const [file, setFile] = useState<File | null>(null);
  const [sheetUrl, setSheetUrl] = useState("");
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function previewImport() {
    setBusy(true); setMessage(""); setRows([]);
    let response: Response;
    if (source === "google") {
      response = await fetch("/api/imports/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId, googleSheetUrl: sheetUrl }) });
    } else {
      if (!file) { setBusy(false); setMessage("Choose a CSV, Excel, or PDF file."); return; }
      const form = new FormData(); form.set("tenantId", tenantId); form.set("file", file, file.name);
      response = await fetch("/api/imports/parse", { method: "POST", body: form });
    }
    const result = await readJson<{ rows?: ImportRow[]; error?: { message?: string } }>(response);
    setBusy(false);
    if (!response.ok || !result.rows?.length) { setMessage(result.error?.message || "No importable entries were found."); return; }
    setRows(result.rows); setMessage(`${result.rows.length} entries are ready for review.`);
  }

  async function commitImport() {
    setBusy(true); setMessage("Importing entries...");
    const response = await fetch("/api/imports/commit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenantId, rows }) });
    const result = await readJson<{ imported?: number; error?: { message?: string } }>(response);
    setBusy(false);
    if (!response.ok || !result.imported) { setMessage(result.error?.message || "The entries could not be imported."); return; }
    onImported(result.imported);
  }

  function updateRow(index: number, changes: Partial<ImportRow>) { setRows((current) => current.map((row, position) => position === index ? { ...row, ...changes } : row)); }

  return <div className="modal-backdrop" role="presentation"><section aria-labelledby="bulk-import-title" aria-modal="true" className="route-modal bulk-import-modal" role="dialog"><div className="modal-header"><div><p className="section-kicker">MASS UPLOAD</p><h2 id="bulk-import-title">Import entries</h2></div><button aria-label="Close import" onClick={onClose} type="button"><Icon name="close" size={16} /></button></div><p className="invite-copy">Use columns named <strong>Title</strong>, <strong>Entry</strong>, and optional <strong>Category</strong> or <strong>Categories</strong>. Separate multiple categories with commas, semicolons, or pipes.</p><div className="import-source-tabs"><button className={source === "file" ? "active" : ""} onClick={() => { setSource("file"); setRows([]); }} type="button">Upload a file</button><button className={source === "google" ? "active" : ""} onClick={() => { setSource("google"); setRows([]); }} type="button">Google Sheet</button></div>{source === "file" ? <label className="import-file-drop"><Icon name="upload" size={24} /><strong>{file?.name || "Choose CSV, Excel, or PDF"}</strong><span>CSV works without AI. Excel and PDF use the configured document model.</span><input accept=".csv,.tsv,.xls,.xlsx,.pdf" onChange={(event) => { setFile(event.target.files?.[0] || null); setRows([]); }} type="file" /></label> : <label className="form-field"><span>Google Sheets sharing link</span><input onChange={(event) => setSheetUrl(event.target.value)} placeholder="https://docs.google.com/spreadsheets/d/..." value={sheetUrl} /><small>Set the sheet to “Anyone with the link can view.”</small></label>}<div className="import-template-row"><a download="conscious-log-import-template.csv" href={'data:text/csv;charset=utf-8,Title%2CEntry%2CCategories%0AProject%20idea%2CDescribe%20the%20idea%20here%2CProject%3BIdea'}>Download CSV template</a><button disabled={busy || (source === "file" ? !file : !sheetUrl.trim())} onClick={previewImport} type="button">{busy && !rows.length ? "Reading..." : "Preview import"}</button></div>{message && <p className={`import-message ${rows.length ? "ready" : ""}`}>{message}</p>}{rows.length ? <><div className="import-preview-table"><div className="import-preview-head"><span>Title</span><span>Entry</span><span>Categories</span><span /></div>{rows.slice(0, 100).map((row, index) => <div className="import-preview-row" key={`${index}-${row.title}`}><input aria-label={`Title row ${index + 1}`} onChange={(event) => updateRow(index, { title: event.target.value })} value={row.title} /><textarea aria-label={`Entry row ${index + 1}`} onChange={(event) => updateRow(index, { entry: event.target.value })} value={row.entry} /><input aria-label={`Categories row ${index + 1}`} onChange={(event) => updateRow(index, { categories: event.target.value.split(/[,;|]/).map((value) => value.trim()).filter(Boolean) })} value={row.categories.join(", ")} /><button aria-label={`Remove row ${index + 1}`} onClick={() => setRows((current) => current.filter((_, position) => position !== index))} type="button"><Icon name="trash" size={15} /></button></div>)}</div>{rows.length > 100 && <p className="import-overflow-note">Showing the first 100 rows. All {rows.length} reviewed rows will be imported.</p>}<div className="modal-actions"><button disabled={busy} onClick={onClose} type="button">Cancel</button><button className="primary-button" disabled={busy || !rows.length} onClick={commitImport} type="button">{busy ? "Importing..." : `Import ${rows.length} entries`}</button></div></> : null}</section></div>;
}

function RouteModal({ destination, entry, onClose, onConfirm, onDestinationChange }: {
  destination: "Task" | "Learning Card" | "Content" | "Memory";
  entry: Entry;
  onClose: () => void;
  onConfirm: () => void;
  onDestinationChange: (destination: "Task" | "Learning Card" | "Content" | "Memory") => void;
}) {
  const destinations = ["Task", "Learning Card", "Content", "Memory"] as const;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="route-modal" aria-labelledby="route-title" aria-modal="true" onMouseDown={(event) => event.stopPropagation()} role="dialog">
        <div className="modal-header"><div><p className="section-kicker">LIFETILO ROUTE PREVIEW</p><h2 id="route-title">Choose one destination</h2></div><button aria-label="Close route preview" onClick={onClose} type="button"><Icon name="close" /></button></div>
        <div className="source-preview"><span><Icon name="note" /></span><div><small>Source stays in Conscious Log</small><strong>{entry.title}</strong><p>{entry.body.slice(0, 170)}</p></div></div>
        <div className="destination-grid">
          {destinations.map((item, index) => (
            <button className={destination === item ? "active" : ""} key={item} onClick={() => onDestinationChange(item)} type="button"><span className={`destination-icon d${index + 1}`}><Icon name={index === 0 ? "check" : index === 1 ? "spark" : index === 2 ? "note" : "memory"} /></span><strong>{item}</strong><small>{["A concrete action", "Reusable guidance", "Reference material", "Persistent context"][index]}</small><i /></button>
          ))}
        </div>
        <div className="route-field-map">
          <h3>{destination} fields to create</h3>
          <div><span>{destination === "Task" ? "Task title" : "Title"}</span><strong>{entry.title}</strong></div>
          <div><span>{destination === "Task" ? "Task notes" : "Body"}</span><p>{entry.body || "No body text"}</p></div>
          {entry.mediaFilename && <div><span>Attachment</span><strong>{entry.mediaFilename}</strong></div>}
          <small><Icon name="lock" size={14} /> The original entry stays unchanged in Conscious Log.</small>
        </div>
        <div className="modal-actions"><button onClick={onClose} type="button">Keep in log</button><button className="primary-button" onClick={onConfirm} type="button">Create {destination} record <Icon name="arrow" size={16} /></button></div>
      </section>
    </div>
  );
}

function PageHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return <div className="page-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><span>{description}</span></div>;
}

async function prepareImagePreview(file: File): Promise<File> {
  const supported = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type);
  const maximumPreviewBytes = 600_000;
  if (supported && file.size <= maximumPreviewBytes) return file;
  if (!file.type.startsWith("image/")) throw new Error("Choose a JPEG, PNG, or WebP picture.");
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("This image format cannot be read for AI preview. Choose a JPEG, PNG, or WebP picture."); }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) { bitmap.close(); throw new Error("The browser could not prepare this image for AI reading."); }
  let preview: Blob | null = null;
  for (const maximumDimension of [1_600, 1_300, 1_050, 850]) {
    const scale = Math.min(1, maximumDimension / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [.82, .68, .54]) {
      preview = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (preview && preview.size <= maximumPreviewBytes) break;
    }
    if (preview && preview.size <= maximumPreviewBytes) break;
  }
  bitmap.close();
  if (!preview || preview.size > maximumPreviewBytes) throw new Error("The browser could not make a safe AI preview from this image.");
  return new File([preview], `${file.name.replace(/\.[^.]+$/, "") || "image"}-ai-preview.jpg`, { type: "image/jpeg" });
}

async function uploadMediaInChunks(
  media: NonNullable<ComposerSubmission["media"]>,
  tenantId: string,
  captureId: string,
  onProgress: (progress: number) => void,
) {
  const mimeType = inferMimeType(media.filename, media.blob.type);
  const initResponse = await fetch("/api/uploads/init", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tenantId, captureId, kind: media.kind, filename: media.filename, mimeType, sizeBytes: media.blob.size }),
  });
  const initialized = await readJson<{ upload?: { assetId: string; chunkSize: number }; error?: { message?: string } }>(initResponse);
  if (!initResponse.ok || !initialized.upload) return { error: initialized.error?.message || `Upload could not start (${initResponse.status}).` };
  const { assetId, chunkSize } = initialized.upload;
  const totalChunks = Math.ceil(media.blob.size / chunkSize);
  for (let index = 0; index < totalChunks; index += 1) {
    const chunk = media.blob.slice(index * chunkSize, Math.min(media.blob.size, (index + 1) * chunkSize));
    const chunkResponse = await fetch(`/api/uploads/chunk?tenantId=${encodeURIComponent(tenantId)}&assetId=${encodeURIComponent(assetId)}&index=${index}`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: chunk,
    });
    if (!chunkResponse.ok) {
      const failed = await readJson<{ error?: { message?: string } }>(chunkResponse);
      return { error: failed.error?.message || `Upload stopped at ${Math.round((index / totalChunks) * 100)}%.` };
    }
    onProgress(Math.round(((index + 1) / totalChunks) * 100));
  }
  const completeResponse = await fetch("/api/uploads/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tenantId, assetId, totalChunks }),
  });
  const completed = await readJson<{ asset?: { id: string }; error?: { message?: string } }>(completeResponse);
  if (!completeResponse.ok || !completed.asset) return { error: completed.error?.message || "The upload could not be completed." };
  return { asset: completed.asset };
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  try { return JSON.parse(text) as T; }
  catch {
    const message = response.status === 413
      ? "The image request was too large. Conscious Log now prepares a smaller AI copy automatically. Select the picture again."
      : `The server returned ${response.status} while processing the file.`;
    return { error: { message } } as T;
  }
}

function clientId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function inferMimeType(filename: string, supplied: string) {
  if (supplied) return supplied;
  const extension = filename.toLowerCase().split(".").pop();
  if (extension === "pdf") return "application/pdf";
  if (extension === "doc") return "application/msword";
  if (extension === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (extension === "md") return "text/markdown";
  if (extension === "txt") return "text/plain";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "heic") return "image/heic";
  return "image/jpeg";
}

function capitalize(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }

function parseFlags(value: unknown): Flag[] {
  if (!value) return [];
  try {
    const flags = JSON.parse(String(value)) as Array<Record<string, unknown>>;
    return flags.map((flag) => ({ id: String(flag.id), name: String(flag.name), color: String(flag.color || "violet"), active: Boolean(flag.active) }));
  } catch {
    return [];
  }
}

function normalizeEntryType(value: string): EntryType {
  if (value === "note") return "text";
  if (value === "checklist") return "list";
  return (["text", "list", "image", "drawing", "audio", "check-in"] as const).includes(value as EntryType) ? value as EntryType : "text";
}

function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatRole(value: string) { return value.split("_").map(capitalize).join(" "); }

function formatEntryTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatReminder(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Reminder set";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function formatAdminDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function formatDateOnly(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

function formatAiCost(value: number) {
  if (value === 0) return "$0.00";
  return value < 0.01
    ? `$${value.toLocaleString([], { minimumFractionDigits: 6, maximumFractionDigits: 6 })}`
    : `$${value.toLocaleString([], { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

type IconName = "home" | "timeline" | "spark" | "route" | "users" | "chevron" | "lock" | "more" | "search" | "bell" | "plus" | "note" | "check" | "heart" | "paperclip" | "mic" | "tag" | "image" | "camera" | "pencil" | "arrow" | "memory" | "audit" | "close" | "pin" | "palette" | "clock" | "user-plus" | "archive" | "copy" | "trash" | "upload";

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    home: <><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-7h5v7"/></>,
    timeline: <><path d="M4 6h16M4 12h10M4 18h13"/><circle cx="19" cy="12" r="1"/></>,
    spark: <><path d="m12 2 1.4 5.1L18 10l-4.6 2.9L12 18l-1.4-5.1L6 10l4.6-2.9L12 2Z"/><path d="m19 16 .6 2.1L22 19.5l-2.4 1.4L19 23l-.6-2.1-2.4-1.4 2.4-1.4L19 16Z"/></>,
    route: <><circle cx="6" cy="5" r="2"/><circle cx="18" cy="19" r="2"/><path d="M8 5h4a4 4 0 0 1 4 4v6M16 15l-3-3M16 15l3-3"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>, lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>, search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>, plus: <path d="M12 5v14M5 12h14"/>,
    note: <><path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h6"/></>, check: <><rect x="3" y="3" width="18" height="18" rx="4"/><path d="m8 12 3 3 6-7"/></>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>,
    paperclip: <path d="m21.4 11.6-8.9 8.9a6 6 0 0 1-8.5-8.5l9.6-9.6a4 4 0 0 1 5.7 5.7l-9.6 9.6a2 2 0 0 1-2.8-2.8l8.9-8.9"/>,
    mic: <><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/></>, tag: <><path d="M20 12 12 20 4 12V4h8z"/><circle cx="9" cy="9" r="1.5"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m3 17 5-5 4 4 3-3 6 6"/></>,
    camera: <><path d="M14.5 5 13 3h-2L9.5 5H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4.5Z"/><circle cx="12" cy="12.5" r="4"/></>,
    pencil: <><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z"/><path d="m14 7 3 3M4 20h5"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>, memory: <><path d="M8 3h8v3h3v12h-3v3H8v-3H5V6h3z"/><path d="M9 9h6v6H9z"/></>,
    audit: <><path d="M4 3h16v18H4z"/><path d="M8 8h8M8 12h8M8 16h5"/></>, close: <path d="m6 6 12 12M18 6 6 18"/>,
    pin: <><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z"/><path d="M12 14v7"/></>,
    palette: <><path d="M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 0-4H12a1.5 1.5 0 0 1 0-3h3a6 6 0 0 0 0-12Z"/><circle cx="7.5" cy="10" r="1"/><circle cx="9" cy="6.5" r="1"/><circle cx="14" cy="6.5" r="1"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    "user-plus": <><path d="M15 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M19 8v6M16 11h6"/></>,
    archive: <><path d="M3 6h18v4H3zM5 10v10h14V10M9 14h6"/></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/></>,
    upload: <><path d="M12 16V4M7 9l5-5 5 5"/><path d="M5 14v6h14v-6"/></>,
  };
  return <svg aria-hidden="true" fill="none" height={size} viewBox="0 0 24 24" width={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">{paths[name]}</svg>;
}
