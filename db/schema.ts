import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const tenants = sqliteTable("tenants", {
  id: text("id").primaryKey(), name: text("name").notNull(), status: text("status").notNull().default("active"),
  region: text("region").notNull().default("us"), retentionDays: integer("retention_days").notNull().default(365), createdAt: text("created_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(), email: text("email").notNull(), displayName: text("display_name").notNull(),
  status: text("status").notNull().default("active"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("users_email_unique").on(table.email)]);

export const tenantCategories = sqliteTable("tenant_categories", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  name: text("name").notNull(), color: text("color").notNull().default("teal"),
  createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [uniqueIndex("tenant_category_unique").on(table.tenantId, table.name)]);

export const memberships = sqliteTable("memberships", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  userId: text("user_id").notNull().references(() => users.id), role: text("role").notNull(),
  status: text("status").notNull().default("active"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("membership_tenant_user_unique").on(table.tenantId, table.userId)]);

export const teams = sqliteTable("teams", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  name: text("name").notNull(), createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, (table) => [uniqueIndex("team_tenant_name_unique").on(table.tenantId, table.name)]);

export const teamMembers = sqliteTable("team_members", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  teamId: text("team_id").notNull().references(() => teams.id), userId: text("user_id").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("team_member_unique").on(table.teamId, table.userId)]);

export const captures = sqliteTable("captures", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  ownerId: text("owner_id").notNull().references(() => users.id), captureType: text("capture_type").notNull(),
  titleRaw: text("title_raw"), bodyRaw: text("body_raw"), state: text("state").notNull().default("active"),
  classification: text("classification").notNull().default("confidential"), visibility: text("visibility").notNull().default("private"),
  version: integer("version").notNull().default(1), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
  pinnedAt: text("pinned_at"), backgroundKey: text("background_key").notNull().default("plain"), reminderAt: text("reminder_at"),
  reminderLocation: text("reminder_location"),
  archivedAt: text("archived_at"), deletedAt: text("deleted_at"),
});

export const captureCollaborators = sqliteTable("capture_collaborators", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), userId: text("user_id").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("capture_collaborator_unique").on(table.captureId, table.userId)]);

export const captureTeams = sqliteTable("capture_teams", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), teamId: text("team_id").notNull().references(() => teams.id),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("capture_team_unique").on(table.captureId, table.teamId)]);

export const captureVersions = sqliteTable("capture_versions", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), versionNo: integer("version_no").notNull(),
  snapshotJson: text("snapshot_json").notNull(), changedBy: text("changed_by").notNull().references(() => users.id),
  changeReason: text("change_reason"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("capture_version_unique").on(table.captureId, table.versionNo)]);

export const checklistItems = sqliteTable("checklist_items", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), position: integer("position").notNull(),
  textRaw: text("text_raw").notNull(), checked: integer("checked", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("checklist_item_position_unique").on(table.captureId, table.position)]);

export const captureLabels = sqliteTable("capture_labels", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("capture_label_unique").on(table.captureId, table.name)]);

export const tenantFlags = sqliteTable("tenant_flags", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  name: text("name").notNull(), color: text("color").notNull().default("violet"),
  active: integer("active", { mode: "boolean" }).notNull().default(true), createdAt: text("created_at").notNull(), deletedAt: text("deleted_at"),
}, (table) => [uniqueIndex("tenant_flag_unique").on(table.tenantId, table.name)]);

export const captureFlags = sqliteTable("capture_flags", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), flagId: text("flag_id").notNull().references(() => tenantFlags.id),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("capture_flag_unique").on(table.captureId, table.flagId)]);

export const mediaAssets = sqliteTable("media_assets", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), ownerId: text("owner_id").notNull().references(() => users.id),
  kind: text("kind").notNull(), objectKey: text("object_key").notNull(), mimeType: text("mime_type").notNull(),
  filename: text("filename").notNull(), sizeBytes: integer("size_bytes").notNull(), sha256: text("sha256").notNull(),
  state: text("state").notNull().default("ready"), analysisState: text("analysis_state").notNull().default("pending"),
  analysisErrorCode: text("analysis_error_code"), analyzedAt: text("analyzed_at"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("media_object_key_unique").on(table.objectKey)]);

