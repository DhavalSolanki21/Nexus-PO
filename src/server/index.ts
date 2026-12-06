import { authenticate, authorize, bootstrapAdmin, login, logout } from "./auth";
import { companySettingsSchema, exchangeRateSchema } from "../../shared/schemas/auth";
import { uuid7 } from "./auth";
import { apiErrorPayload } from "../../shared/api/errors";
import { fxRoute, refreshFx } from "./fx";
import type { AuthContext } from "./auth";

export interface Env {
  DB: D1Database;
  FX_CACHE: KVNamespace;
  ASSETS: Fetcher;
  BOOTSTRAP_ADMIN_SECRET?: string;
  DEMO_MODE?: string;
}

const demoAuth: AuthContext = {
  user: { id: "demo-visitor", company_id: "nexus-engitech", name: "Demo Visitor", email: "demo@atlas.local", role: "admin" },
  sessionId: "demo-session",
};
const actorId = (env: Env, userId: string): string | null => env.DEMO_MODE === "true" ? null : userId;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function settingsRoute(request: Request, env: Env, user: NonNullable<Awaited<ReturnType<typeof authenticate>>>, method: "GET" | "PATCH"): Promise<Response> {
  const action = method === "GET" ? "read" : "update";
  if (!(await authorize(env, user.user, "settings", action))) return json({ error: "Forbidden" }, 403);
  if (method === "GET") {
    const company = await env.DB.prepare(
      "SELECT id, legal_name, trade_name, base_currency, timezone, fy_start_month, inventory_mode, allow_negative_stock, so_approval_threshold_minor, po_approval_threshold_minor, po_admin_threshold_minor, default_signatory_name, default_signatory_designation, gstin, iec, lut_arn, lut_valid_from, lut_valid_to, address_json, settings_json, version FROM companies WHERE id=? LIMIT 1",
    ).bind(user.user.company_id).first<Record<string, unknown> & { settings_json: string }>();
    if (!company) return json({ error: "Company not found" }, 404);
    let settings: unknown = {};
    try { settings = JSON.parse(company.settings_json); } catch { settings = {}; }
    const { settings_json: _settingsJson, ...fields } = company;
    return json({ company: { ...fields, settings } });
  }

  let body: unknown;
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 10_000) return json({ error: "Request body is too large" }, 413);
    body = await request.json();
  } catch { return json({ error: "Invalid JSON body" }, 400); }
  const parsed = companySettingsSchema.safeParse(body);
  if (!parsed.success) return json({ error: "Invalid company settings", details: parsed.error.flatten() }, 400);
  const { version, settings: settingsPatch, ...parsedPatch } = parsed.data;
  const patch: Record<string, unknown> = { ...parsedPatch };
  if (typeof patch.allow_negative_stock === "boolean") patch.allow_negative_stock = patch.allow_negative_stock ? 1 : 0;
  const before = await env.DB.prepare("SELECT * FROM companies WHERE id=? LIMIT 1").bind(user.user.company_id).first<Record<string, unknown>>();
  if (!before) return json({ error: "Company not found" }, 404);
  if (before.version !== version) return json({ error: "Settings changed. Reload and try again.", currentVersion: before.version }, 409);
  const nextSettings = settingsPatch ? { ...JSON.parse(String(before.settings_json ?? "{}")), ...settingsPatch } : undefined;
  const values: Record<string, unknown> = { ...patch };
  if (nextSettings) values.settings_json = JSON.stringify(nextSettings);
  const changes = Object.entries(values)
    .filter(([key, value]) => JSON.stringify(before[key]) !== JSON.stringify(value))
    .map(([field, to]) => ({ field, from: before[field] ?? null, to }));
  const columns = Object.keys(values).filter((key) => values[key] !== undefined);
  if (!columns.length) return json({ company: before, unchanged: true });
  const updateSql = `UPDATE companies SET ${columns.map((column) => `${column}=?`).join(",")}, updated_at=?, version=version+1 WHERE id=? AND version=?`;
  const valuesForUpdate = columns.map((column) => values[column]);
  const meta = { ip: request.headers.get("cf-connecting-ip"), requestId: request.headers.get("cf-ray") ?? uuid7() };
  const auditId = uuid7();
  const batch = [
    env.DB.prepare(updateSql).bind(...valuesForUpdate, new Date().toISOString(), user.user.company_id, version),
    env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) SELECT ?,?,'company',?,'settings_updated',?,?,?,?,'settings' WHERE changes()>0")
      .bind(auditId, user.user.company_id, user.user.company_id, JSON.stringify(changes), actorId(env, user.user.id), meta.ip, meta.requestId),
    ...changes.map((change) => env.DB.prepare("INSERT INTO company_settings_history(id,company_id,setting_key,value_json,effective_at,changed_by) SELECT ?,?,?,?,?,? WHERE changes()>0")
      .bind(uuid7(), user.user.company_id, change.field, JSON.stringify(change.to), new Date().toISOString(), actorId(env, user.user.id))),
  ];
  const results = await env.DB.batch(batch);
  if (!results[0]?.meta.changes) return json({ error: "Settings changed. Reload and try again." }, 409);
  const company = await env.DB.prepare(
    "SELECT id, legal_name, trade_name, base_currency, timezone, fy_start_month, inventory_mode, allow_negative_stock, so_approval_threshold_minor, po_approval_threshold_minor, po_admin_threshold_minor, default_signatory_name, default_signatory_designation, gstin, iec, lut_arn, lut_valid_from, lut_valid_to, address_json, settings_json, version FROM companies WHERE id=? LIMIT 1",
  ).bind(user.user.company_id).first<Record<string, unknown> & { settings_json: string }>();
  if (!company) return json({ error: "Company not found" }, 404);
  let settings: unknown = {};
  try { settings = JSON.parse(company.settings_json); } catch { settings = {}; }
  const { settings_json: _settingsJson, ...fields } = company;
  return json({ company: { ...fields, settings } });
}

