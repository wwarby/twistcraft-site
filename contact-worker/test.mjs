// Run with `node --test` from this folder. Turnstile and Resend are faked; nothing leaves the machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { handleApp, handleContact, decodeScreenshot, composeEmail, APP_TOKEN, LIMITS } from "./src/index.js";

const env = {
  TO_EMAIL: "support@example.com",
  FROM_EMAIL: "Twistcraft <site@example.com>",
  APP_NAME: "Twistcraft",
  ALLOWED_ORIGINS: "https://twistcraft.wwarby.com",
  TURNSTILE_HOSTNAMES: "twistcraft.wwarby.com",
  TURNSTILE_SECRET: "secret",
  RESEND_API_KEY: "key",
};

function fakeFetch({ turnstile = { success: true, hostname: "twistcraft.wwarby.com" }, resendOk = true } = {}) {
  const sent = [];
  const fetcher = async (url, init) => {
    if (url.includes("turnstile")) return new Response(JSON.stringify(turnstile), { status: 200 });
    if (url.includes("resend")) {
      sent.push(JSON.parse(init.body));
      return new Response(resendOk ? "{}" : "nope", { status: resendOk ? 200 : 500 });
    }
    throw new Error("unexpected fetch " + url);
  };
  return { fetcher, sent };
}

function siteRequest(fields, files = []) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const f of files) form.append("attachment", f);
  return new Request("https://twistcraft-api.wwarby.com/contact", {
    method: "POST",
    headers: { Origin: "https://twistcraft.wwarby.com" },
    body: form,
  });
}

const goodSite = { kind: "bug", name: "Ana", email: "ana@example.com", message: "The scan stops on the white face.", "cf-turnstile-response": "tok" };

function appRequest(body, token = APP_TOKEN) {
  return new Request("https://twistcraft-api.wwarby.com/app", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { "X-App-Token": token } : {}) },
    body: JSON.stringify(body),
  });
}

const goodApp = { kind: "idea", message: "Please add 4x4.", email: "", app: "1.0 (5)", device: "iPhone17,1", os: "iOS 26.1", locale: "en_GB" };

test("website message is emailed with Reply-To and never shows the support address to the sender", async () => {
  const { fetcher, sent } = fakeFetch();
  const res = await handleContact(siteRequest(goodSite), env, fetcher);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].reply_to, "ana@example.com");
  assert.deepEqual(sent[0].to, ["support@example.com"]);
  assert.match(sent[0].subject, /^\[Twistcraft Problem\] The scan stops/);
  assert.match(sent[0].text, /Sent from: website/);
});

test("website form needs a passing Turnstile token on our hostname", async () => {
  for (const turnstile of [{ success: false }, { success: true, hostname: "evil.example" }]) {
    const { fetcher, sent } = fakeFetch({ turnstile });
    const res = await handleContact(siteRequest(goodSite), env, fetcher);
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, "captcha");
    assert.equal(sent.length, 0);
  }
});

test("website form: honeypot pretends success and sends nothing", async () => {
  const { fetcher, sent } = fakeFetch();
  const res = await handleContact(siteRequest({ ...goodSite, website: "http://spam" }), env, fetcher);
  assert.equal(res.status, 200);
  assert.equal(sent.length, 0);
});

test("website form rejects a bad email, a short message and odd attachments", async () => {
  const { fetcher } = fakeFetch();
  assert.equal((await handleContact(siteRequest({ ...goodSite, email: "nope" }), env, fetcher)).status, 400);
  assert.equal((await handleContact(siteRequest({ ...goodSite, message: "hi" }), env, fetcher)).status, 400);
  const exe = new File([new Uint8Array(10)], "run.exe");
  assert.equal((await handleContact(siteRequest(goodSite, [exe]), env, fetcher)).status, 400);
  const many = Array.from({ length: LIMITS.files + 1 }, (_, i) => new File([new Uint8Array(4)], `p${i}.png`));
  assert.equal((await handleContact(siteRequest(goodSite, many), env, fetcher)).status, 413);
});

