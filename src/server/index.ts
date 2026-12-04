import { authenticate, authorize, bootstrapAdmin, login, logout } from "./auth";
import { companySettingsSchema, exchangeRateSchema } from "../../shared/schemas/auth";
import { uuid7 } from "./auth";
import { createBackup, downloadLatestBackup, recordBackupAudit } from "./backup";
import { fxRoute, refreshFx } from "./fx";

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  BACKUPS: R2Bucket;
  FX_CACHE: KVNamespace;
  ASSETS: Fetcher;
  BOOTSTRAP_ADMIN_SECRET?: string;
}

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
      .bind(auditId, user.user.company_id, user.user.company_id, JSON.stringify(changes), user.user.id, meta.ip, meta.requestId),
    ...changes.map((change) => env.DB.prepare("INSERT INTO company_settings_history(id,company_id,setting_key,value_json,effective_at,changed_by) SELECT ?,?,?,?,?,? WHERE changes()>0")
      .bind(uuid7(), user.user.company_id, change.field, JSON.stringify(change.to), new Date().toISOString(), user.user.id)),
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
        .bind(id, user.user.company_id, parsed.data.currency, parsed.data.rate_date, parsed.data.rate_to_inr, parsed.data.rate_type, parsed.data.source ?? null, user.user.id, now),
      env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) VALUES(?,?,?,?,?,?,?,?,?,?)")
        .bind(uuid7(), user.user.company_id, "exchange_rate", id, "created", JSON.stringify(Object.entries(parsed.data).map(([field, to]) => ({ field, from: null, to }))), user.user.id, meta.ip, meta.requestId, "api"),
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save exchange rate";
    return json({ error: message.includes("UNIQUE") ? "A rate already exists for that currency, date, and type" : "Unable to save exchange rate" }, message.includes("UNIQUE") ? 409 : 422);
  }
  return json({ id, ...parsed.data }, 201);
}

async function backupRoute(request: Request, env: Env, user: NonNullable<Awaited<ReturnType<typeof authenticate>>>): Promise<Response> {
  const action = request.method === "GET" ? "read" : "update";
  if (!(await authorize(env, user.user, "settings", action))) return json({ error: "Forbidden" }, 403);
  if (request.method === "GET") {
    const response = await downloadLatestBackup(env);
    const key = response.headers.get("x-backup-key");
    if (response.ok && key) await recordBackupAudit(env, key, user.user.id, "downloaded");
    return response;
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const key = await createBackup(env, "manual");
  await recordBackupAudit(env, key, user.user.id);
  return json({ key, created_at: new Date().toISOString() }, 201);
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

async function route(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/v1/auth/bootstrap-admin" && request.method === "POST") return bootstrapAdmin(request, env);
    if (url.pathname === "/api/v1/auth/login" && request.method === "POST") return login(request, env);
    const auth = await authenticate(request, env);
    const publicFxRead = ["/api/v1/fx/latest", "/api/v1/fx/status", "/api/v1/fx/history", "/api/v1/convert"].includes(url.pathname) && request.method === "GET";
    if (url.pathname.startsWith("/api/v1/") && !auth && !["/api/v1/currencies"].includes(url.pathname) && !publicFxRead) return json({ error: "Authentication required" }, 401);
    if (url.pathname === "/api/v1/auth/me" && request.method === "GET" && auth) return json({ user: auth.user });
    if (url.pathname === "/api/v1/auth/logout" && request.method === "POST" && auth) return logout(request, env, auth);
    if (url.pathname === "/api/v1/settings/company" && auth && ["GET", "PATCH"].includes(request.method)) {
      return settingsRoute(request, env, auth, request.method as "GET" | "PATCH");
    }
    if (url.pathname === "/api/v1/exchange-rates" && auth) return exchangeRateRoute(request, env, auth);
    if (url.pathname.startsWith("/api/v1/fx/") && (auth || publicFxRead)) return fxRoute(request, env, auth?.user.company_id ?? "nexus-engitech", auth?.user.role ?? "viewer");
    if (url.pathname === "/api/v1/convert" && publicFxRead) return fxRoute(request, env, "nexus-engitech", "viewer");
    if (url.pathname === "/api/v1/settings/backups" && auth) return backupRoute(request, env, auth);
    if (url.pathname === "/api/v1/audit-log" && auth) return auditLogRoute(request, env, auth);
    if (url.pathname === "/api/health") {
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

function secure(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("content-security-policy", "default-src 'self'; img-src 'self' data: blob:; font-src 'self' https://fonts.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (new URL(request.url).protocol === "https:") headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try { return secure(await route(request, env), request); }
    catch (error) {
      console.error(JSON.stringify({ event: "request_failed", request_id: request.headers.get("cf-ray") ?? "local", error: error instanceof Error ? error.name : "UnknownError" }));
      return secure(json({ error: "Internal server error" }, 500), request);
    }
  },
  async scheduled(controller: ScheduledController, env: Env, context: ExecutionContext): Promise<void> {
    context.waitUntil((async () => {
      if (controller.cron === "0 * * * *") { await refreshFx(env); return; }
      await env.DB.prepare("DELETE FROM auth_rate_limits WHERE window_started_at < ?").bind(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).run();
      const key = await createBackup(env, "daily");
      await recordBackupAudit(env, key);
    })());
  },
};
