/**
 * Controlled Isolated Staging Acceptance Suite
 *
 * Strictly requires explicit host confirmation so production cannot be targeted:
 *   STAGING_BASE_URL=https://your-preview.vercel.app
 *   STAGING_CONFIRM_HOST=your-preview.vercel.app
 *   STAGING_SESSION_COOKIE="__Secure-authjs.session-token=..."   (optional, for Group 2/3)
 *   TELEGRAM_WEBHOOK_SECRET="..."                                (optional, for Group 3)
 *   TELEGRAM_TEST_CHAT_ID="123456789"                            (optional, dedicated test chat)
 *
 * Groups:
 *   1. Public unauthenticated smoke tests
 *   2. Authenticated browser/API tests
 *   3. External integration tests (Telegram, Vercel Blob, Upstash, Gateway)
 *   4. Windows Companion tests (CI / Windows host only)
 */
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const RAW_BASE_URL = process.env.STAGING_BASE_URL?.trim().replace(/\/$/, "");
const CONFIRM_HOST = process.env.STAGING_CONFIRM_HOST?.trim();
const SESSION_COOKIE = process.env.STAGING_SESSION_COOKIE?.trim();
const TELEGRAM_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const TELEGRAM_TEST_CHAT_ID = process.env.TELEGRAM_TEST_CHAT_ID?.trim();
const RUN_ID = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
const REQUEST_TIMEOUT_MS = 10_000;

const BLOCKED_PROD_HOSTS = new Set(["wakeup.sh", "www.wakeup.sh", "wakeup.vercel.app"]);

