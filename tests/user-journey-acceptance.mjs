#!/usr/bin/env node
/**
 * Repeatable End-to-End New-User Signup & Workspace Journey Acceptance Test
 *
 * Runs against an isolated local Next.js dev server + local PostgreSQL test DB.
 * Refuses to run against production or Neon.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import dotenv from "dotenv";
import pg from "pg";

const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true });
}
dotenv.config({ override: false });

const PORT = 3198;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TEST_EMAIL = process.env.WAKEUP_TEST_USER_EMAIL?.trim().toLowerCase();
const TEST_PASSWORD = process.env.WAKEUP_TEST_USER_PASSWORD;
const DB_URL = process.env.DATABASE_URL?.trim();

assert.ok(TEST_EMAIL, "WAKEUP_TEST_USER_EMAIL must be set in .env.local");
assert.ok(TEST_PASSWORD, "WAKEUP_TEST_USER_PASSWORD must be set in .env.local");
assert.ok(DB_URL, "DATABASE_URL must be set in .env.local");

const parsedDb = new URL(DB_URL);
assert.ok(
  parsedDb.hostname === "127.0.0.1" || parsedDb.hostname === "localhost",
  `Refusing to run journey test against non-local DB host: ${parsedDb.hostname}`
);

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  updateFromHeaders(headers) {
    const setCookies =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : [];
    for (const raw of setCookies) {
      const [pair] = raw.split(";");
      const eqIdx = pair.indexOf("=");
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const val = pair.slice(eqIdx + 1).trim();
        if (!val) {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, val);
        }
      }
    }
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

async function fetchWithJar(jar, urlPath, options = {}) {
  const headers = new Headers(options.headers || {});
  const cookieHeader = jar.header();
  if (cookieHeader) {
    headers.set("cookie", cookieHeader);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${BASE_URL}${urlPath}`, {
      ...options,
      headers,
      redirect: options.redirect || "manual",
      signal: controller.signal,
    });
    jar.updateFromHeaders(res.headers);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForServerReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE_URL}/robots.txt`);
      if (res.status === 200) return;
    } catch {
      // waiting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Local Next.js dev server did not become ready in time");
}

async function signInLocalTest(jar, email, password) {
  const csrfRes = await fetchWithJar(jar, "/api/auth/csrf");
  assert.equal(csrfRes.status, 200);
  const { csrfToken } = await csrfRes.json();
  assert.ok(csrfToken);

  const body = new URLSearchParams({
    csrfToken,
    email,
    password,
    callbackUrl: `${BASE_URL}/dashboard`,
    json: "true",
  });

  const res = await fetchWithJar(jar, "/api/auth/callback/local-test", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  return res;
}

async function run() {
  // 1. Reset test user to brand-new clean state
  execFileSync("node", ["scripts/reset-test-user.mjs", "--confirm"], {
    stdio: "inherit",
  });

  const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");
  const server = spawn(
    process.execPath,
    [nextBin, "dev", "-p", String(PORT)],
    {
      env: { ...process.env, NODE_ENV: "development" },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  server.stderr.on("data", (chunk) => {
    const msg = chunk.toString().trim();
    if (msg && msg.toLowerCase().includes("error")) {
      console.error("[next-dev]", msg);
    }
  });

  try {
    await waitForServerReady();
    const jar = new CookieJar();

    // 2. Unauthenticated checks
    const unauthDash = await fetchWithJar(jar, "/dashboard");
    assert.ok(unauthDash.status === 302 || unauthDash.status === 307);
    assert.ok(
      unauthDash.headers.get("location")?.includes("/?next=%2Fdashboard")
    );

    const unauthBootstrap = await fetchWithJar(jar, "/api/bootstrap");
    assert.equal(unauthBootstrap.status, 401);

    const devLoginPage = await fetchWithJar(jar, "/dev-test-login");
    assert.equal(devLoginPage.status, 200);

    // 3. Invalid credentials fail cleanly
    const badLogin = await signInLocalTest(jar, TEST_EMAIL, "wrong-password-123");
    const badBootstrap = await fetchWithJar(jar, "/api/bootstrap");
    assert.equal(badBootstrap.status, 401);
    assert.ok(badLogin.status === 200 || badLogin.status === 302 || badLogin.status === 401);

    // 4. Sign in as test user
    const goodJar = new CookieJar();
    await signInLocalTest(goodJar, TEST_EMAIL, TEST_PASSWORD);

    const bootstrap1Res = await fetchWithJar(goodJar, "/api/bootstrap");
    assert.equal(bootstrap1Res.status, 200);
    const bootstrap1 = await bootstrap1Res.json();
    assert.equal(bootstrap1.projects.length, 0);
    assert.equal(bootstrap1.tasks.length, 0);
    assert.equal(bootstrap1.notes.length, 0);

    // Verify default AI mode = "none" and optional integrations absent
    assert.equal(bootstrap1.ai?.mode, "none");
    assert.equal(bootstrap1.hasGithubToken, false);
    assert.equal(bootstrap1.vercel?.hasToken, false);
    const meRes = await fetchWithJar(goodJar, "/api/user/me");
    assert.equal(meRes.status, 200);
    const me = await meRes.json();
    assert.equal(me.hasGithubToken, false);

    // 5. Verify unpaired machine state
    const machinesRes = await fetchWithJar(goodJar, "/api/machines");
    assert.equal(machinesRes.status, 200);
    const machinesData = await machinesRes.json();
    assert.equal(Array.isArray(machinesData.machines), true);
    assert.equal(machinesData.machines.length, 0);

    // 6. Create project -> Open project -> Create task -> Capture note/idea
    const createProjRes = await fetchWithJar(goodJar, "/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Journey Test Project",
        description: "Created during repeatable journey test",
        status: "active",
      }),
    });
    assert.ok(createProjRes.status === 200 || createProjRes.status === 201);
    const createdProj = await createProjRes.json();
    const projectId = createdProj.project?.id || createdProj.id;
    assert.ok(projectId, "Project ID should be returned");

    const openProjRes = await fetchWithJar(goodJar, "/api/projects");
    assert.equal(openProjRes.status, 200);
    const projectsBody = await openProjRes.json();
    const projectList = projectsBody.projects || projectsBody;
    assert.ok(Array.isArray(projectList) && projectList.some((p) => p.id === projectId));

    const openIdeasRes = await fetchWithJar(goodJar, `/api/projects/${projectId}/ideas`);
    assert.equal(openIdeasRes.status, 200);

    const createTaskRes = await fetchWithJar(goodJar, "/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Journey Test Task",
        projectId,
        priority: "high",
      }),
    });
    assert.ok(createTaskRes.status === 200 || createTaskRes.status === 201);

    const createNoteRes = await fetchWithJar(goodJar, "/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: "Journey Test Idea Capture",
        projectId,
      }),
    });
    assert.ok(createNoteRes.status === 200 || createNoteRes.status === 201);

    // 7. Refresh & verify persisted state
    const bootstrap2Res = await fetchWithJar(goodJar, "/api/bootstrap");
    assert.equal(bootstrap2Res.status, 200);
    const bootstrap2 = await bootstrap2Res.json();
    assert.equal(bootstrap2.projects.length, 1);
    assert.equal(bootstrap2.tasks.length, 1);
    assert.equal(bootstrap2.notes.length, 1);

    // 8. Sign out -> verify unauthorized -> Sign in again -> verify persistence
    const csrfOutRes = await fetchWithJar(goodJar, "/api/auth/csrf");
    const { csrfToken: outCsrf } = await csrfOutRes.json();
    await fetchWithJar(goodJar, "/api/auth/signout", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrfToken: outCsrf, json: "true" }).toString(),
    });
    const afterOutRes = await fetchWithJar(goodJar, "/api/bootstrap");
    assert.equal(afterOutRes.status, 401);

    const reloginJar = new CookieJar();
    await signInLocalTest(reloginJar, TEST_EMAIL, TEST_PASSWORD);
    const bootstrap3Res = await fetchWithJar(reloginJar, "/api/bootstrap");
    assert.equal(bootstrap3Res.status, 200);
    const bootstrap3 = await bootstrap3Res.json();
    assert.equal(bootstrap3.projects.length, 1);

    // 9. Verify user isolation directly in isolated test DB
    const pgClient = new pg.Client({ connectionString: DB_URL });
    await pgClient.connect();
    const otherUserId = "test_isolation_user_2";
    await pgClient.query(
      `INSERT INTO "User" (id, email, name, role, "aiMode")
       VALUES ($1, 'isolation2@wakeup.test', 'Isolation User 2', 'user', 'none')
       ON CONFLICT (email) DO NOTHING`,
      [otherUserId]
    );
    const otherProjects = await pgClient.query(
      'SELECT id FROM "Project" WHERE "userId" = $1',
      [otherUserId]
    );
    assert.equal(otherProjects.rows.length, 0);
    await pgClient.query('DELETE FROM "User" WHERE id = $1', [otherUserId]);
    await pgClient.end();

    // 10. Final reset to clean state
    execFileSync("node", ["scripts/reset-test-user.mjs", "--confirm"], {
      stdio: "inherit",
    });

    console.log("JOURNEY_ACCEPTANCE_PASSED");
  } finally {
    if (process.platform === "win32") {
      try {
        execFileSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } catch {
        // ignore
      }
    } else {
      server.kill("SIGTERM");
    }
  }
}

run().catch((err) => {
  console.error("Journey test failed:", err);
  process.exit(1);
});
