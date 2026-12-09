// Twistcraft's support back end, at twistcraft-api.wwarby.com. Every message is emailed to TO_EMAIL through
// Resend with the sender's address (if they gave one) as Reply-To, so the support address is never published.
//
// POST /contact  the website's form (support/index.html), multipart. Fields: kind, name, email, message,
//                attachment (0 to 5 files), cf-turnstile-response, page, and "website", a honeypot people never see.
// POST /app      the apps' in-app form, JSON: { kind, message, email?, app, device, os, locale, screenshot? }
//                where screenshot is base64 PNG or JPEG. Native apps can't run Turnstile, so they send the
//                X-App-Token header instead (not a secret: it only turns away drive-by bots; the rate limit and
//                the size caps do the rest).
// Replies are JSON: { ok: true } or { ok: false, error } where error is one of captcha, invalid, too_big, rate, failed.
import { Buffer } from "node:buffer";

export const LIMITS = {
  name: 100,
  email: 254,
  message: 10000,
  files: 5,
  // Resend takes up to 40 MB per email once base64 encoded. Keep well under it and under a Worker's CPU time.
  totalBytes: 10 * 1024 * 1024,
  screenshotBytes: 5 * 1024 * 1024,
  meta: 60,
};

export const APP_TOKEN = "twistcraft-app-1";

export const KINDS = { question: "Question", bug: "Problem", idea: "Idea" };

// What people send with a support question: photos and screenshots of their cube or the app, screen
// recordings, PDFs, logs, and zips of those.
const ALLOWED_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "gif", "webp", "heic", "heif",
  "mp4", "mov", "m4v", "webm",
  "pdf", "txt", "log", "json", "zip",
]);

const EMAIL = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]{2,}$/;

function list(value) {
  return (value || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = { Vary: "Origin" };
  if (list(env.ALLOWED_ORIGINS).includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function reply(request, env, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(request, env) },
  });
}

const fail = (request, env, status, error) => reply(request, env, status, { ok: false, error });

export function clean(value, max) {
  if (typeof value !== "string") return "";
  // Strip control characters other than tab and newline, and normalise line endings
  return value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max + 1);
}

function oneLine(value) {
  return value.replace(/\s+/g, " ").trim();
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function safeFilename(name, index) {
  const cleaned = oneLine(String(name || "")).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(-120);
  return cleaned || `attachment-${index + 1}`;
}

export async function verifyTurnstile(token, ip, env, fetcher = fetch) {
  if (!token || token.length > 2048) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  const response = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  if (!response.ok) return false;
  const result = await response.json();
  if (!result.success) return false;
  const hostnames = list(env.TURNSTILE_HOSTNAMES);
  return hostnames.length === 0 || hostnames.includes(result.hostname);
}

/** The email for one support message. `details` are label/value pairs shown under the message. */
export function composeEmail({ appName, kind, name, email, message, details, files }) {
  const label = KINDS[kind] || KINDS.question;
  const firstLine = oneLine(message.split("\n")[0]).slice(0, 60);
  const shown = details.filter(([, v]) => v);
  const from = email ? (name ? `${name} <${email}>` : email) : "(no reply address)";
  const text = [
    `From: ${from}`,
    "",
    message,
    "",
    "--",
    files.length ? `Attachments: ${files.map((f) => f.filename).join(", ")}` : "No attachments",
    ...shown.map(([k, v]) => `${k}: ${v}`),
  ].join("\n");
  const row = (k, v) =>
    `<tr><td style="padding:2px 12px 2px 0;color:#666;vertical-align:top">${k}</td><td style="padding:2px 0">${v}</td></tr>`;
  const html = `<!doctype html><html><body style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#111">
<table style="border-collapse:collapse;margin-bottom:16px">
${row("From", email ? `${escapeHtml(name)} &lt;<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>&gt;` : "(no reply address)")}
${row("Type", escapeHtml(label))}
</table>
<div style="white-space:pre-wrap;border-left:3px solid #ff7a1a;padding:4px 0 4px 14px">${escapeHtml(message)}</div>
<p style="margin-top:20px;font-size:12px;color:#777">${files.length ? `Attachments: ${files.map((f) => escapeHtml(f.filename)).join(", ")}<br>` : ""}
${shown.map(([k, v]) => `${escapeHtml(k)}: ${escapeHtml(v)}`).join("<br>")}</p>
</body></html>`;
  return {
    subject: `[${appName} ${label}] ${firstLine}`.slice(0, 200),
    text,
    html,
    ...(email ? { reply_to: email } : {}),
    attachments: files,
  };
}

async function send(env, mail, fetcher) {
  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.FROM_EMAIL, to: list(env.TO_EMAIL), ...mail }),
  });
  if (!response.ok) console.error("Resend refused the email", response.status, (await response.text()).slice(0, 500));
  return response.ok;
}

async function rateLimited(request, env) {
  if (!env.LIMITER) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const { success } = await env.LIMITER.limit({ key: ip });
  return !success;
}