async function exchangeRateRoute(request: Request, env: Env, user: NonNullable<Awaited<ReturnType<typeof authenticate>>>): Promise<Response> {
  if (request.method === "GET") {
    if (!(await authorize(env, user.user, "exchange_rates", "read"))) return json({ error: "Forbidden" }, 403);
    const currency = (new URL(request.url).searchParams.get("currency") ?? "").toUpperCase();
    const rateType = new URL(request.url).searchParams.get("type") ?? "customs_export";
    const onDate = new URL(request.url).searchParams.get("on") ?? new Date().toISOString().slice(0, 10);
    if (!/^[A-Z]{3}$/.test(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(onDate) || !["customs_export", "customs_import", "rbi_reference", "bank", "manual"].includes(rateType)) {
      return json({ error: "Provide a valid currency, type, and date" }, 400);
    }
    const rate = await env.DB.prepare(
      "SELECT currency, rate_date, rate_to_inr, rate_type, source FROM exchange_rates WHERE company_id=? AND currency=? AND rate_type=? AND rate_date<=? ORDER BY rate_date DESC LIMIT 1",
    ).bind(user.user.company_id, currency, rateType, onDate).first();
    return json({ rate: rate ?? null });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!(await authorize(env, user.user, "exchange_rates", "create"))) return json({ error: "Forbidden" }, 403);
  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
  const parsed = exchangeRateSchema.safeParse(body);
  if (!parsed.success) return json({ error: "Invalid exchange rate", details: parsed.error.flatten() }, 400);
  const exists = await env.DB.prepare("SELECT code FROM currencies WHERE code=? AND is_active=1 LIMIT 1").bind(parsed.data.currency).first();
  if (!exists) return json({ error: "Currency is inactive or unknown" }, 422);
  const id = uuid7();
  const now = new Date().toISOString();
  const meta = { ip: request.headers.get("cf-connecting-ip"), requestId: request.headers.get("cf-ray") ?? uuid7() };
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO exchange_rates(id,company_id,currency,rate_date,rate_to_inr,rate_type,source,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(id, user.user.company_id, parsed.data.currency, parsed.data.rate_date, parsed.data.rate_to_inr, parsed.data.rate_type, parsed.data.source ?? null, actorId(env, user.user.id), now),
      env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .bind(uuid7(), user.user.company_id, "exchange_rate", id, "created", JSON.stringify(Object.entries(parsed.data).map(([field, to]) => ({ field, from: null, to }))), actorId(env, user.user.id), meta.ip, meta.requestId, "api"),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save exchange rate";
    return json({ error: message.includes("UNIQUE") ? "A rate already exists for that currency, date, and type" : "Unable to save exchange rate" }, message.includes("UNIQUE") ? 409 : 422);
  }
  return json({ id, ...parsed.data }, 201);
}

async function auditLogRoute(request: Request, env: Env, user: NonNullable<Awaited<ReturnType<typeof authenticate>>>): Promise<Response> {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  if (!(await authorize(env, user.user, "audit_log", "read"))) return json({ error: "Forbidden" }, 403);
  const params = new URL(request.url).searchParams;
  const limit = Math.max(1, Math.min(100, Number(params.get("limit") ?? 50) || 50));
  const entityType = params.get("entity_type");
  const before = params.get("before");
  const conditions = ["company_id=?"];
  const values: (string | number)[] = [user.user.company_id];
  if (entityType && /^[a-z_]{1,50}$/.test(entityType)) { conditions.push("entity_type=?"); values.push(entityType); }
  if (before) {
    const [beforeAt, beforeId, extra] = before.split("~");
    if (extra !== undefined || !/^\d{4}-\d{2}-\d{2}T/.test(beforeAt) || !/^[\da-f-]{36}$/i.test(beforeId ?? "")) {
      return json({ error: "Invalid audit cursor" }, 400);
    }
    conditions.push("(at,id) < (?,?)"); values.push(beforeAt, beforeId);
  }
  values.push(limit + 1);
  const result = await env.DB.prepare(
    `SELECT id,entity_type,entity_id,action,changes_json,user_id,at,request_id,source FROM audit_log WHERE ${conditions.join(" AND ")} ORDER BY at DESC,id DESC LIMIT ?`,
  ).bind(...values).all<Record<string, unknown> & { changes_json: string }>();
  const hasMore = result.results.length > limit;
  const rows: Record<string, unknown>[] = result.results.slice(0, limit).map(({ changes_json, ...row }) => {
    let changes: unknown = [];
    try { changes = JSON.parse(changes_json); } catch { changes = []; }
    return { ...row, changes };
  });
  const last = rows.at(-1);
  return json({ rows, next_before: hasMore && last ? `${last.at}~${last.id}` : null });
}

async function workspaceRoute(request: Request, env: Env, auth: NonNullable<Awaited<ReturnType<typeof authenticate>>>): Promise<Response> {
  const { user } = auth;
  if (request.method === "GET") {
    if (!(await authorize(env, user, "workspace", "read"))) return json({ error: "Forbidden" }, 403);
    const result = await env.DB.prepare(
      "SELECT id,record_type,parent_id,payload_json,created_at FROM workspace_records WHERE company_id=? ORDER BY created_at DESC LIMIT 20000",
    ).bind(user.company_id).all<{ id: string; record_type: string; parent_id: string | null; payload_json: string; created_at: string }>();
    const workspace = { orders: [] as unknown[], releases: [] as unknown[], documents: [] as unknown[], activity: [] as unknown[] };
    for (const row of result.results) {
      let payload: unknown;
      try { payload = JSON.parse(row.payload_json); } catch { continue; }
      if (row.record_type === "order") workspace.orders.push(payload);
      else if (row.record_type === "release") workspace.releases.push(payload);
      else if (row.record_type === "document") workspace.documents.push(payload);
      else if (row.record_type === "activity") workspace.activity.push(payload);
    }
    return json({ workspace, count: result.results.length });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!(await authorize(env, user, "workspace", "create"))) return json({ error: "Forbidden" }, 403);
  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > 2_000_000) return json({ error: "Request body is too large" }, 413);
    body = JSON.parse(raw);
  } catch { return json({ error: "Invalid JSON body" }, 400); }
  if (!body || typeof body !== "object" || !Array.isArray((body as { records?: unknown }).records)) return json({ error: "Provide records" }, 400);
  const records = (body as { records: unknown[] }).records;
  if (!records.length || records.length > 50) return json({ error: "Save 1 to 50 records per request" }, 400);
  const now = new Date().toISOString();
  const statements: D1PreparedStatement[] = [];
  for (const value of records) {
    if (!value || typeof value !== "object") return json({ error: "Invalid record" }, 400);
    const item = value as { id?: unknown; type?: unknown; payload?: unknown };
    if (typeof item.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(item.id) || !["order", "release", "document", "activity"].includes(String(item.type)) || !item.payload || typeof item.payload !== "object" || Array.isArray(item.payload)) return json({ error: "Invalid record shape" }, 400);
    const type = item.type as "order" | "release" | "document" | "activity";
    const payload = item.payload as Record<string, unknown>;
    const canWriteType = user.role === "admin" || user.role === "manager" || type === "activity" ||
      (user.role === "sales" && (type === "order" || type === "document")) ||
      (user.role === "dispatch" && (type === "release" || type === "document")) ||
      (user.role === "accounts" && type === "document");
    if (!canWriteType) return json({ error: "Your role cannot create this record type" }, 403);
    if (type === "document" && ((user.role === "dispatch" && payload.type !== "Packing list") || (user.role === "accounts" && payload.type !== "Invoice"))) return json({ error: "Your role cannot create this document type" }, 403);
    if (payload.id !== item.id) return json({ error: "Record ID mismatch" }, 400);
    if (type === "order" && (typeof payload.po !== "string" || !payload.po.trim() || typeof payload.customer !== "string" || !payload.customer.trim() || typeof payload.item !== "string" || !payload.item.trim() || typeof payload.quantity !== "number" || !Number.isSafeInteger(payload.quantity) || payload.quantity <= 0 || typeof payload.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date))) return json({ error: "Purchase order is incomplete or invalid" }, 422);
    if (type === "release" && (typeof payload.orderId !== "string" || typeof payload.quantity !== "number" || !Number.isSafeInteger(payload.quantity) || payload.quantity <= 0 || typeof payload.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date))) return json({ error: "Release is incomplete or invalid" }, 422);
    if (type === "document" && (typeof payload.orderId !== "string" || typeof payload.number !== "string" || !payload.number.trim() || !["Invoice", "Packing list"].includes(String(payload.type)))) return json({ error: "Document is incomplete or invalid" }, 422);
    if (type === "activity" && (typeof payload.text !== "string" || payload.text.length > 500)) return json({ error: "Activity entry is invalid" }, 422);
    const payloadJson = JSON.stringify(payload);
    if (payloadJson.length > 100_000) return json({ error: "Record is too large" }, 413);
    const parentId = type === "release" || type === "document" ? String(payload.orderId) : null;
    const quantity = type === "order" || type === "release" ? Number(payload.quantity) : null;
    const recordKey = type === "order" ? String(payload.po).trim().toLocaleUpperCase("en-US") : type === "document" ? `${String(payload.type)}:${String(payload.number).trim().toLocaleUpperCase("en-US")}` : null;
    statements.push(env.DB.prepare("INSERT INTO workspace_records(id,company_id,record_type,parent_id,record_key,quantity,payload_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
      .bind(item.id, user.company_id, type, parentId, recordKey, quantity, payloadJson, now, now));
    if (type !== "activity") statements.push(env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()>0")
      .bind(uuid7(), user.company_id, type, item.id, "created", "[]", actorId(env, user.id), request.headers.get("cf-connecting-ip"), request.headers.get("cf-ray") ?? uuid7(), "workspace"));
  }
  try {
    await env.DB.batch(statements);
    const savedRows = await env.DB.prepare(`SELECT id,payload_json FROM workspace_records WHERE company_id=? AND id IN (${records.map(() => "?").join(",")})`)
      .bind(user.company_id, ...records.map((row) => (row as { id: string }).id)).all<{ id: string; payload_json: string }>();
    const byId = new Map(savedRows.results.map((row) => [row.id, row.payload_json]));
    if (records.some((row) => byId.get((row as { id: string }).id) !== JSON.stringify((row as { payload: unknown }).payload))) return json({ error: "A record ID already exists with different data" }, 409);
  }
  catch (error) {
    const message = error instanceof Error ? error.message : "Workspace save failed";
    const status = message.includes("UNIQUE") || message.includes("workspace_release_exceeds_order") ? 409 : 422;
    const detail = message.includes("workspace_release_exceeds_order") ? "Release quantity exceeds the remaining order quantity" : message.includes("workspace_parent_order_required") ? "The linked order was not found in this company" : message.includes("UNIQUE") ? "The record ID or document/order number already exists" : "Record could not be saved";
    return json({ error: detail }, status);
  }
  return json({ saved: records.length }, 201);
}

