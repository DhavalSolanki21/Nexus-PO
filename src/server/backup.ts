import { uuid7 } from "./auth";

interface BackupEnv {
  DB: D1Database;
  BACKUPS: R2Bucket;
}

const encoder = new TextEncoder();
const dayMs = 24 * 60 * 60 * 1000;
const multipartPartSize = 5 * 1024 * 1024;

function istDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const value = (kind: string) => parts.find((part) => part.type === kind)?.value ?? "00";
  return `${value("year")}/${value("month")}/${value("day")}`;
}

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

async function write(writer: WritableStreamDefaultWriter<Uint8Array>, value: string): Promise<void> {
  await writer.write(encoder.encode(value));
}

function joinChunks(chunks: Uint8Array[], length: number): Uint8Array {
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

async function uploadCompressedStream(stream: ReadableStream<Uint8Array>, upload: R2MultipartUpload): Promise<void> {
  const parts: R2UploadedPart[] = [];
  let chunks: Uint8Array[] = [];
  let buffered = 0;
  let partNumber = 1;
  try {
    for await (const chunk of stream) {
      let offset = 0;
      while (offset < chunk.length) {
        const size = Math.min(multipartPartSize - buffered, chunk.length - offset);
        chunks.push(chunk.slice(offset, offset + size));
        buffered += size;
        offset += size;
        if (buffered === multipartPartSize) {
          parts.push(await upload.uploadPart(partNumber++, joinChunks(chunks, buffered)));
          chunks = [];
          buffered = 0;
        }
      }
    }
    if (buffered) parts.push(await upload.uploadPart(partNumber, joinChunks(chunks, buffered)));
    await upload.complete(parts);
  } catch (error) {
    await upload.abort();
    throw error;
  }
}

async function serializeDatabase(env: BackupEnv, key: string, date: Date): Promise<void> {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const gzip = new CompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>;
  const upload = await env.BACKUPS.createMultipartUpload(key, {
    httpMetadata: { contentType: "application/json", contentEncoding: "gzip" },
    customMetadata: { exportedAt: date.toISOString(), format: "nexus-d1-json-v1" },
  });
  const uploadTask = uploadCompressedStream(readable.pipeThrough(gzip), upload);
  const writer = writable.getWriter();
  try {
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name LIMIT 200",
    ).all<{ name: string }>();
    await write(writer, `{"format":"nexus-d1-json-v1","exportedAt":${JSON.stringify(date.toISOString())},"tables":{`);
    for (let tableIndex = 0; tableIndex < tables.results.length; tableIndex += 1) {
      const table = tables.results[tableIndex].name;
      if (tableIndex) await write(writer, ",");
      await write(writer, `${JSON.stringify(table)}:[`);
      let lastRowId = 0;
      let first = true;
      while (true) {
        const page = await env.DB.prepare(`SELECT rowid AS __backup_rowid, * FROM ${quoteIdentifier(table)} WHERE rowid > ? ORDER BY rowid LIMIT 500`)
          .bind(lastRowId).all<Record<string, unknown>>();
        if (!page.results.length) break;
        for (const row of page.results) {
          lastRowId = Number(row.__backup_rowid);
          const { __backup_rowid: _rowId, ...data } = row;
          if (!first) await write(writer, ",");
          await write(writer, JSON.stringify(data));
          first = false;
        }
      }
      await write(writer, "]");
    }
    await write(writer, "}}");
    await writer.close();
    await uploadTask;
  } catch (error) {
    await writer.abort(error);
    await upload.abort();
    await uploadTask.catch(() => undefined);
    throw error;
  }
}

async function retainBackups(env: BackupEnv, now: Date): Promise<void> {
  let cursor: string | undefined;
  const expired: string[] = [];
  do {
    const page = await env.BACKUPS.list({ prefix: "backups/", cursor, limit: 1000 });
    for (const object of page.objects) {
      const daily = object.key.match(/^backups\/daily\/(\d{4})\/(\d{2})\/(\d{2})\//);
      const monthly = object.key.match(/^backups\/monthly\/(\d{4})\/(\d{2})\//);
      const pathDate = daily ? `${daily[1]}-${daily[2]}-${daily[3]}` : monthly ? `${monthly[1]}-${monthly[2]}-01` : null;
      if (!pathDate) continue;
      const age = now.getTime() - Date.parse(`${pathDate}T00:00:00Z`);
      if ((daily && age > 30 * dayMs) || (monthly && age > 365 * dayMs)) expired.push(object.key);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  for (let offset = 0; offset < expired.length; offset += 1000) await env.BACKUPS.delete(expired.slice(offset, offset + 1000));
}

export async function createBackup(env: BackupEnv, kind: "daily" | "manual" = "daily", now = new Date()): Promise<string> {
  const date = istDate(now);
  const [year, month, day] = date.split("/");
  const key = kind === "manual"
    ? `backups/manual/${date}/${now.toISOString().replaceAll(":", "-")}.json.gz`
    : `backups/daily/${date}/nexus-ops.json.gz`;
  await serializeDatabase(env, key, now);
  if (kind === "daily" && day === "01") {
    const dailyObject = await env.BACKUPS.get(key);
    if (dailyObject) await env.BACKUPS.put(`backups/monthly/${year}/${month}/nexus-ops.json.gz`, dailyObject.body, {
      httpMetadata: { contentType: "application/json", contentEncoding: "gzip" },
      customMetadata: { exportedAt: now.toISOString(), format: "nexus-d1-json-v1" },
    });
  }
  await retainBackups(env, now);
  return key;
}

export async function recordBackupAudit(env: BackupEnv, key: string, userId: string | null = null, action = "created"): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO audit_log(id,company_id,entity_type,entity_id,action,changes_json,user_id,request_id,source) VALUES(?,?,?,?,?,?,?,?,?)",
  ).bind(uuid7(), "nexus-engitech", "backup", key, action, "[]", userId, uuid7(), "backup").run();
}

export async function downloadLatestBackup(env: BackupEnv): Promise<Response> {
  let cursor: string | undefined;
  let latest: R2Object | undefined;
  do {
    const page = await env.BACKUPS.list({ prefix: "backups/", cursor, limit: 1000 });
    for (const object of page.objects) {
      if (object.key.endsWith(".json.gz") && (!latest || object.uploaded.getTime() > latest.uploaded.getTime())) latest = object;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  if (!latest) return Response.json({ error: "No backup is available" }, { status: 404 });
  const object = await env.BACKUPS.get(latest.key);
  if (!object) return Response.json({ error: "Backup is no longer available" }, { status: 404 });
  return new Response(object.body, {
    headers: {
      "content-type": "application/gzip",
      "content-disposition": `attachment; filename="${latest.key.split("/").at(-1)}"`,
      "cache-control": "no-store",
      "x-backup-key": latest.key,
    },
  });
}