export const consciousCheckins = sqliteTable("conscious_checkins", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  ownerId: text("owner_id").notNull().references(() => users.id), captureId: text("capture_id").notNull().references(() => captures.id),
  mode: text("mode").notNull().default("quick"), observedAt: text("observed_at").notNull(), timezone: text("timezone").notNull(),
  moodValence: integer("mood_valence"), energyScore: integer("energy_score"), clarityScore: integer("clarity_score"), stressScore: integer("stress_score"),
  emotionJson: text("emotion_json").notNull().default("[]"), analysisState: text("analysis_state").notNull().default("excluded"),
  version: integer("version").notNull().default(1), createdAt: text("created_at").notNull(),
});

export const routeRequests = sqliteTable("route_requests", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), destination: text("destination").notNull(),
  status: text("status").notNull().default("approved"), payloadVersion: integer("payload_version").notNull().default(1),
  payloadHash: text("payload_hash").notNull(), approvedBy: text("approved_by").notNull().references(() => users.id),
  approvedAt: text("approved_at").notNull(), externalRef: text("external_ref"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("route_primary_capture_unique").on(table.captureId)]);

export const routedRecords = sqliteTable("routed_records", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  captureId: text("capture_id").notNull().references(() => captures.id), destination: text("destination").notNull(),
  titleRaw: text("title_raw").notNull(), bodyRaw: text("body_raw"), notesRaw: text("notes_raw"),
  status: text("status").notNull().default("created"), createdBy: text("created_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("routed_record_capture_unique").on(table.captureId)]);

export const routedRecordAttachments = sqliteTable("routed_record_attachments", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  routedRecordId: text("routed_record_id").notNull().references(() => routedRecords.id),
  mediaAssetId: text("media_asset_id").notNull().references(() => mediaAssets.id),
  destinationField: text("destination_field").notNull().default("attachments"), createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("routed_record_attachment_unique").on(table.routedRecordId, table.mediaAssetId)]);

export const aiCallLogs = sqliteTable("ai_call_logs", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  actorId: text("actor_id").notNull().references(() => users.id), captureId: text("capture_id").references(() => captures.id),
  purpose: text("purpose").notNull(), provider: text("provider").notNull(), model: text("model").notNull(),
  status: text("status").notNull(), inputChars: integer("input_chars").notNull(), inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"), latencyMs: integer("latency_ms").notNull(), errorCode: text("error_code"),
  createdAt: text("created_at").notNull(),
});

export const aiModelRouting = sqliteTable("ai_model_routing", {
  tenantId: text("tenant_id").primaryKey().references(() => tenants.id),
  defaultModel: text("default_model").notNull().default("gpt-5.6-luna"),
  reasoningEffort: text("reasoning_effort").notNull().default("medium"),
  overridesJson: text("overrides_json").notNull().default("{}"),
  updatedBy: text("updated_by").notNull().references(() => users.id),
  updatedAt: text("updated_at").notNull(),
});

export const consentRecords = sqliteTable("consent_records", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id),
  userId: text("user_id").notNull().references(() => users.id), purposeCode: text("purpose_code").notNull(),
  policyVersion: text("policy_version").notNull(), status: text("status").notNull(), createdAt: text("created_at").notNull(), revokedAt: text("revoked_at"),
});

export const invitations = sqliteTable("invitations", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id), email: text("email").notNull(),
  role: text("role").notNull(), status: text("status").notNull().default("pending"), invitedBy: text("invited_by").notNull().references(() => users.id),
  createdAt: text("created_at").notNull(), expiresAt: text("expires_at").notNull(), acceptedAt: text("accepted_at"),
  resendCount: integer("resend_count").notNull().default(0),
}, (table) => [uniqueIndex("invitation_tenant_email_unique").on(table.tenantId, table.email)]);

export const auditEvents = sqliteTable("audit_events", {
  id: text("id").primaryKey(), tenantId: text("tenant_id").notNull().references(() => tenants.id), actorId: text("actor_id").notNull(),
  action: text("action").notNull(), resourceType: text("resource_type").notNull(), resourceId: text("resource_id").notNull(),
  outcome: text("outcome").notNull(), requestId: text("request_id").notNull(), reasonCode: text("reason_code"),
  metadataRedacted: text("metadata_redacted").notNull().default("{}"), previousHash: text("previous_hash").notNull(),
  entryHash: text("entry_hash").notNull(), occurredAt: text("occurred_at").notNull(),
});
