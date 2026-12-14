import type { InferEnv } from "cf/config";
import type config from "../cloudflare.config";
import { applicationEmails, type Application } from "./emails";

export type Env = InferEnv<typeof config.worker>;
type PendingApplication = Application & { mail_attempts: number };
const NOTICE_VERSION = "2026-11-17";

class RequestError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

async function readInput(request: Request, limit: number) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    throw new RequestError(415, "content_type");
  if (Number(request.headers.get("Content-Length")) > limit) throw new RequestError(413, "too_large");
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "invalid_input");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new RequestError(413, "too_large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let input: unknown;
  try { input = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new RequestError(400, "invalid_input"); }
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new RequestError(400, "invalid_input");
  return input as Record<string, unknown>;
}

function application(body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const phoneDigits = phone.replace(/\D/g, "");
  const work = typeof body.work === "string" ? body.work.trim() : "";
  const token = typeof body.token === "string" ? body.token : "";
  if (name.length < 2 || name.length > 80 || /[\x00-\x1f]/.test(name)
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || (phone && (!/^\+?[0-9 ()-]+$/.test(phone) || phone.length > 30 || phoneDigits.length < 7 || phoneDigits.length > 15))
    || work.length < 10 || work.length > 1200 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(work)
    || !token || token.length > 2048 || body.website || body.noticeVersion !== NOTICE_VERSION)
    throw new RequestError(400, "invalid_input");
  return { name, email, phone: phone || null, work, token };
}

// Only bounded, baseline JPEGs produced by the photo picker enter the public queue.
function validImage(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1_986_668 || value.length % 4 !== 0) return false;
  let jpeg: string;
  try { jpeg = atob(value); } catch { return false; }
  const word = (i: number) => jpeg.charCodeAt(i) * 256 + jpeg.charCodeAt(i + 1);
  if (word(0) !== 0xffd8 || word(jpeg.length - 2) !== 0xffd9) return false;
  let frame = false;
  for (let i = 2; i < jpeg.length - 4;) {
    const marker = word(i), length = word(i + 2);
    if (length < 2 || i + 2 + length >= jpeg.length - 2) return false;
    if (marker === 0xffda) return frame;
    if (marker === 0xffc0) {
      const h = word(i + 5), w = word(i + 7);
      frame = h > 0 && w > 0 && h <= 2560 && w <= 2560;
    } else if (![0xffe0, 0xffdb, 0xffc4, 0xffdd, 0xffe2].includes(marker)) return false;
    i += 2 + length;
  }
  return false;
}

const issuePrefixes = { bug: "bug: ", world: "map-improvements: ", feature: "new-feature: " };