async function route(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (env.DEMO_MODE === "true" && ["/api/v1/auth/bootstrap-admin", "/api/v1/auth/login", "/api/v1/auth/logout"].includes(url.pathname)) {
      return json({ error: "Authentication is disabled in demo mode" }, 404);
    }
    if (url.pathname === "/api/v1/auth/bootstrap-admin" && request.method === "POST") return bootstrapAdmin(request, env);
    if (url.pathname === "/api/v1/auth/login" && request.method === "POST") return login(request, env);
    const auth = env.DEMO_MODE === "true" ? demoAuth : await authenticate(request, env);
    const publicFxRead = ["/api/v1/fx/latest", "/api/v1/fx/status", "/api/v1/fx/history", "/api/v1/convert", "/api/fx"].includes(url.pathname) && request.method === "GET";
    if (url.pathname.startsWith("/api/v1/") && !auth && !["/api/v1/currencies"].includes(url.pathname) && !publicFxRead) return json({ error: "Authentication required" }, 401);
    if (url.pathname === "/api/v1/auth/me" && request.method === "GET" && auth) return json({ user: auth.user, demo_mode: env.DEMO_MODE === "true" });
    if (url.pathname === "/api/v1/auth/logout" && request.method === "POST" && auth) return logout(request, env, auth);
    if (url.pathname === "/api/v1/settings/company" && auth && ["GET", "PATCH"].includes(request.method)) {
      return settingsRoute(request, env, auth, request.method as "GET" | "PATCH");
    }
    if (url.pathname === "/api/v1/exchange-rates" && auth) return exchangeRateRoute(request, env, auth);
    if ((url.pathname.startsWith("/api/v1/fx/") || url.pathname === "/api/fx") && (auth || publicFxRead)) return fxRoute(request, env, auth?.user.company_id ?? "nexus-engitech", auth?.user.role ?? "viewer");
    if (url.pathname === "/api/v1/convert" && publicFxRead) return fxRoute(request, env, "nexus-engitech", "viewer");
    if (url.pathname === "/api/v1/settings/backups" && auth) return json({ error: "Backups are temporarily unavailable for this demo because R2 storage is not configured." }, 503);
    if (url.pathname === "/api/v1/audit-log" && auth) return auditLogRoute(request, env, auth);
    if (url.pathname === "/api/v1/workspace" && auth) return workspaceRoute(request, env, auth);
    if (url.pathname === "/health" || url.pathname === "/api/health") {
      try {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ status: "ok", database: "ok", timestamp: new Date().toISOString() });
      } catch {
        return json({ status: "degraded", database: "unavailable" }, 503);
      }
    }
    if (url.pathname === "/api/v1/currencies" && request.method === "GET") {
      try {
        const { results } = await env.DB.prepare(
          "SELECT code, name, symbol, decimals, is_top, top_rank FROM currencies WHERE is_active = 1 ORDER BY CASE WHEN top_rank IS NULL THEN 1 ELSE 0 END, top_rank, name LIMIT 200",
        ).all();
        return json({ currencies: results });
      } catch {
        return json({ error: "Currency reference data is unavailable" }, 503);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
    return env.ASSETS.fetch(request);
}

async function secure(response: Response, request: Request): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-robots-tag", "noindex, nofollow, noarchive");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("content-security-policy", "default-src 'self'; img-src 'self' data: blob:; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (new URL(request.url).protocol === "https:") headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  if (new URL(request.url).pathname.startsWith("/api/") && response.status >= 400) {
    let body: Record<string, unknown> = {};
    try { const parsed: unknown = await response.clone().json(); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>; } catch { body = {}; }
    const requestId = request.headers.get("cf-ray") ?? uuid7();
    headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify(apiErrorPayload(response.status, body, requestId)), { status: response.status, statusText: response.statusText, headers });
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try { return secure(await route(request, env), request); }
    catch (error) {
      const requestId = request.headers.get("cf-ray") ?? uuid7();
      console.error(JSON.stringify({ event: "request_failed", request_id: requestId, error: error instanceof Error ? error.name : "UnknownError" }));
      return secure(json({ code: "INTERNAL_ERROR", message: "Internal server error", request_id: requestId }, 500), request);
    }
  },
  async scheduled(controller: ScheduledController, env: Env, context: ExecutionContext): Promise<void> {
    context.waitUntil((async () => {
      if (controller.cron === "0 * * * *") { await refreshFx(env); return; }
      if (controller.cron !== "30 20 * * *") return;
      await env.DB.prepare("DELETE FROM auth_rate_limits WHERE window_started_at < ?").bind(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).run();
    })());
  },
};
