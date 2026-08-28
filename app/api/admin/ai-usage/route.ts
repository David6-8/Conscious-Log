import { ApiError, apiFailure, authorize, database, requireTenantContext } from "../../../../lib/security";
import { OPENAI_PRICING_DATE, OPENAI_PRICING_SOURCE, OPENAI_STANDARD_TOKEN_RATES, estimatedOpenAICost } from "../../../../lib/ai-pricing";

type UsageRow = {
  actor_id: string; display_name: string; email: string; provider: string; model: string;
  status: string; input_tokens: number | null; output_tokens: number | null; created_at: string;
};

function validDate(value: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function utcBoundary(date: string, timezoneOffset: number, endOfDay = false) {
  const [year, month, day] = date.split("-").map(Number);
  const start = Date.UTC(year, month - 1, day) + timezoneOffset * 60_000;
  return new Date(start + (endOfDay ? 24 * 60 * 60 * 1000 - 1 : 0)).toISOString();
}

function summarize(rows: UsageRow[]) {
  let cost = 0; let inputTokens = 0; let outputTokens = 0; let pricedCalls = 0; let unpricedCalls = 0;
  for (const row of rows) {
    inputTokens += Number(row.input_tokens ?? 0);
    outputTokens += Number(row.output_tokens ?? 0);
    if (row.provider !== "openai") continue;
    const rowCost = estimatedOpenAICost(row.model, row.input_tokens, row.output_tokens);
    if (rowCost === null) unpricedCalls += 1;
    else { cost += rowCost; pricedCalls += 1; }
  }
  return { cost, calls: rows.length, openAICalls: rows.filter((row) => row.provider === "openai").length, inputTokens, outputTokens, pricedCalls, unpricedCalls };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const context = await requireTenantContext(url.searchParams.get("tenantId"));
    authorize(context, ["owner", "workspace_admin", "privacy_admin", "security_auditor"]);
    const suppliedOffset = Number(url.searchParams.get("timezoneOffset") ?? 0);
    const timezoneOffset = Number.isFinite(suppliedOffset) && suppliedOffset >= -840 && suppliedOffset <= 840 ? suppliedOffset : 0;
    const localNow = new Date(Date.now() - timezoneOffset * 60_000);
    const today = localNow.toISOString().slice(0, 10);
    const from = validDate(url.searchParams.get("from")) ?? today;
    const to = validDate(url.searchParams.get("to")) ?? today;
    if (from > to) throw new ApiError(422, "DATE_RANGE_INVALID", "The start date must be on or before the end date.");
    const actorId = url.searchParams.get("actorId")?.trim() || "";
    const fromTime = utcBoundary(from, timezoneOffset);
    const toTime = utcBoundary(to, timezoneOffset, true);
    const db = database();
    const selected = await db.prepare(
      `SELECT l.actor_id, u.display_name, u.email, l.provider, l.model, l.status, l.input_tokens, l.output_tokens, l.created_at
       FROM ai_call_logs l JOIN users u ON u.id = l.actor_id
       WHERE l.tenant_id = ? AND l.created_at >= ? AND l.created_at <= ?
         AND (? = '' OR l.actor_id = ?)
       ORDER BY l.created_at DESC`,
    ).bind(context.tenantId, fromTime, toTime, actorId, actorId).all<UsageRow>();
    const todayRows = await db.prepare(
      `SELECT l.actor_id, u.display_name, u.email, l.provider, l.model, l.status, l.input_tokens, l.output_tokens, l.created_at
       FROM ai_call_logs l JOIN users u ON u.id = l.actor_id
       WHERE l.tenant_id = ? AND l.created_at >= ? AND l.created_at <= ?
         AND (? = '' OR l.actor_id = ?)`,
    ).bind(context.tenantId, utcBoundary(today, timezoneOffset), utcBoundary(today, timezoneOffset, true), actorId, actorId).all<UsageRow>();
    const users = new Map<string, UsageRow[]>();
    for (const row of selected.results) users.set(row.actor_id, [...(users.get(row.actor_id) ?? []), row]);
    return Response.json({
      range: { from, to, actorId: actorId || null, timezoneOffset }, today: summarize(todayRows.results), selected: summarize(selected.results),
      byUser: [...users.entries()].map(([userId, rows]) => ({ userId, displayName: rows[0].display_name, email: rows[0].email, ...summarize(rows) })).sort((a, b) => b.cost - a.cost),
      pricing: { effectiveDate: OPENAI_PRICING_DATE, source: OPENAI_PRICING_SOURCE, basis: "standard_short_context", ratesPerMillionTokens: OPENAI_STANDARD_TOKEN_RATES },
    });
  } catch (error) {
    return apiFailure(error);
  }
}