function campusIssue(data: Record<string, unknown>) {
  const { kind, title, body, token } = data;
  if (data.image !== undefined && !validImage(data.image)) throw new RequestError(400, "invalid_image");
  if ((kind !== "bug" && kind !== "world" && kind !== "feature")
    || typeof title !== "string" || !title.startsWith(issuePrefixes[kind]) || !title.slice(issuePrefixes[kind].length).trim()
    || title.length > 125 || /[\x00-\x1f]/.test(title)
    || typeof body !== "string" || !body.includes("### Oyun içi konum (metre)") || body.length > 2500
    || typeof token !== "string" || !token || token.length > 2048)
    throw new RequestError(400, "invalid_input");
  // Public submissions must not ping GitHub users or embed tracking images.
  const plain = (value: string) => value.replace(/@/g, "＠").replace(/</g, "&lt;").replace(/!\[/g, "! [");
  return { kind, title: plain(title.trim()), body: plain(body.trim()), token, image: data.image ?? null };
}

export async function sendApplicationEmails(env: Env, id: string) {
  const now = Math.floor(Date.now() / 1000);
  // A lease prevents request handling and the scheduled retry from sending concurrently.
  const row = await env.DB.prepare(`UPDATE applications
    SET mail_lease_until = ?, mail_attempts = mail_attempts + 1
    WHERE id = ? AND mail_status = 'pending' AND mail_attempts < 6
      AND mail_next_at <= ? AND mail_lease_until <= ?
    RETURNING id, name, email, phone, work, mail_attempts`).bind(now + 120, id, now, now).first<PendingApplication>();
  if (!row) return;
  try {
    const response = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `application-emails/${row.id}`,
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(applicationEmails(env.EMAIL_FROM, row)),
    });
    if (!response.ok) throw new Error(`resend_${response.status}`);
    await env.DB.prepare("UPDATE applications SET mail_status = 'sent', mail_sent_at = ?, mail_lease_until = 0 WHERE id = ?")
      .bind(now, id).run();
    console.log(JSON.stringify({ event: "application_emails_sent", applicationId: id }));
  } catch {
    await env.DB.prepare(`UPDATE applications SET mail_status = ?, mail_next_at = ?, mail_lease_until = 0 WHERE id = ?`)
      .bind(row.mail_attempts >= 6 ? "failed" : "pending", now + 60 * 2 ** row.mail_attempts, id).run();
    console.error(JSON.stringify({ event: "application_emails_retry", applicationId: id, attempt: row.mail_attempts }));
  }
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.SITE_ORIGINS.split(",").includes(origin);
    const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" });
    if (allowed) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "Content-Type");
    }
    const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
    const path = new URL(request.url).pathname.replace(/^\/api(?=\/)/, "");
    if (path === "/health" && request.method === "GET") return reply({ ok: true });
    if (path === "/config" && request.method === "GET")
      return reply({ sitekey: env.TURNSTILE_SITE_KEY, campusIssues: !!env.KAMPUS_QUEUE_KEY });
    if (path === "/campus/queue") {
      if (!env.KAMPUS_QUEUE_KEY || request.headers.get("Authorization") !== "Bearer " + env.KAMPUS_QUEUE_KEY)
        return reply({ error: "unauthorized" }, 401);
      if (request.method === "GET") {
        const id = new URL(request.url).searchParams.get("id");
        if (id) {
          const image = await env.DB.prepare("SELECT image FROM campus_issues WHERE id = ?").bind(id).first<string>("image");
          return image ? reply({ image }) : reply({ error: "not_found" }, 404);
        }
        const rows = await env.DB.prepare("SELECT id, title, body, image IS NOT NULL AS hasImage FROM campus_issues ORDER BY created_at LIMIT 5").all();
        return reply(rows.results);
      }
      if (request.method === "DELETE") {
        const id = new URL(request.url).searchParams.get("id");
        if (!id) return reply({ error: "missing_id" }, 400);
        await env.DB.prepare("DELETE FROM campus_issues WHERE id = ?").bind(id).run();
        return reply({ ok: true });
      }
      return reply({ error: "method" }, 405);
    }
    if (!allowed) return reply({ error: "origin" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const campus = path === "/campus/issues";
    if (campus && !env.KAMPUS_QUEUE_KEY) return reply({ error: "disabled" }, 503);
    if (!campus && path !== "/applications") return reply({ error: "not_found" }, 404);
    if (request.method !== "POST") return reply({ error: "method" }, 405);
    try {
      const ip = request.headers.get("CF-Connecting-IP");
      if (!ip) return reply({ error: "client_ip" }, 400);
      const rate = await env.SUBMISSIONS.limit({ key: campus ? "campus/" + ip : ip });
      if (!rate.success) { headers.set("Retry-After", "60"); return reply({ error: "rate_limit" }, 429); }
      const body = await readInput(request, campus ? 2_000_000 : 8192);
      const input = campus ? campusIssue(body) : application(body);
      const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: input.token, remoteip: ip }),
        signal: AbortSignal.timeout(10000),
      });
      if (!verification.ok) return reply({ error: "verification_unavailable" }, 503);
      const check = await verification.json() as { success?: boolean; hostname?: string; action?: string };
      if (!check.success || check.action !== (campus ? "campus" : "join") || !env.TURNSTILE_HOSTNAMES.split(",").includes(check.hostname || ""))
        return reply({ error: "verification" }, 400);
      if ("title" in input) {
        const id = crypto.randomUUID();
        // Enforce both quotas and deduplicate pending retries in the same atomic statement.
        const insert = await env.DB.prepare(`INSERT INTO campus_issues (id, title, body, image)
          SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM campus_issues) < 120
          AND (?4 IS NULL OR (SELECT COUNT(*) FROM campus_issues WHERE image IS NOT NULL) < 48)
          AND NOT EXISTS (SELECT 1 FROM campus_issues WHERE title = ?2 AND body = ?3 AND image IS ?4)`)
          .bind(id, input.title, input.body, input.image).run();
        if (!insert.meta.changes) {
          const existing = await env.DB.prepare("SELECT id FROM campus_issues WHERE title = ? AND body = ? AND image IS ?")
            .bind(input.title, input.body, input.image).first<string>("id");
          if (existing) return reply({ id: existing }, 202);
          return reply({ error: "queue_full" }, 503);
        }
        return reply({ id }, 202);
      }
      const id = crypto.randomUUID();
      const now = Math.floor(Date.now() / 1000);
      const inserted = await env.DB.prepare(`INSERT INTO applications
        (id, email, name, phone, work, created_at, notice_version, mail_next_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING RETURNING id`)
        .bind(id, input.email, input.name, input.phone, input.work, now, NOTICE_VERSION, now).first<{ id: string }>();
      if (inserted) ctx.waitUntil(sendApplicationEmails(env, id).catch(() => console.error(JSON.stringify({ event: "application_emails_deferred", applicationId: id }))));
      return reply({ ok: true }, 202);
    } catch (error) {
      if (error instanceof RequestError) return reply({ error: error.code }, error.status);
      console.error(JSON.stringify({ event: campus ? "campus_issue_failed" : "application_failed" }));
      return reply({ error: "unavailable" }, 503);
    }
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil((async () => {
      const now = Math.floor(Date.now() / 1000);
      await env.DB.prepare("UPDATE applications SET mail_status = 'failed' WHERE mail_status = 'pending' AND mail_attempts = 6 AND mail_lease_until <= ?").bind(now).run();
      const due = await env.DB.prepare(`SELECT id FROM applications WHERE mail_status = 'pending'
        AND mail_next_at <= ? AND mail_lease_until <= ? ORDER BY mail_next_at LIMIT 20`).bind(now, now).all<{ id: string }>();
      for (const row of due.results) await sendApplicationEmails(env, row.id);
    })());
  },
} satisfies ExportedHandler<Env>;
