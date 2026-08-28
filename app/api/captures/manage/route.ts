import { ApiError, apiFailure, authorize, database, requireTenantContext, writeAuditEvent } from "../../../../lib/security";

const BACKGROUNDS = ["plain", "mint", "sand", "rose", "lavender", "sky", "confetti", "leaves"];

export async function PATCH(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; captureId?: string; action?: string; value?: string | null };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    if (!payload.captureId) throw new ApiError(422, "VALIDATION_ERROR", "Choose an entry.");
    const db = database();
    const capture = await db.prepare(`SELECT c.id, c.owner_id, c.title_raw, c.body_raw, c.capture_type, c.classification, c.visibility, c.version,
        EXISTS(SELECT 1 FROM capture_collaborators cc WHERE cc.capture_id = c.id AND cc.tenant_id = c.tenant_id AND cc.user_id = ?) AS is_collaborator
      FROM captures c WHERE c.id = ? AND c.tenant_id = ? AND c.deleted_at IS NULL LIMIT 1`)
      .bind(context.actorId, payload.captureId, context.tenantId).first<{ id: string; owner_id: string; title_raw: string | null; body_raw: string | null; capture_type: string; classification: string; visibility: string; version: number; is_collaborator: number }>();
    if (!capture) throw new ApiError(404, "CAPTURE_NOT_FOUND", "That entry is no longer available.");
    if (context.role !== "owner" && capture.owner_id !== context.actorId && !capture.is_collaborator) throw new ApiError(403, "FORBIDDEN", "You cannot change this entry.");
    const now = new Date().toISOString();
    if (payload.action === "edit") {
      const change = payload.value ? JSON.parse(payload.value) as { title?: string; body?: string } : {};
      const title = String(change.title ?? "").trim().slice(0, 160);
      const body = String(change.body ?? "").trim().slice(0, 100000);
      if (!title) throw new ApiError(422, "VALIDATION_ERROR", "Enter a title before saving.");
      const nextVersion = Number(capture.version || 1) + 1;
      await db.batch([
        db.prepare("UPDATE captures SET title_raw = ?, body_raw = ?, version = ?, updated_at = ? WHERE id = ? AND tenant_id = ?")
          .bind(title, body, nextVersion, now, capture.id, context.tenantId),
        db.prepare("INSERT INTO capture_versions (id, tenant_id, capture_id, version_no, snapshot_json, changed_by, change_reason, created_at) VALUES (?, ?, ?, ?, ?, ?, 'manual_edit', ?)")
          .bind(crypto.randomUUID(), context.tenantId, capture.id, nextVersion, JSON.stringify({ title, body, captureType: capture.capture_type, classification: capture.classification, visibility: capture.visibility }), context.actorId, now),
      ]);
      await writeAuditEvent({ context, action: "capture.edited", resourceType: "capture", resourceId: capture.id, outcome: "success", metadata: { version: nextVersion } });
      return Response.json({ updated: true, capture: { id: capture.id, title, body, version: nextVersion }, at: now });
    } else if (payload.action === "remove_attachment") {
      if (capture.owner_id !== context.actorId && context.role !== "owner") throw new ApiError(403, "FORBIDDEN", "Only the entry owner can remove an attachment.");
      const mediaId = String(payload.value || "");
      const media = await db.prepare("SELECT id FROM media_assets WHERE id = ? AND capture_id = ? AND tenant_id = ? AND state = 'ready' LIMIT 1")
        .bind(mediaId, capture.id, context.tenantId).first<{ id: string }>();
      if (!media) throw new ApiError(404, "MEDIA_NOT_FOUND", "That attachment is no longer available.");
      await db.prepare("UPDATE media_assets SET state = 'deleted', analysis_state = 'removed' WHERE id = ? AND capture_id = ? AND tenant_id = ?")
        .bind(media.id, capture.id, context.tenantId).run();
      await writeAuditEvent({ context, action: "capture.attachment_removed", resourceType: "capture", resourceId: capture.id, outcome: "success", metadata: { mediaId: media.id } });
      return Response.json({ updated: true, removedMediaId: media.id, at: now });
    } else if (payload.action === "pin") {
      const value = payload.value === "on" ? now : null;
      await db.prepare("UPDATE captures SET pinned_at = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(value, now, capture.id, context.tenantId).run();
    } else if (payload.action === "background") {
      const value = BACKGROUNDS.includes(payload.value || "") ? payload.value : "plain";
      await db.prepare("UPDATE captures SET background_key = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(value, now, capture.id, context.tenantId).run();
    } else if (payload.action === "reminder") {
      const reminder = payload.value ? JSON.parse(payload.value) as { at?: string; location?: string } : {};
      const at = reminder.at ? new Date(reminder.at).toISOString() : null;
      const location = reminder.location?.trim().slice(0, 200) || null;
      await db.prepare("UPDATE captures SET reminder_at = ?, reminder_location = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(at, location, now, capture.id, context.tenantId).run();
    } else if (payload.action === "archive") {
      const value = payload.value === "on" ? now : null;
      await db.prepare("UPDATE captures SET archived_at = ?, state = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(value, value ? "archived" : "active", now, capture.id, context.tenantId).run();
    } else if (payload.action === "sharing") {
      if (capture.owner_id !== context.actorId && context.role !== "owner") throw new ApiError(403, "FORBIDDEN", "Only the entry owner can change sharing.");
      const sharing = payload.value ? JSON.parse(payload.value) as { visibility?: string; collaboratorIds?: string[]; teamIds?: string[] } : {};
      const visibility = ["private", "shared", "tenant"].includes(sharing.visibility ?? "") ? sharing.visibility as "private" | "shared" | "tenant" : "private";
      const validUserIds: string[] = [];
      const validTeamIds: string[] = [];
      if (visibility === "shared") {
        for (const userId of [...new Set(Array.isArray(sharing.collaboratorIds) ? sharing.collaboratorIds.filter((value): value is string => typeof value === "string") : [])].slice(0, 50)) {
          const member = await db.prepare("SELECT 1 AS found FROM memberships WHERE tenant_id = ? AND user_id = ? AND status = 'active' LIMIT 1").bind(context.tenantId, userId).first<{ found: number }>();
          if (member && userId !== context.actorId) validUserIds.push(userId);
        }
        for (const teamId of [...new Set(Array.isArray(sharing.teamIds) ? sharing.teamIds.filter((value): value is string => typeof value === "string") : [])].slice(0, 30)) {
          const team = await db.prepare("SELECT 1 AS found FROM teams WHERE tenant_id = ? AND id = ? LIMIT 1").bind(context.tenantId, teamId).first<{ found: number }>();
          if (team) validTeamIds.push(teamId);
        }
        if (!validUserIds.length && !validTeamIds.length) throw new ApiError(422, "SHARE_TARGET_REQUIRED", "Choose at least one person or team.");
      }
      const statements = [
        db.prepare("DELETE FROM capture_collaborators WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId),
        db.prepare("DELETE FROM capture_teams WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId),
      ];
      for (const userId of validUserIds) statements.push(db.prepare("INSERT INTO capture_collaborators (id, tenant_id, capture_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), context.tenantId, capture.id, userId, now));
      for (const teamId of validTeamIds) statements.push(db.prepare("INSERT INTO capture_teams (id, tenant_id, capture_id, team_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), context.tenantId, capture.id, teamId, now));
      statements.push(db.prepare("UPDATE captures SET visibility = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(visibility, now, capture.id, context.tenantId));
      await db.batch(statements);
    } else if (payload.action === "collaborator") {
      if (capture.owner_id !== context.actorId && context.role !== "owner") throw new ApiError(403, "FORBIDDEN", "Only the entry owner can change collaborators.");
      const requested = payload.value ? JSON.parse(payload.value) as string[] : [];
      const uniqueIds = [...new Set(requested.filter((id) => typeof id === "string"))].slice(0, 50);
      const validIds: string[] = [];
      for (const userId of uniqueIds) {
        const member = await db.prepare("SELECT 1 AS found FROM memberships WHERE tenant_id = ? AND user_id = ? AND status = 'active' LIMIT 1").bind(context.tenantId, userId).first<{ found: number }>();
        if (member) validIds.push(userId);
      }
      const statements = [db.prepare("DELETE FROM capture_collaborators WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId)];
      for (const userId of validIds) statements.push(db.prepare("INSERT INTO capture_collaborators (id, tenant_id, capture_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), context.tenantId, capture.id, userId, now));
      statements.push(db.prepare("UPDATE captures SET visibility = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(validIds.length ? "shared" : "private", now, capture.id, context.tenantId));
      await db.batch(statements);
    } else if (payload.action === "visibility") {
      if (capture.owner_id !== context.actorId && context.role !== "owner") throw new ApiError(403, "FORBIDDEN", "Only the entry owner can change visibility.");
      const visibility = payload.value === "tenant" ? "tenant" : "private";
      const statements = [
        db.prepare("DELETE FROM capture_collaborators WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId),
        db.prepare("DELETE FROM capture_teams WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId),
        db.prepare("UPDATE captures SET visibility = ?, updated_at = ? WHERE id = ? AND tenant_id = ?").bind(visibility, now, capture.id, context.tenantId),
      ];
      await db.batch(statements);
    } else if (payload.action === "label") {
      const label = (payload.value || "").trim().replace(/^#/, "").slice(0, 40);
      if (!label) throw new ApiError(422, "VALIDATION_ERROR", "Enter a label name.");
      await db.prepare("INSERT OR IGNORE INTO capture_labels (id, tenant_id, capture_id, name, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(crypto.randomUUID(), context.tenantId, capture.id, label, now).run();
      await db.prepare("INSERT OR IGNORE INTO tenant_categories (id, tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, 'teal', ?, ?)").bind(crypto.randomUUID(), context.tenantId, label, now, now).run();
    } else if (payload.action === "categories") {
      const names = payload.value ? JSON.parse(payload.value) as string[] : [];
      const categories = [...new Set(names.map((name) => String(name).trim().replace(/^#/, "").slice(0, 40)).filter(Boolean))].slice(0, 20);
      const statements = [db.prepare("DELETE FROM capture_labels WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId)];
      for (const name of categories) {
        statements.push(db.prepare("INSERT INTO capture_labels (id, tenant_id, capture_id, name, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), context.tenantId, capture.id, name, now));
        statements.push(db.prepare("INSERT OR IGNORE INTO tenant_categories (id, tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, 'teal', ?, ?)").bind(crypto.randomUUID(), context.tenantId, name, now, now));
      }
      await db.batch(statements);
    } else if (payload.action === "flags") {
      const ids = payload.value ? JSON.parse(payload.value) as string[] : [];
      const requestedIds = [...new Set(ids.map((id) => String(id)).filter(Boolean))].slice(0, 30);
      const validIds: string[] = [];
      for (const flagId of requestedIds) {
        const flag = await db.prepare("SELECT id FROM tenant_flags WHERE id = ? AND tenant_id = ? LIMIT 1").bind(flagId, context.tenantId).first<{ id: string }>();
        if (flag) validIds.push(flag.id);
      }
      const statements = [db.prepare("DELETE FROM capture_flags WHERE capture_id = ? AND tenant_id = ?").bind(capture.id, context.tenantId)];
      for (const flagId of validIds) statements.push(db.prepare("INSERT INTO capture_flags (id, tenant_id, capture_id, flag_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), context.tenantId, capture.id, flagId, now));
      await db.batch(statements);
    } else if (payload.action === "copy") {
      const copyId = crypto.randomUUID();
      await db.prepare(`INSERT INTO captures (id, tenant_id, owner_id, capture_type, title_raw, body_raw, state, classification, visibility, version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'active', ?, 'private', 1, ?, ?)`)
        .bind(copyId, context.tenantId, context.actorId, capture.capture_type, `${capture.title_raw || "Untitled entry"} copy`.slice(0, 160), capture.body_raw, capture.classification, now, now).run();
      await writeAuditEvent({ context, action: "capture.copied", resourceType: "capture", resourceId: copyId, outcome: "success", metadata: { sourceCaptureId: capture.id } });
      return Response.json({ capture: { id: copyId, title: `${capture.title_raw || "Untitled entry"} copy`, body: capture.body_raw || "", captureType: capture.capture_type, createdAt: now } });
    } else {
      throw new ApiError(422, "VALIDATION_ERROR", "Choose a supported card action.");
    }
    await writeAuditEvent({ context, action: `capture.${payload.action}`, resourceType: "capture", resourceId: capture.id, outcome: "success", metadata: { value: payload.value ?? null } });
    return Response.json({ updated: true, at: now });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const payload = await request.json() as { tenantId?: string; captureId?: string };
    const context = await requireTenantContext(payload.tenantId);
    authorize(context, ["owner", "collaborator_editor"]);
    if (!payload.captureId) throw new ApiError(422, "VALIDATION_ERROR", "Choose an entry to delete.");
    const db = database();
    const existing = await db.prepare("SELECT id, owner_id FROM captures WHERE id = ? AND tenant_id = ? AND deleted_at IS NULL LIMIT 1")
      .bind(payload.captureId, context.tenantId).first<{ id: string; owner_id: string }>();
    if (!existing) throw new ApiError(404, "CAPTURE_NOT_FOUND", "That entry is no longer available.");
    if (context.role !== "owner" && existing.owner_id !== context.actorId) throw new ApiError(403, "FORBIDDEN", "You cannot delete this entry.");
    const now = new Date().toISOString();
    await db.prepare("UPDATE captures SET deleted_at = ?, state = 'deleted', updated_at = ? WHERE id = ? AND tenant_id = ?").bind(now, now, existing.id, context.tenantId).run();
    await writeAuditEvent({ context, action: "capture.deleted", resourceType: "capture", resourceId: existing.id, outcome: "success", metadata: { deletion: "soft" } });
    return Response.json({ deleted: true });
  } catch (error) {
    return apiFailure(error);
  }
}
