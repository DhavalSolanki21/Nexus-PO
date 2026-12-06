import { crossRate, conversionResult, rateFreshness } from "../../shared/fx/calculator";
import { uuid7 } from "./auth";
import { fetchWithFallback, parseEcbRates } from "../../shared/fx/providers";
import type { Env } from "./index";

type FxSettings = { refresh_minutes: number; default_spread_percent: string; stale_after_hours: number; show_on_dashboard: number };
type RateRow = { quote_currency: string; rate_vs_usd: string; provider: string; provider_rate_date: string; fetched_at: string };
const DEFAULT_SETTINGS: FxSettings = { refresh_minutes: 60, default_spread_percent: "0", stale_after_hours: 24, show_on_dashboard: 1 };

async function settings(env: Env, companyId: string): Promise<FxSettings> {
  const row = await env.DB.prepare("SELECT refresh_minutes,default_spread_percent,stale_after_hours,show_on_dashboard FROM fx_settings WHERE company_id=?").bind(companyId).first<FxSettings>();
  return row ?? DEFAULT_SETTINGS;
}

async function latestRows(env: Env): Promise<RateRow[]> {
  const result = await env.DB.prepare("SELECT quote_currency,rate_vs_usd,provider,provider_rate_date,fetched_at FROM fx_latest ORDER BY quote_currency").all<RateRow>();
  return result.results;
}

