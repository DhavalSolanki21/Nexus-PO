import { bootstrapAdminSchema, loginSchema } from "../../shared/schemas/auth";
import type { Env } from "./index";

const COOKIE = "__Host-nexus_session";
const ITERATIONS = 210_000;
const IDLE_MS = 12 * 60 * 60 * 1000;

export interface AuthUser {
  id: string;
  company_id: string;
  name: string;
  email: string;
  role: string;
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
}

function uuid7(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const now = BigInt(Date.now());
  for (let index = 5; index >= 0; index -= 1) bytes[index] = Number((now >> BigInt((5 - index) * 8)) & 255n);
  bytes[6] = 0x70 | (bytes[6] & 0x0f);
  bytes[8] = 0x80 | (bytes[8] & 0x3f);
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function derivePassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: ITERATIONS },
    key,
    256,
  );
  return toHex(bits);
}

async function rateLimitKey(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return toHex(digest);
}

function sameSecret(actual: string, expected: string): boolean {
  let diff = actual.length ^ expected.length;
  const length = Math.max(actual.length, expected.length);
  for (let i = 0; i < length; i += 1) diff |= (actual.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  return diff === 0;
}

function cookieValue(request: Request): string | null {
  const cookies = request.headers.get("cookie") ?? "";
  for (const item of cookies.split(";")) {
    const [name, ...value] = item.trim().split("=");
    if (name === COOKIE) return decodeURIComponent(value.join("="));
  }
  return null;
}

function sessionCookie(sessionId: string, maxAge: number): string {
  return `${COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function requestMeta(request: Request) {
  return {
    ip: request.headers.get("cf-connecting-ip"),
    requestId: request.headers.get("cf-ray") ?? uuid7(),
  };
}

async function readJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 10_000) throw new Error("Request body is too large");
  return request.json();
}

export async function bootstrapAdmin(request: Request, env: Env): Promise<Response> {
  if (!env.BOOTSTRAP_ADMIN_SECRET) return Response.json({ error: "Admin bootstrap is not configured" }, { status: 503 });
  const auth = request.headers.get("authorization") ?? "";
  const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!sameSecret(supplied, env.BOOTSTRAP_ADMIN_SECRET)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  let parsed;
  try {
    parsed = bootstrapAdminSchema.safeParse(await readJson(request));
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!parsed.success) return Response.json({ error: "Invalid administrator details", details: parsed.error.flatten() }, { status: 400 });
  const existing = await env.DB.prepare("SELECT id FROM users LIMIT 1").first();
  if (existing) return Response.json({ error: "An administrator has already been initialized" }, { status: 409 });
  const { name, email, password } = parsed.data;
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const passwordHash = await derivePassword(password, salt);
  const userId = uuid7();
  const meta = requestMeta(request);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users(id,company_id,name,email,password_hash,password_salt,role) VALUES(?,?,?,?,?,?, 'admin')")
      .bind(userId, "nexus-engitech", name, email, passwordHash, salt),
    env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .bind(uuid7(), "nexus-engitech", "user", userId, "admin_bootstrap", JSON.stringify([{ field: "role", from: null, to: "admin" }]), userId, meta.ip, meta.requestId, "bootstrap"),
  ]);
  return Response.json({ id: userId, name, email, role: "admin" }, { status: 201 });
}

export async function login(request: Request, env: Env): Promise<Response> {
  let parsed;
  try {
    parsed = loginSchema.safeParse(await readJson(request));
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!parsed.success) return Response.json({ error: "Enter a valid email and password" }, { status: 400 });
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const keyHash = await rateLimitKey(ip);
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const windowFloor = new Date(nowDate.getTime() - 15 * 60 * 1000).toISOString();
  await env.DB.prepare(
    "INSERT INTO auth_rate_limits(key_hash,window_started_at,hits) VALUES(?,?,1) ON CONFLICT(key_hash) DO UPDATE SET hits=CASE WHEN auth_rate_limits.window_started_at<? THEN 1 ELSE auth_rate_limits.hits+1 END, window_started_at=CASE WHEN auth_rate_limits.window_started_at<? THEN excluded.window_started_at ELSE auth_rate_limits.window_started_at END",
  ).bind(keyHash, nowIso, windowFloor, windowFloor).run();
  const rateLimit = await env.DB.prepare("SELECT hits FROM auth_rate_limits WHERE key_hash=? LIMIT 1").bind(keyHash).first<{ hits: number }>();
  if ((rateLimit?.hits ?? 0) > 30) return Response.json({ error: "Too many login attempts. Try again in 15 minutes." }, { status: 429 });
  const { email, password } = parsed.data;
  const user = await env.DB.prepare(
    "SELECT id, company_id, name, email, role, password_hash, password_salt, failed_logins, locked_until, is_active FROM users WHERE email = ? COLLATE NOCASE LIMIT 1",
  ).bind(email).first<{
    id: string; company_id: string; name: string; email: string; role: string; password_hash: string;
    password_salt: string; failed_logins: number; locked_until: string | null; is_active: number;
  }>();
  const now = Date.now();
  if (user?.locked_until && Date.parse(user.locked_until) > now) {
    return Response.json({ error: "Too many failed attempts. Try again later." }, { status: 429 });
  }
  const valid = Boolean(user?.is_active) && Boolean(user) && sameSecret(await derivePassword(password, user?.password_salt ?? "invalid-user-salt"), user?.password_hash ?? "invalid");
  const meta = requestMeta(request);
  if (!valid) {
    if (user) {
      const attempts = user.failed_logins + 1;
      const lockedUntil = attempts >= 5 ? new Date(now + 15 * 60 * 1000).toISOString() : null;
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET failed_logins = ?, locked_until = ?, updated_at = ?, version = version + 1 WHERE id = ?")
          .bind(attempts, lockedUntil, new Date(now).toISOString(), user.id),
        env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) VALUES(?,?,?,?,?,?,?,?,?,?)")
          .bind(uuid7(), user.company_id, "user", user.id, "login_failed", JSON.stringify([{ field: "login", from: "allowed", to: "failed" }]), user.id, meta.ip, meta.requestId, "auth"),
      ]);
      if (lockedUntil) return Response.json({ error: "Too many failed attempts. Try again in 15 minutes." }, { status: 429 });
    }
    return Response.json({ error: "Invalid email or password" }, { status: 401 });
  }
  if (!user) return Response.json({ error: "Invalid email or password" }, { status: 401 });
  const sessionId = uuid7();
  const current = new Date(now).toISOString();
  const expires = new Date(now + IDLE_MS).toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ?, updated_at = ?, version = version + 1 WHERE id = ?")
      .bind(current, current, user.id),
    env.DB.prepare("INSERT INTO sessions(id,user_id,created_at,expires_at,ip,user_agent,last_seen_at) VALUES(?,?,?,?,?,?,?)")
      .bind(sessionId, user.id, current, expires, meta.ip, request.headers.get("user-agent"), current),
    env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .bind(uuid7(), user.company_id, "user", user.id, "login", "[]", user.id, meta.ip, meta.requestId, "auth"),
  ]);
  return Response.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } }, {
    headers: { "set-cookie": sessionCookie(sessionId, IDLE_MS / 1000) },
  });
}

export async function authenticate(request: Request, env: Env): Promise<AuthContext | null> {
  const sessionId = cookieValue(request);
  if (!sessionId) return null;
  const now = new Date();
  const expires = new Date(now.getTime() + IDLE_MS).toISOString();
  const row = await env.DB.prepare(
    "SELECT s.id AS session_id, u.id, u.company_id, u.name, u.email, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>? AND u.is_active=1 LIMIT 1",
  ).bind(sessionId, now.toISOString()).first<AuthUser & { session_id: string }>();
  if (!row) return null;
  await env.DB.prepare("UPDATE sessions SET expires_at=?, last_seen_at=? WHERE id=?").bind(expires, now.toISOString(), sessionId).run();
  const { session_id: _sessionId, ...user } = row;
  return { user, sessionId };
}

export async function authorize(env: Env, user: AuthUser, module: string, action: string): Promise<boolean> {
  if (env.DEMO_MODE === "true") return true;
  const permission = await env.DB.prepare(
    "SELECT 1 AS allowed FROM role_permissions WHERE role=? AND allowed=1 AND ((module='*' AND action='*') OR (module=? AND action=?) OR (module='*' AND action=?)) LIMIT 1",
  ).bind(user.role, module, action, action).first();
  return Boolean(permission);
}

export async function logout(request: Request, env: Env, context: AuthContext): Promise<Response> {
  const meta = requestMeta(request);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE id=? AND user_id=?").bind(context.sessionId, context.user.id),
    env.DB.prepare("INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,ip,request_id,source) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .bind(uuid7(), context.user.company_id, "user", context.user.id, "logout", "[]", context.user.id, meta.ip, meta.requestId, "auth"),
  ]);
  return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie("", 0) } });
}

export { uuid7 };
