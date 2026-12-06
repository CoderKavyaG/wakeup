#!/usr/bin/env node
/**
 * Real Authenticated Mobile Companion Acceptance Suite
 *
 * Tests the live mobile experience at /dashboard against real APIs & local PostgreSQL
 * using the isolated local test identity (.env.local). Refuses to run against Neon/prod DB.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import dotenv from "dotenv";

const require = createRequire(path.join(process.cwd(), "package.json"));
const { chromium } = require("playwright-core");

const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true });
}
dotenv.config({ override: false });

const BASE_URL = process.env.MOBILE_TEST_BASE_URL || "http://localhost:3000";
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const TEST_EMAIL = process.env.WAKEUP_TEST_USER_EMAIL?.trim().toLowerCase();
const TEST_PASSWORD = process.env.WAKEUP_TEST_USER_PASSWORD;
const DB_URL = process.env.DATABASE_URL?.trim();

assert.ok(TEST_EMAIL, "WAKEUP_TEST_USER_EMAIL must be set in .env.local");
assert.ok(TEST_PASSWORD, "WAKEUP_TEST_USER_PASSWORD must be set in .env.local");
assert.ok(DB_URL, "DATABASE_URL must be set in .env.local");
const parsedDb = new URL(DB_URL);
assert.ok(
  parsedDb.hostname === "127.0.0.1" || parsedDb.hostname === "localhost",
  `Refusing to run against non-local DB host: ${parsedDb.hostname}`
);

const OUT_DIR = process.env.MOBILE_QA_OUT_DIR || "";
if (OUT_DIR) fs.mkdirSync(OUT_DIR, { recursive: true });

const RUN_TAG = `MCTEST_${Date.now()}`;
const createdIds = { tasks: [], notes: [], ideas: [], projects: [] };

async function snap(page, name, fullPage = false) {
  if (!OUT_DIR) return;
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage });
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  let ignoreMockedFailureConsole = false;
  const consoleErrors = [];
  const failedRequests = [];

  // 1. Unauthenticated /dashboard redirect on mobile
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await ctx.newPage();
    await p.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(400);
    assert.ok(!p.url().endsWith("/dashboard"), `Unauthenticated user stayed on ${p.url()}`);
    await ctx.close();
  }

  // 2. Authenticated Mobile Session (390x844)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error" && !ignoreMockedFailureConsole) consoleErrors.push(m.text());
  });
  page.on("requestfailed", (req) => {
    const err = req.failure()?.errorText || "";
    if (!err.includes("ERR_ABORTED")) {
      failedRequests.push(`${req.method()} ${req.url()} :: ${err}`);
    }
  });

  await page.goto(`${BASE_URL}/dev-test-login`, { waitUntil: "networkidle" });
  await page.locator("#test-email").fill(TEST_EMAIL);
  await page.locator('input[type="password"]').fill(TEST_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/dashboard**", { timeout: 20000 });

  // Clean up any leftover MCTEST_ records from interrupted runs before testing
  try {
    const [pR, tR, nR, iR] = await Promise.all([
      page.request.get(`${BASE_URL}/api/projects`),
      page.request.get(`${BASE_URL}/api/tasks`),
      page.request.get(`${BASE_URL}/api/notes`),
      page.request.get(`${BASE_URL}/api/ideas`),
    ]);
    if (tR.ok()) for (const t of await tR.json()) if (typeof t.title === "string" && t.title.startsWith("MCTEST_")) await page.request.delete(`${BASE_URL}/api/tasks?id=${encodeURIComponent(t.id)}`);
    if (nR.ok()) for (const n of await nR.json()) if (typeof n.content === "string" && n.content.startsWith("MCTEST_")) await page.request.delete(`${BASE_URL}/api/notes?id=${encodeURIComponent(n.id)}`);
    if (iR.ok()) {
      const ij = await iR.json();
      const ia = Array.isArray(ij) ? ij : Array.isArray(ij?.ideas) ? ij.ideas : [];
      for (const i of ia) if (typeof i.content === "string" && i.content.startsWith("MCTEST_")) await page.request.delete(`${BASE_URL}/api/ideas?ideaId=${encodeURIComponent(i.id)}`);
    }
    if (pR.ok()) for (const p of await pR.json()) if (typeof p.name === "string" && p.name.startsWith("MCTEST_")) await page.request.delete(`${BASE_URL}/api/projects?id=${encodeURIComponent(p.id)}`);
    await page.reload({ waitUntil: "networkidle" });
  } catch {}
  await page.waitForSelector('nav[aria-label="Mobile workspace navigation"]', { timeout: 15000 });
  // Wait for bootstrap hydration
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Loading workspace"]'),
    { timeout: 15000 }
  );
  await page.waitForTimeout(400);

  // Clean Home snapshot
  await snap(page, "after-home-390x844", true);

  // 3. Test 5-tab navigation & Back button history
  const nav = page.getByRole("navigation", { name: "Mobile workspace navigation" });
  for (const dest of ["Focus", "Projects", "Capture", "Machine"]) {
    await nav.getByRole("button", { name: dest }).click();
    await page.waitForTimeout(300);
  }
  await page.waitForSelector('section[aria-label="Paired Machine Status (Read-Only)"]', { timeout: 8000 });
  await page.waitForFunction(
    () => !document.querySelector('section[aria-label="Paired Machine Status (Read-Only)"] .animate-pulse'),
    { timeout: 10000 }
  );
  await snap(page, "after-machine-390x844", false);

  // Browser back should return to Capture without leaving /dashboard
  await page.goBack();
  await page.waitForTimeout(250);
  assert.ok(page.url().includes("/dashboard"), "Browser back left /dashboard");
  assert.equal(await page.locator("#mobile-capture-textarea").isVisible(), true, "Back did not return to Capture");

  // 4. Projects creation, detail sheet, edit metadata & note/idea persistence
  await nav.getByRole("button", { name: "Projects" }).click();
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /^New$/i }).click();

  const projName = `${RUN_TAG} Project`;
  const [projCreateRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/projects") && r.request().method() === "POST"),
    (async () => {
      await page.getByLabel("Project name").fill(projName);
      await page.getByLabel("Project summary").fill("Initial mobile summary");
      await page.getByRole("button", { name: "Create Project" }).click();
    })(),
  ]);
  assert.ok(projCreateRes.ok(), `Expected 2xx from POST /api/projects, got ${projCreateRes.status()}`);
  const createdProj = await projCreateRes.json();
  createdIds.projects.push(createdProj.id);

  await page.waitForTimeout(250);
  await snap(page, "after-projects-390x844", false);

  // Open detail sheet & edit summary
  await page.getByRole("button", { name: new RegExp(projName) }).click();
  const detailDialog = page.getByRole("dialog", { name: `${projName} project details` });
  await detailDialog.waitFor({ state: "visible" });
  await detailDialog.getByRole("button", { name: "Edit project details" }).click();
  await detailDialog.locator("#proj-edit-desc").fill("Edited mobile summary persisted");
  const [projPatchRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "PATCH"),
    detailDialog.getByRole("button", { name: "Save project details" }).click(),
  ]);
  assert.ok(projPatchRes.ok(), `Expected 2xx from PATCH /api/projects, got ${projPatchRes.status()}`);

  // Add project note & idea inside detail sheet
  const projNoteText = `${RUN_TAG} project note`;
  const [noteRes] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/api/notes") && r.request().method() === "POST"),
    (async () => {
      await detailDialog.getByLabel(`Save a note for ${projName}`).fill(projNoteText);
      await detailDialog.getByRole("button", { name: "Add project note" }).click();
    })(),
  ]);
  assert.ok(noteRes.ok(), `Expected 2xx from POST /api/notes, got ${noteRes.status()}`);
  const savedNote = await noteRes.json();
  createdIds.notes.push(savedNote.id);

  await snap(page, "after-project-detail-390x844", false);
  await detailDialog.getByRole("button", { name: "Projects" }).click();
  await detailDialog.waitFor({ state: "hidden" });

  // 5. Focus task creation, edit, completion toggle & persistence
  await nav.getByRole("button", { name: "Focus" }).click();
  await page.waitForTimeout(200);
  const taskTitle = `${RUN_TAG} Focus Task`;
  const [taskCreateRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/tasks") && r.request().method() === "POST"),
    (async () => {
      await page.getByLabel("Add task").fill(taskTitle);
      await page.getByRole("button", { name: /^Add$/i }).click();
    })(),
  ]);
  assert.ok(taskCreateRes.ok(), `Expected 2xx from POST /api/tasks, got ${taskCreateRes.status()}`);
  const savedTask = await taskCreateRes.json();
  createdIds.tasks.push(savedTask.id);
  await snap(page, "after-focus-390x844", false);

  // Toggle task complete
  const [taskPatchRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/tasks") && r.request().method() === "PATCH"),
    page.getByRole("button", { name: `Toggle task "${taskTitle}"` }).click(),
  ]);
  assert.ok(taskPatchRes.ok(), `Expected 2xx from PATCH /api/tasks, got ${taskPatchRes.status()}`);

  // 6. Dedicated Capture (Idea) -> persisted & routed cleanly
  await nav.getByRole("button", { name: "Capture" }).click();
  await page.waitForTimeout(200);
  const ideaText = `${RUN_TAG} Capture Idea`;
  await page.getByRole("button", { name: "idea", exact: true }).click();
  await page.locator("#mobile-capture-textarea").fill(ideaText);
  await page.waitForTimeout(250);
  await snap(page, "after-capture-390x844", false);

  const [ideaCreateRes] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/ideas") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Save idea" }).click(),
  ]);
  assert.ok(ideaCreateRes.ok(), `Expected 2xx from POST /api/ideas, got ${ideaCreateRes.status()}`);
  const savedIdea = await ideaCreateRes.json();
  createdIds.ideas.push(savedIdea.id);
  await page.getByRole("button", { name: /View Ideas/i }).click();
  await page.waitForSelector(`text=${ideaText}`, { timeout: 5000 });

  // 7. Reload persistence check + Desktop parity (1280x800)
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Loading workspace"]'),
    { timeout: 15000 }
  );
  await nav.getByRole("button", { name: "Projects" }).click();
  assert.equal(
    await page.getByRole("button", { name: new RegExp(projName) }).isVisible(),
    true,
    "Created project did not persist across reload"
  );
  assert.equal(
    await page.getByRole("button", { name: new RegExp(projName) }).getByText("Edited mobile summary persisted").isVisible(),
    true,
    "Edited project summary did not persist across reload"
  );

  // Check API failure rollback + preserved input in Capture
  ignoreMockedFailureConsole = true;
  await page.route("**/api/notes", (route) => {
    if (route.request().method() === "POST") {
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "DB down" }) });
    }
    return route.continue();
  });
  await nav.getByRole("button", { name: "Capture" }).click();
  await page.getByRole("button", { name: "note", exact: true }).click();
  await page.locator("#mobile-capture-textarea").fill("Unsaved note preserved on failure");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.waitForSelector('[role="alert"]', { timeout: 5000 });
  assert.equal(
    await page.locator("#mobile-capture-textarea").inputValue(),
    "Unsaved note preserved on failure",
    "Capture input was lost on recoverable API failure"
  );
  await page.unroute("**/api/notes");
  ignoreMockedFailureConsole = false;

  // 8. Multi-viewport responsive check (360x800, 375x812, 390x844, 393x852, 430x932, 768x1024, 844x390 landscape)
  const viewportResults = {};
  for (const vp of [
    { name: "360x800", width: 360, height: 800, expectMobile: true },
    { name: "375x812", width: 375, height: 812, expectMobile: true },
    { name: "390x844", width: 390, height: 844, expectMobile: true },
    { name: "393x852", width: 393, height: 852, expectMobile: true },
    { name: "430x932", width: 430, height: 932, expectMobile: true },
    { name: "768x1024", width: 768, height: 1024, expectMobile: false },
    { name: "844x390-landscape", width: 844, height: 390, expectMobile: false },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
    const hasMobileNav = await page.locator('nav[aria-label="Mobile workspace navigation"]').isVisible();
    assert.equal(overflow, 0, `Horizontal overflow on ${vp.name}: ${overflow}px`);
    assert.equal(hasMobileNav, vp.expectMobile, `Unexpected shell mode at ${vp.name}`);
    viewportResults[vp.name] = { overflow, mobileShell: hasMobileNav };
  }

  // Desktop 1280x800 sees same persisted data
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  const desktopSeesProject = await page.getByText(projName).first().isVisible();
  assert.equal(desktopSeesProject, true, "Desktop workspace did not show mobile-created project");

  // 9. Session expiry handling (mock 401 on bootstrap in isolated context)
  {
    const errCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    // Copy session cookies first so SSR / middleware passes, then intercept /api/bootstrap with 401
    const cookies = await ctx.cookies();
    await errCtx.addCookies(cookies);
    const errPage = await errCtx.newPage();
    await errPage.route("**/api/bootstrap", (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "Unauthorized" }) })
    );
    await errPage.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
    const sessionAlert = errPage.locator('[role="alert"]').filter({ hasText: /Session expired/i });
    await sessionAlert.waitFor({ state: "visible", timeout: 10000 });
    const alertText = await sessionAlert.textContent();
    assert.ok(alertText?.includes("Session expired"), `Unexpected 401 alert text: ${alertText}`);
    await errCtx.close();
  }

  // 10. Cleanup ONLY exact synthetic test records created in this run (or leftover MCTEST_ items)
  try {
    const [projRes, taskRes, noteRes, ideaRes] = await Promise.all([
      page.request.get(`${BASE_URL}/api/projects`),
      page.request.get(`${BASE_URL}/api/tasks`),
      page.request.get(`${BASE_URL}/api/notes`),
      page.request.get(`${BASE_URL}/api/ideas`),
    ]);
    if (projRes.ok()) {
      for (const p of await projRes.json()) {
        if (typeof p.name === "string" && p.name.startsWith("MCTEST_") && !createdIds.projects.includes(p.id)) {
          createdIds.projects.push(p.id);
        }
      }
    }
    if (taskRes.ok()) {
      for (const t of await taskRes.json()) {
        if (typeof t.title === "string" && t.title.startsWith("MCTEST_") && !createdIds.tasks.includes(t.id)) {
          createdIds.tasks.push(t.id);
        }
      }
    }
    if (noteRes.ok()) {
      for (const n of await noteRes.json()) {
        if (typeof n.content === "string" && n.content.startsWith("MCTEST_") && !createdIds.notes.includes(n.id)) {
          createdIds.notes.push(n.id);
        }
      }
    }
    if (ideaRes.ok()) {
      const ideasJson = await ideaRes.json();
      const ideaArr = Array.isArray(ideasJson) ? ideasJson : Array.isArray(ideasJson?.ideas) ? ideasJson.ideas : [];
      for (const i of ideaArr) {
        if (typeof i.content === "string" && i.content.startsWith("MCTEST_") && !createdIds.ideas.includes(i.id)) {
          createdIds.ideas.push(i.id);
        }
      }
    }
  } catch {}
  for (const tid of createdIds.tasks) {
    await page.request.delete(`${BASE_URL}/api/tasks?id=${encodeURIComponent(tid)}`);
  }
  for (const nid of createdIds.notes) {
    await page.request.delete(`${BASE_URL}/api/notes?id=${encodeURIComponent(nid)}`);
  }
  for (const iid of createdIds.ideas) {
    await page.request.delete(`${BASE_URL}/api/ideas?ideaId=${encodeURIComponent(iid)}`);
  }
  for (const pid of createdIds.projects) {
    await page.request.delete(`${BASE_URL}/api/projects?id=${encodeURIComponent(pid)}`);
  }

  await ctx.close();
  await browser.close();

  assert.equal(consoleErrors.length, 0, `Browser console errors: ${consoleErrors.join(" | ")}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join(" | ")}`);

  console.log(
    JSON.stringify(
      {
        ok: true,
        runTag: RUN_TAG,
        cleaned: createdIds,
        desktopSeesProject,
        viewportResults,
        consoleErrorCount: consoleErrors.length,
        failedRequestCount: failedRequests.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