test("website form attaches allowed files", async () => {
  const { fetcher, sent } = fakeFetch();
  const photo = new File([new Uint8Array([1, 2, 3])], "cube.jpg");
  const res = await handleContact(siteRequest(goodSite, [photo]), env, fetcher);
  assert.equal(res.status, 200);
  assert.equal(sent[0].attachments[0].filename, "cube.jpg");
  assert.equal(sent[0].attachments[0].content, Buffer.from([1, 2, 3]).toString("base64"));
});

test("a Resend failure is reported as failed", async () => {
  const { fetcher } = fakeFetch({ resendOk: false });
  const res = await handleContact(siteRequest(goodSite), env, fetcher);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, "failed");
});

test("app message without an email has no Reply-To and carries the device details", async () => {
  const { fetcher, sent } = fakeFetch();
  const res = await handleApp(appRequest(goodApp), env, fetcher);
  assert.equal(res.status, 200);
  assert.equal(sent[0].reply_to, undefined);
  assert.match(sent[0].subject, /^\[Twistcraft Idea\] Please add 4x4/);
  for (const part of ["Sent from: app", "App: 1.0 (5)", "Device: iPhone17,1", "OS: iOS 26.1", "Locale: en_GB"]) {
    assert.ok(sent[0].text.includes(part), part);
  }
});

test("app message needs the app token", async () => {
  const { fetcher, sent } = fakeFetch();
  assert.equal((await handleApp(appRequest(goodApp, null), env, fetcher)).status, 403);
  assert.equal((await handleApp(appRequest(goodApp, "wrong"), env, fetcher)).status, 403);
  assert.equal(sent.length, 0);
});

test("app message with a reply address sets Reply-To; a bad one is refused", async () => {
  const { fetcher, sent } = fakeFetch();
  assert.equal((await handleApp(appRequest({ ...goodApp, email: "me@example.org" }), env, fetcher)).status, 200);
  assert.equal(sent[0].reply_to, "me@example.org");
  assert.equal((await handleApp(appRequest({ ...goodApp, email: "me@" }), env, fetcher)).status, 400);
});

test("app screenshot: PNG and JPEG are attached, anything else refused", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]).toString("base64");
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0]).toString("base64");
  assert.equal(decodeScreenshot(png).filename, "screenshot.png");
  assert.equal(decodeScreenshot(jpg).filename, "screenshot.jpg");
  assert.equal(decodeScreenshot(Buffer.from("not an image!").toString("base64")), null);
  const { fetcher, sent } = fakeFetch();
  assert.equal((await handleApp(appRequest({ ...goodApp, screenshot: png }), env, fetcher)).status, 200);
  assert.equal(sent[0].attachments[0].filename, "screenshot.png");
  assert.equal((await handleApp(appRequest({ ...goodApp, screenshot: "AAAA" }), env, fetcher)).status, 400);
});

test("rate limit applies to both routes", async () => {
  const limited = { ...env, LIMITER: { limit: async () => ({ success: false }) } };
  const { fetcher } = fakeFetch();
  assert.equal((await handleApp(appRequest(goodApp), limited, fetcher)).status, 429);
  assert.equal((await handleContact(siteRequest(goodSite), limited, fetcher)).status, 429);
});

test("router: unknown path 404, website needs its origin, CORS only for our site", async () => {
  assert.equal((await worker.fetch(new Request("https://x/nope"), env)).status, 404);
  const bad = new Request("https://x/contact", { method: "POST", headers: { Origin: "https://evil.example" }, body: new FormData() });
  assert.equal((await worker.fetch(bad, env)).status, 403);
  const pre = await worker.fetch(new Request("https://x/contact", { method: "OPTIONS", headers: { Origin: "https://twistcraft.wwarby.com" } }), env);
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), "https://twistcraft.wwarby.com");
  assert.equal((await worker.fetch(new Request("https://x/app"), env)).status, 405);
});

test("email escapes HTML in what people type", () => {
  const mail = composeEmail({ appName: "Twistcraft", kind: "bug", name: "<b>", email: "a@b.co", message: "<script>x</script>", details: [], files: [] });
  assert.ok(!mail.html.includes("<script>"));
  assert.ok(mail.html.includes("&lt;script&gt;"));
});