function resolveValidatedStagingBaseUrl() {
  if (!RAW_BASE_URL) return null;
  const parsed = new URL(RAW_BASE_URL);
  if (BLOCKED_PROD_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Refusing to run staging tests against blocked host: ${parsed.hostname}`);
  }
  if (!CONFIRM_HOST || CONFIRM_HOST !== parsed.hostname) {
    throw new Error(
      `STAGING_CONFIRM_HOST (${CONFIRM_HOST || "unset"}) must exactly match STAGING_BASE_URL host (${parsed.hostname}).`
    );
  }
  return parsed.origin;
}

const BASE_URL = resolveValidatedStagingBaseUrl();

async function safeFetch(path, init = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return res;
}

function authHeaders(extra = {}) {
  return {
    ...(SESSION_COOKIE ? { Cookie: SESSION_COOKIE } : {}),
    ...extra,
  };
}

// ============================================================================
// GROUP 1: PUBLIC UNAUTHENTICATED SMOKE TESTS
// ============================================================================

test("[Public Smoke] Public routes, metadata, robots, sitemap, manifest, and 404", {
  skip: !BASE_URL,
}, async () => {
  for (const path of ["/", "/docs", "/privacy", "/terms", "/manifest.webmanifest", "/opengraph-image"]) {
    const res = await safeFetch(path, { redirect: "manual" });
    assert.equal(res.status, 200, `Expected 200 on ${path}, got ${res.status}`);
  }

  const robots = await safeFetch("/robots.txt");
  assert.equal(robots.status, 200);
  const robotsText = await robots.text();
  assert.ok(robotsText.includes("Disallow: /dashboard"));
  assert.ok(!robotsText.includes("https://wakeup.sh"));

  const sitemap = await safeFetch("/sitemap.xml");
  assert.equal(sitemap.status, 200);
  const sitemapXml = await sitemap.text();
  assert.ok(!sitemapXml.includes("/dashboard"));
  assert.ok(!sitemapXml.includes("https://wakeup.sh"));

  const notFound = await safeFetch(`/nonexistent-staging-${RUN_ID}`, { redirect: "manual" });
  assert.equal(notFound.status, 404, `Expected 404 for unknown route, got ${notFound.status}`);
});

test("[Public Smoke] Protected routes, private APIs, and Google OAuth PKCE initiation", {
  skip: !BASE_URL,
}, async () => {
  const dash = await safeFetch("/dashboard", { redirect: "manual" });
  assert.ok(dash.status === 302 || dash.status === 307, `Expected redirect on /dashboard, got ${dash.status}`);
  assert.ok((dash.headers.get("location") || "").includes("next=%2Fdashboard"));

  const pair = await safeFetch("/pair?code=TEST", { redirect: "manual" });
  assert.ok(pair.status === 302 || pair.status === 307, `Expected redirect on /pair, got ${pair.status}`);

  for (const endpoint of ["/api/tasks", "/api/projects", "/api/notes", "/api/capture/telegram/link"]) {
    const method = endpoint.endsWith("/link") ? "POST" : "GET";
    const res = await safeFetch(endpoint, { method });
    assert.equal(res.status, 401, `Expected 401 on ${endpoint}, got ${res.status}`);
  }

  // Verify real Google OAuth sign-in initiation (CSRF token + POST /api/auth/signin/google -> accounts.google.com)
  const csrfRes = await safeFetch("/api/auth/csrf");
  assert.equal(csrfRes.status, 200, `Expected 200 on /api/auth/csrf, got ${csrfRes.status}`);
  const csrfJson = await csrfRes.json();
  assert.ok(csrfJson.csrfToken, "Missing NextAuth CSRF token");
  const csrfCookies = csrfRes.headers.getSetCookie?.() ?? [];

  const signinRes = await safeFetch("/api/auth/signin/google", {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...(csrfCookies.length > 0 ? { Cookie: csrfCookies.map((c) => c.split(";")[0]).join("; ") } : {}),
    },
    body: new URLSearchParams({
      csrfToken: csrfJson.csrfToken,
      callbackUrl: `${BASE_URL}/dashboard`,
    }),
  });
  assert.ok(signinRes.status === 302 || signinRes.status === 303, `OAuth signin expected 302/303, got ${signinRes.status}`);
  const oauthLocation = signinRes.headers.get("location") || "";
  assert.ok(
    oauthLocation.startsWith("https://accounts.google.com/o/oauth2/"),
    `Expected Google OAuth redirect, got ${oauthLocation.slice(0, 60)}`
  );
  assert.ok(oauthLocation.includes("code_challenge="), "Expected PKCE code_challenge on OAuth redirect");
});

// ============================================================================
// GROUP 2: AUTHENTICATED API & WORKSPACE TESTS
// ============================================================================

test("[Authenticated API] Project, Task, and Note CRUD with ownership & unique cleanup", {
  skip: !BASE_URL || !SESSION_COOKIE,
}, async () => {
  const bootRes = await safeFetch("/api/bootstrap", { headers: authHeaders() });
  assert.equal(bootRes.status, 200, `Bootstrap failed (${bootRes.status})`);
  const boot = await bootRes.json();
  assert.ok(boot.userId, "Authenticated bootstrap must return userId");
  assert.equal(boot.aiMode, "none", "Staging test user must default to No-AI mode");

  let projectId = null;
  let taskId = null;
  let noteId = null;

  try {
    const projRes = await safeFetch("/api/projects", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        name: `Staging Smoke ${RUN_ID}`,
        description: "Isolated staging acceptance probe",
        phase: "in_development",
      }),
    });
    assert.equal(projRes.status, 200, `Create project failed (${projRes.status})`);
    const project = await projRes.json();
    assert.ok(project.id);
    assert.equal(project.userId, boot.userId, "Created project must belong to authenticated test user");
    projectId = project.id;

    const taskRes = await safeFetch("/api/tasks", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        title: `Staging Task ${RUN_ID}`,
        priority: "medium",
        projectId,
      }),
    });
    assert.equal(taskRes.status, 200, `Create task failed (${taskRes.status})`);
    const task = await taskRes.json();
    assert.equal(task.userId, boot.userId);
    taskId = task.id;

    const patchRes = await safeFetch("/api/tasks", {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ id: taskId, completed: true }),
    });
    assert.equal(patchRes.status, 200, `Update task failed (${patchRes.status})`);
    const updatedTask = await patchRes.json();
    assert.equal(updatedTask.completed, true);

    const noteRes = await safeFetch("/api/notes", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ content: `Staging Note ${RUN_ID}`, projectId }),
    });
    assert.equal(noteRes.status, 200, `Create note failed (${noteRes.status})`);
    const note = await noteRes.json();
    noteId = note.id;
  } finally {
    if (noteId) {
      const delNote = await safeFetch(`/api/notes?id=${encodeURIComponent(noteId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      assert.ok(delNote.status === 200 || delNote.status === 404);
    }
    if (taskId) {
      const delTask = await safeFetch(`/api/tasks?id=${encodeURIComponent(taskId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      assert.ok(delTask.status === 200 || delTask.status === 404);
    }
    if (projectId) {
      const delProj = await safeFetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      assert.ok(delProj.status === 200 || delProj.status === 404);
    }
  }
});

test("[Authenticated API] No-AI mode returns deterministic fallback without calling external AI", {
  skip: !BASE_URL || !SESSION_COOKIE,
}, async () => {
  const res = await safeFetch("/api/projects/generate-context", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      scanned: {
        name: `noai-probe-${RUN_ID}`,
        description: "Deterministic check",
        tags: ["nextjs", "typescript"],
        rootFiles: [{ name: "package.json", isDirectory: false }],
      },
    }),
  });
  assert.equal(res.status, 200, `Expected 200 deterministic context, got ${res.status}`);
  const data = await res.json();
  assert.equal(data.source, "deterministic");
  assert.ok(typeof data.claudeMd === "string" && data.claudeMd.length > 0);
});

// ============================================================================
// GROUP 3: EXTERNAL INTEGRATION TESTS (TELEGRAM & VERCEL BLOB)
// ============================================================================

test("[External Integration] Telegram one-time link issuance & isolated webhook rejection", {
  skip: !BASE_URL || !SESSION_COOKIE,
}, async () => {
  const unauthWebhook = await safeFetch("/api/capture/telegram", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: { chat: { id: 1 }, text: "/status" } }),
  });
  assert.equal(unauthWebhook.status, 401);

  const linkRes = await safeFetch("/api/capture/telegram/link", {
    method: "POST",
    headers: authHeaders(),
  });
  assert.equal(linkRes.status, 200, `Link generation failed (${linkRes.status})`);
  const linkData = await linkRes.json();
  assert.ok(linkData.code.startsWith("WAKEUP-LK-"));

  // Only send a webhook message when an explicit isolated test chat ID is configured
  if (TELEGRAM_SECRET && TELEGRAM_TEST_CHAT_ID) {
    const badCodeRes = await safeFetch("/api/capture/telegram", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": TELEGRAM_SECRET,
      },
      body: JSON.stringify({
        message: {
          chat: { id: Number(TELEGRAM_TEST_CHAT_ID) },
          text: `WAKEUP-LK-invalid-${RUN_ID}`,
        },
      }),
    });
    assert.equal(badCodeRes.status, 200);
  }
});

test("[External Integration] Media upload rejects XSS SVG and exercises Blob upload + delete", {
  skip: !BASE_URL || !SESSION_COOKIE,
}, async () => {
  const projRes = await safeFetch("/api/projects", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ name: `Staging Media ${RUN_ID}` }),
  });
  assert.equal(projRes.status, 200);
  const project = await projRes.json();

  let uploadedMediaId = null;
  try {
    // 1. SVG disguised as PNG must be rejected (400 or 503 if Blob unconfigured)
    const badForm = new FormData();
    badForm.append(
      "files",
      new Blob(["<svg onload=alert(1)></svg>"], { type: "image/png" }),
      "xss.png"
    );
    const badUpload = await safeFetch(`/api/projects/${encodeURIComponent(project.id)}/media`, {
      method: "POST",
      headers: authHeaders(),
      body: badForm,
    });
    assert.ok(badUpload.status === 400 || badUpload.status === 503, `Unexpected status ${badUpload.status}`);

    // 2. Valid 1x1 PNG upload + cleanup if Blob is configured
    const tinyPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
      0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
      0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
      0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
      0x42, 0x60, 0x82,
    ]);
    const okForm = new FormData();
    okForm.append("files", new Blob([tinyPng], { type: "image/png" }), `probe-${RUN_ID}.png`);
    const okUpload = await safeFetch(`/api/projects/${encodeURIComponent(project.id)}/media`, {
      method: "POST",
      headers: authHeaders(),
      body: okForm,
    });
    if (okUpload.status === 200) {
      const media = await okUpload.json();
      assert.ok(media.id && typeof media.url === "string" && media.url.startsWith("https://"));
      uploadedMediaId = media.id;
    } else {
      assert.equal(okUpload.status, 503, `Expected 200 or 503 when Blob unconfigured, got ${okUpload.status}`);
    }
  } finally {
    if (uploadedMediaId) {
      await safeFetch(
        `/api/projects/${encodeURIComponent(project.id)}/media?mediaId=${encodeURIComponent(uploadedMediaId)}`,
        { method: "DELETE", headers: authHeaders() }
      );
    }
    await safeFetch(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
  }
});

// ============================================================================
// GROUP 4: WINDOWS COMPANION ACCEPTANCE (EXTERNAL / CI ONLY)
// ============================================================================

test("[Windows Companion] Tauri NSIS installer & DPAPI pairing acceptance", {
  skip: "Requires Windows host with Rust/Cargo & staging Machine Gateway (.github/workflows/build-companion.yml)",
}, () => {});