async function fetchProvider(provider: "frankfurter" | "ecb"): Promise<{ date: string; rates: Record<string, string> }> {
  const url = provider === "frankfurter" ? "https://api.frankfurter.dev/v2/rates?base=USD" : "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
  const response = await fetch(url, { headers: { accept: provider === "ecb" ? "application/xml,text/xml" : "application/json" }, signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error("provider_unavailable");
  const rates: Record<string, string> = {};
  let date = new Date().toISOString().slice(0, 10);
  if (provider === "frankfurter") {
    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error("provider_invalid_response");
    for (const item of data as Array<{ quote?: string; rate?: number | string; date?: string }>) {
      if (item.quote && item.rate != null && Number.isFinite(Number(item.rate)) && Number(item.rate) > 0) rates[item.quote.toUpperCase()] = String(item.rate);
      if (item.date) date = item.date;
    }
  } else {
    const xml = await response.text();
    const ecb = parseEcbRates(xml); date = ecb.date; Object.assign(rates, ecb.rates);
  }
  rates.USD = "1";
  if (!Object.keys(rates).length) throw new Error("provider_invalid_response");
  return { date, rates };
}

export async function refreshFx(env: Env): Promise<{ ok: boolean; provider?: string }> {
  const fetchedAt = new Date().toISOString();
  let errorCode = "provider_unavailable";
  let usedProvider: "frankfurter" | "ecb" = "frankfurter";
  let data: { date: string; rates: Record<string, string> } | undefined;
  try { const selected = await fetchWithFallback(["frankfurter", "ecb"] as const, fetchProvider); usedProvider = selected.provider; data = selected.data; }
  catch (error) { errorCode = error instanceof Error && error.message === "provider_invalid_response" ? error.message : "provider_unavailable"; }
  const snapshotId = uuid7();
  if (!data) {
    await env.DB.prepare("INSERT INTO fx_snapshots(id,provider,base_currency,provider_rate_date,fetched_at,status,error_code) VALUES(?,?,?,?,?,'error',?)")
      .bind(snapshotId, "none", "USD", fetchedAt.slice(0, 10), fetchedAt, errorCode).run();
    await env.FX_CACHE.put("fx:last-refresh", JSON.stringify({ status: "error", fetched_at: fetchedAt, error: errorCode }), { expirationTtl: 86_400 });
    return { ok: false };
  }
  const insertSnapshot = env.DB.prepare("INSERT INTO fx_snapshots(id,provider,base_currency,provider_rate_date,fetched_at,status) VALUES(?,?, 'USD', ?,?,'ok')").bind(snapshotId, usedProvider, data.date, fetchedAt);
  const rows = Object.entries(data.rates).map(([quote, rate]) => env.DB.prepare("INSERT INTO fx_snapshot_rates(snapshot_id,quote_currency,rate) VALUES(?,?,?)").bind(snapshotId, quote, rate));
  const latest = Object.entries(data.rates).map(([quote, rate]) => env.DB.prepare("INSERT INTO fx_latest(quote_currency,rate_vs_usd,provider,provider_rate_date,fetched_at) VALUES(?,?,?,?,?) ON CONFLICT(quote_currency) DO UPDATE SET rate_vs_usd=excluded.rate_vs_usd,provider=excluded.provider,provider_rate_date=excluded.provider_rate_date,fetched_at=excluded.fetched_at").bind(quote, rate, usedProvider, data!.date, fetchedAt));
  await env.DB.batch([insertSnapshot, ...rows, ...latest]);
  await env.FX_CACHE.put("fx:last-refresh", JSON.stringify({ status: "ok", provider: usedProvider, fetched_at: fetchedAt, rate_date: data.date }), { expirationTtl: 86_400 });
  return { ok: true, provider: usedProvider };
}

export async function fxRoute(request: Request, env: Env, companyId: string, role: string): Promise<Response> {
  try {
  const url = new URL(request.url), path = url.pathname, method = request.method;
  const cfg = await settings(env, companyId);
  if (path === "/api/v1/fx/refresh") {
    if (method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
    if (!(["admin", "manager", "accounts"].includes(role))) return Response.json({ error: "Forbidden" }, { status: 403 });
    const key = `fx:refresh:${companyId}`;
    if (await env.FX_CACHE.get(key)) return Response.json({ error: "Refresh is rate limited; try again later" }, { status: 429 });
    await env.FX_CACHE.put(key, "1", { expirationTtl: cfg.refresh_minutes * 60 });
    const result = await refreshFx(env);
    return Response.json(result, { status: result.ok ? 200 : 503 });
  }
  if (path === "/api/v1/fx/settings") {
    if (method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405 });
    return Response.json({ settings: cfg });
  }
  if (path === "/api/v1/fx/status") {
    const rows = await latestRows(env); const newest = rows[0];
    const refreshState = await env.FX_CACHE.get("fx:last-refresh", "json") as Record<string, unknown> | null;
    const freshness = newest ? rateFreshness(newest.fetched_at, Date.now(), cfg.refresh_minutes, cfg.stale_after_hours) : null;
    return Response.json({ available: rows.length > 0, provider: newest?.provider ?? null, rate_date: newest?.provider_rate_date ?? null, fetched_at: newest?.fetched_at ?? null, freshness, last_refresh: refreshState });
  }
  if (path === "/api/v1/fx/history") {
    const currency = (url.searchParams.get("currency") ?? "INR").toUpperCase();
    const days = Math.max(1, Math.min(90, Number(url.searchParams.get("days") ?? 30)));
    if (!/^[A-Z]{3}$/.test(currency)) return Response.json({ error: "Invalid currency" }, { status: 400 });
    const from = new Date(Date.now() - days * 86_400_000).toISOString();
    const result = await env.DB.prepare("SELECT s.id,s.provider,s.provider_rate_date,s.fetched_at,r.rate FROM fx_snapshots s JOIN fx_snapshot_rates r ON r.snapshot_id=s.id WHERE s.status='ok' AND r.quote_currency=? AND s.fetched_at>=? ORDER BY s.fetched_at").bind(currency, from).all<Record<string, unknown>>();
    return Response.json({ base: "USD", quote: currency, history: result.results });
  }
  if (path === "/api/v1/fx/latest" || path === "/api/fx" || path === "/api/v1/convert") {
    const rows = await latestRows(env); if (!rows.length) return Response.json({ error: "No indicative rates available", indicative: true }, { status: 503 });
    const base = (url.searchParams.get("base") ?? "USD").toUpperCase();
    if (!/^[A-Z]{3}$/.test(base)) return Response.json({ error: "Invalid base currency" }, { status: 400 });
    const rates = Object.fromEntries(rows.map(r => [r.quote_currency, r.rate_vs_usd]));
    const first = rows[0];
    const refreshState = await env.FX_CACHE.get("fx:last-refresh", "json") as Record<string, unknown> | null;
    const common = { provider: first.provider, rate_date: first.provider_rate_date, fetched_at: first.fetched_at, indicative: true, freshness: rateFreshness(first.fetched_at, Date.now(), cfg.refresh_minutes, cfg.stale_after_hours), refresh_warning: refreshState?.status === "error" };
    if (path.endsWith("/convert")) {
      const amount = url.searchParams.get("amount") ?? "", from = (url.searchParams.get("from") ?? "").toUpperCase(), to = (url.searchParams.get("to") ?? "").toUpperCase();
      const spread = url.searchParams.get("spread") ?? cfg.default_spread_percent;
      if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !/^\d{1,15}(?:\.\d{1,8})?$/.test(amount)) return Response.json({ error: "Invalid amount or currencies" }, { status: 400 });
      const rate = crossRate("USD", from, to, rates); const result = rate && conversionResult(amount, rate, to, spread);
      if (!result) return Response.json({ error: "Currency rate unavailable or spread invalid" }, { status: 422 });
      return Response.json({ ...common, amount, from, to, rate, result_minor: result.resultMinor.toString(), buy_minor: result.buyMinor.toString(), sell_minor: result.sellMinor.toString(), decimals: result.decimals, spread_percent: spread });
    }
    const symbols = (url.searchParams.get("symbols") ?? "INR,EUR,GBP").split(",").map(x => x.toUpperCase()).filter(x => /^[A-Z]{3}$/.test(x)).slice(0, 30);
    const converted = Object.fromEntries(symbols.map(code => [code, crossRate("USD", base, code, rates)]));
    if (base === "USD") converted.USD = "1.00000000";
    return Response.json({ ...common, source: common.provider === "ecb" ? "European Central Bank" : "Frankfurter", base, rates: converted });
  }
  return Response.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    console.error(JSON.stringify({ event: "fx_request_failed", error: error instanceof Error ? error.name : "UnknownError" }));
    return Response.json({ error: "Indicative rates are unavailable. Apply the D1 migrations and refresh rates before converting." }, { status: 503 });
  }
}
