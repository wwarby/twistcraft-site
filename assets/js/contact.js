// Support form (_includes/contact-form.html). Posts to the contact Worker (contact-worker/ in this repo), which
// checks an invisible Cloudflare Turnstile token and emails the message, so the support address is never shown.
// Turnstile loads only when the form comes near the screen, and runs only when Send is pressed.
const ENDPOINT = "https://twistcraft-api.wwarby.com/contact";
const SITE_KEY = "0x4AAAAAAGnzdaKcXAA_8Op_";
// Cloudflare's test key, which always passes, for previews on this computer (the real key only works on the site)
const TEST_SITE_KEY = "1x00000000000000000000AA";
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const EXTENSIONS = /\.(jpe?g|png|gif|webp|heic|heif|mp4|mov|m4v|webm|pdf|txt|log|json|zip)$/i;

const form = document.querySelector("#contact-form");
const sent = document.querySelector("#contact-sent");
const errorBox = document.querySelector("#contact-error");
const sendButton = document.querySelector("#contact-send");
const fileInput = document.querySelector("#contact-files");
const fileList = document.querySelector("#contact-file-list");
const drop = form.querySelector(".drop");
const say = (key) => document.querySelector(`#contact-messages [data-msg="${key}"]`)?.textContent || key;

let files = [];
let widgetId = null;
let pendingToken = null;

// Attachments: chosen with the button or dropped on it, listed with a Remove button each
const formatSize = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function renderFiles() {
  fileList.replaceChildren(
    ...files.map((file, index) => {
      const li = document.createElement("li");
      const name = Object.assign(document.createElement("span"), { className: "files__name", textContent: file.name });
      const size = Object.assign(document.createElement("span"), { className: "files__size", textContent: formatSize(file.size) });
      const remove = Object.assign(document.createElement("button"), { type: "button", className: "files__remove", textContent: "×" });
      remove.setAttribute("aria-label", `${say("remove")} ${file.name}`);
      remove.addEventListener("click", () => {
        files.splice(index, 1);
        renderFiles();
        fileInput.focus();
      });
      li.append(name, size, remove);
      return li;
    }),
  );
  fileList.hidden = files.length === 0;
}

function addFiles(list) {
  const incoming = [...list].filter((f) => !files.some((g) => g.name === f.name && g.size === f.size));
  if (incoming.some((f) => !EXTENSIONS.test(f.name))) return showError("type");
  const next = [...files, ...incoming];
  if (next.length > MAX_FILES || next.reduce((sum, f) => sum + f.size, 0) > MAX_BYTES) return showError("too_big");
  hideError();
  files = next;
  renderFiles();
}

fileInput.addEventListener("change", () => {
  addFiles(fileInput.files);
  fileInput.value = "";
});
for (const type of ["dragenter", "dragover"]) {
  drop.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.add("is-over");
  });
}
for (const type of ["dragleave", "drop"]) drop.addEventListener(type, () => drop.classList.remove("is-over"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  addFiles(event.dataTransfer.files);
});

// A field marked as missing is cleared as soon as it's filled in
form.addEventListener("input", (event) => {
  if (event.target.matches("[aria-invalid]") && event.target.value.trim()) event.target.removeAttribute("aria-invalid");
});

function showError(key) {
  errorBox.textContent = say(key);
  errorBox.hidden = false;
}
function hideError() {
  errorBox.hidden = true;
}

let turnstileReady = null;
function loadTurnstile() {
  turnstileReady ??= new Promise((resolve, reject) => {
    window.onTwistcraftTurnstile = resolve;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTwistcraftTurnstile";
    script.async = true;
    script.onerror = () => {
      turnstileReady = null;
      reject(new Error("turnstile"));
    };
    document.head.append(script);
  }).then(() => {
    widgetId = window.turnstile.render("#contact-turnstile", {
      sitekey: LOCAL ? TEST_SITE_KEY : SITE_KEY,
      action: "contact",
      execution: "execute",
      appearance: "interaction-only",
      theme: "dark",
      language: document.documentElement.lang || "auto",
      callback: (token) => pendingToken?.resolve(token),
      "error-callback": () => {
        pendingToken?.reject(new Error("captcha"));
        return true;
      },
      "expired-callback": () => window.turnstile.reset(widgetId),
    });
  });
  return turnstileReady;
}
new IntersectionObserver((entries, observer) => {
  if (entries.some((e) => e.isIntersecting)) {
    loadTurnstile().catch(() => {});
    observer.disconnect();
  }
}, { rootMargin: "400px" }).observe(form);
form.addEventListener("focusin", () => loadTurnstile().catch(() => {}), { once: true });

async function getToken() {
  await loadTurnstile();
  const existing = window.turnstile.getResponse(widgetId);
  if (existing && !window.turnstile.isExpired(widgetId)) return existing;
  return new Promise((resolve, reject) => {
    pendingToken = { resolve, reject };
    window.turnstile.execute("#contact-turnstile");
  }).finally(() => (pendingToken = null));
}

const label = sendButton.querySelector("span").textContent;
function setBusy(busy) {
  sendButton.disabled = busy;
  sendButton.querySelector("span").textContent = busy ? say("sending") : label;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (sendButton.disabled) return; // already sending: Enter or a second press must not post twice
  hideError();
  const data = new FormData(form);
  // aria-invalid="" reads as valid to screen readers, so the value is always "true"
  for (const field of form.querySelectorAll("[required]")) {
    if (field.value.trim()) field.removeAttribute("aria-invalid");
    else field.setAttribute("aria-invalid", "true");
  }
  const missing = form.querySelector("[aria-invalid]");
  if (missing) {
    showError("required");
    missing.focus();
    return;
  }
  const emailField = form.querySelector("#contact-email");
  if (!emailField.checkValidity()) {
    emailField.setAttribute("aria-invalid", "true");
    showError("email");
    emailField.focus();
    return;
  }

  setBusy(true);
  try {
    let token;
    try {
      token = await getToken();
    } catch {
      showError("captcha");
      return;
    }
    data.set("cf-turnstile-response", token);
    data.set("page", location.href);
    for (const file of files) data.append("attachment", file, file.name);
    let response;
    try {
      response = await fetch(ENDPOINT, { method: "POST", body: data });
    } catch {
      showError("offline");
      return;
    }
    const result = await response.json().catch(() => ({ ok: false, error: "failed" }));
    if (!result.ok) {
      const known = { captcha: "captcha", too_big: "too_big", rate: "rate", invalid: "required" };
      showError(known[result.error] || "failed");
      return;
    }
    form.reset();
    files = [];
    renderFiles();
    form.hidden = true;
    sent.hidden = false;
    sent.focus();
  } finally {
    setBusy(false);
    if (widgetId != null) window.turnstile.reset(widgetId);
  }
});

document.querySelector("#contact-again").addEventListener("click", () => {
  sent.hidden = true;
  form.hidden = false;
  form.querySelector("#contact-message").focus();
});