export async function handleContact(request, env, fetcher = fetch) {
  if (await rateLimited(request, env)) return fail(request, env, 429, "rate");
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > LIMITS.totalBytes + 1024 * 1024) return fail(request, env, 413, "too_big");

  let form;
  try {
    form = await request.formData();
  } catch {
    return fail(request, env, 400, "invalid");
  }
  const field = (key, max) => clean(form.get(key), max);

  // Bots fill in every field; people never see this one
  if (field("website", 200)) return reply(request, env, 200, { ok: true });

  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!(await verifyTurnstile(field("cf-turnstile-response", 4096), ip, env, fetcher))) {
    return fail(request, env, 403, "captcha");
  }

  const kind = KINDS[field("kind", 20)] ? field("kind", 20) : "question";
  const name = oneLine(field("name", LIMITS.name));
  const email = oneLine(field("email", LIMITS.email));
  const message = field("message", LIMITS.message);
  if (name.length > LIMITS.name) return fail(request, env, 400, "invalid");
  if (!EMAIL.test(email) || email.length > LIMITS.email) return fail(request, env, 400, "invalid");
  if (message.length < 3 || message.length > LIMITS.message) return fail(request, env, 400, "invalid");

  const uploads = form.getAll("attachment").filter((f) => typeof f === "object" && f && f.size > 0);
  if (uploads.length > LIMITS.files) return fail(request, env, 413, "too_big");
  if (uploads.reduce((sum, f) => sum + f.size, 0) > LIMITS.totalBytes) return fail(request, env, 413, "too_big");
  const files = [];
  for (const [index, file] of uploads.entries()) {
    const filename = safeFilename(file.name, index);
    const extension = filename.includes(".") ? filename.split(".").pop().toLowerCase() : "";
    if (!ALLOWED_EXTENSIONS.has(extension)) return fail(request, env, 400, "invalid");
    files.push({ filename, content: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }

  const mail = composeEmail({
    appName: env.APP_NAME || "Twistcraft",
    kind, name, email, message, files,
    details: [
      ["Sent from", "website"],
      ["Page", oneLine(field("page", 300))],
      ["Browser", oneLine((request.headers.get("User-Agent") || "").slice(0, 300))],
      ["Country", request.cf?.country || ""],
    ],
  });
  if (!(await send(env, mail, fetcher))) return fail(request, env, 502, "failed");
  return reply(request, env, 200, { ok: true });
}

/** Reads a base64 PNG or JPEG; null when it's neither or too big. */
export function decodeScreenshot(value) {
  if (typeof value !== "string" || !value) return null;
  if (value.length > Math.ceil((LIMITS.screenshotBytes * 4) / 3) + 4) return null;
  const bytes = Buffer.from(value, "base64");
  if (bytes.length < 8 || bytes.length > LIMITS.screenshotBytes) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { filename: "screenshot.png", content: value };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { filename: "screenshot.jpg", content: value };
  return null;
}

export async function handleApp(request, env, fetcher = fetch) {
  if (request.headers.get("X-App-Token") !== APP_TOKEN) return fail(request, env, 403, "invalid");
  if (await rateLimited(request, env)) return fail(request, env, 429, "rate");
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > LIMITS.screenshotBytes * 1.4 + 64 * 1024) return fail(request, env, 413, "too_big");

  let body;
  try {
    body = JSON.parse(await request.text());
  } catch {
    return fail(request, env, 400, "invalid");
  }
  if (!body || typeof body !== "object") return fail(request, env, 400, "invalid");
  if (clean(body.website, 200)) return reply(request, env, 200, { ok: true });

  const kind = KINDS[body.kind] ? body.kind : "question";
  const email = oneLine(clean(body.email, LIMITS.email));
  const message = clean(body.message, LIMITS.message);
  if (email && (!EMAIL.test(email) || email.length > LIMITS.email)) return fail(request, env, 400, "invalid");
  if (message.length < 3 || message.length > LIMITS.message) return fail(request, env, 400, "invalid");
  const meta = (key) => oneLine(clean(body[key], LIMITS.meta)).slice(0, LIMITS.meta);

  const files = [];
  if (body.screenshot) {
    const shot = decodeScreenshot(body.screenshot);
    if (!shot) return fail(request, env, 400, "invalid");
    files.push(shot);
  }

  const mail = composeEmail({
    appName: env.APP_NAME || "Twistcraft",
    kind, name: "", email, message, files,
    details: [
      ["Sent from", "app"],
      ["App", meta("app")],
      ["Device", meta("device")],
      ["OS", meta("os")],
      ["Locale", meta("locale")],
      ["Country", request.cf?.country || ""],
    ],
  });
  if (!(await send(env, mail, fetcher))) return fail(request, env, 502, "failed");
  return reply(request, env, 200, { ok: true });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== "/contact" && pathname !== "/app") return new Response("Not found", { status: 404 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    if (request.method !== "POST") return fail(request, env, 405, "invalid");
    try {
      if (pathname === "/app") return await handleApp(request, env);
      if (!list(env.ALLOWED_ORIGINS).includes(request.headers.get("Origin") || "")) return fail(request, env, 403, "invalid");
      return await handleContact(request, env);
    } catch (error) {
      console.error("Support form error", error?.stack || error);
      return fail(request, env, 500, "failed");
    }
  },
};
