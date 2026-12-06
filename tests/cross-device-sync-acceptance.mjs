#!/usr/bin/env node
/**
 * Cross-Device Sync Acceptance Suite (Desktop 1440x900 + Mobile 390x844)
 *
 * Uses TWO completely independent Playwright browser contexts (no shared cookies
 * or localStorage) signed into the same isolated local test user account.
 * Verifies real PostgreSQL persistence, focus/tab revalidation sync, and cache clearing.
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

const TAG = `SYNCTEST_${Date.now()}`;
const created = { projectId: null, taskId: null, ideaId: null, noteId: null };

async function signInContext(context, viewportLabel) {
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/dev-test-login`, { waitUntil: "networkidle" });
  await page.locator("#test-email").fill(TEST_EMAIL);
  await page.locator('input[type="password"]').fill(TEST_PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/dashboard**", { timeout: 20000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  console.log(`[auth] ${viewportLabel} signed in -> ${page.url()}`);
  return page;
}

async function triggerFocusSync(page) {
  // Wait > 5.2s so refreshIfStale(5000) triggers cleanly without hitting throttle
  await page.waitForTimeout(5200);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await page.waitForTimeout(800);
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });

  const consoleErrors = [];
  const attachErrorListener = (label, p) => {
    p.on("console", (m) => {
      if (m.type() === "error") {
        console.error(`[console.error][${label}]`, m.text());
        consoleErrors.push(`${label}: ${m.text()}`);
      }
    });
    p.on("pageerror", (err) => {
      console.error(`[pageerror][${label}]`, err.message);
      consoleErrors.push(`${label} pageerror: ${err.message}`);
    });
  };

  try {
    const desktop = await signInContext(desktopCtx, "Desktop");
    const mobile = await signInContext(mobileCtx, "Mobile");
    attachErrorListener("Desktop", desktop);
    attachErrorListener("Mobile", mobile);

    // Clean up any leftover SYNCTEST_ records from interrupted runs
    await desktop.evaluate(async () => {
      const [pR, tR, nR, iR] = await Promise.all([
        fetch("/api/projects"),
        fetch("/api/tasks"),
        fetch("/api/notes"),
        fetch("/api/ideas"),
      ]);
      if (tR.ok) for (const t of await tR.json()) if (typeof t.title === "string" && t.title.startsWith("SYNCTEST_")) await fetch(`/api/tasks?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
      if (nR.ok) for (const n of await nR.json()) if (typeof n.content === "string" && n.content.startsWith("SYNCTEST_")) await fetch(`/api/notes?id=${encodeURIComponent(n.id)}`, { method: "DELETE" });
      if (iR.ok) {
        const ij = await iR.json();
        const ia = Array.isArray(ij) ? ij : Array.isArray(ij?.ideas) ? ij.ideas : [];
        for (const i of ia) if (typeof i.content === "string" && i.content.startsWith("SYNCTEST_")) await fetch(`/api/ideas?ideaId=${encodeURIComponent(i.id)}`, { method: "DELETE" });
      }
      if (pR.ok) for (const p of await pR.json()) if (typeof p.name === "string" && p.name.startsWith("SYNCTEST_")) await fetch(`/api/projects?id=${encodeURIComponent(p.id)}`, { method: "DELETE" });
    });

    // 1. Verify both sessions share the exact same user.id
    const desktopSession = await desktop.evaluate(() => fetch("/api/auth/session").then((r) => r.json()));
    const mobileSession = await mobile.evaluate(() => fetch("/api/auth/session").then((r) => r.json()));
    assert.ok(desktopSession?.user?.id, "Desktop session missing user.id");
    assert.equal(desktopSession.user.id, mobileSession?.user?.id, "Desktop and Mobile resolved to different user IDs!");
    console.log(`[pass] Same userId across contexts: ${desktopSession.user.id}`);

    // 2. Desktop creates a Project -> Mobile sees it on focus/tab sync
    const projName = `${TAG} Project`;
    const createdProj = await desktop.evaluate(async (name) => {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description: "Cross-device sync verification", status: "Active", phase: "Build" }),
      });
      return { ok: res.ok, data: await res.json() };
    }, projName);
    assert.ok(createdProj.ok && createdProj.data?.id, "Failed to create project on Desktop");
    created.projectId = createdProj.data.id;

    await triggerFocusSync(mobile);
    await mobile.getByRole("button", { name: "Projects", exact: true }).click();
    await mobile.waitForTimeout(400);
    await assert.doesNotReject(
      mobile.getByText(projName).first().waitFor({ state: "visible", timeout: 8000 }),
      "Mobile did not display Desktop-created project after focus sync"
    );
    console.log(`[pass] Desktop -> Mobile Project sync verified (${projName})`);

    // 3. Desktop creates a Task -> Mobile sees it in Focus tab
    const taskTitle = `${TAG} Task`;
    const createdTask = await desktop.evaluate(async ({ title, projectId }) => {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, projectId, today: true, priority: "high" }),
      });
      return { ok: res.ok, data: await res.json() };
    }, { title: taskTitle, projectId: created.projectId });
    assert.ok(createdTask.ok && createdTask.data?.id, "Failed to create task on Desktop");
    created.taskId = createdTask.data.id;

    await triggerFocusSync(mobile);
    await mobile.getByRole("button", { name: "Focus", exact: true }).click();
    await mobile.waitForTimeout(400);
    await assert.doesNotReject(
      mobile.getByText(taskTitle).first().waitFor({ state: "visible", timeout: 8000 }),
      "Mobile Focus did not display Desktop-created task"
    );
    console.log(`[pass] Desktop -> Mobile Task sync verified (${taskTitle})`);

    // 4. Mobile toggles the Task completed -> Desktop reflects completed state on focus sync
    const toggleRes = await mobile.evaluate(async (id) => {
      const res = await fetch(`/api/tasks`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, completed: true }),
      });
      return res.json();
    }, created.taskId);
    assert.equal(toggleRes.completed, true, "Mobile failed to mark task completed");

    await triggerFocusSync(desktop);
    const desktopBootAfterToggle = await desktop.evaluate(() => fetch("/api/bootstrap").then((r) => r.json()));
    const syncedTask = (desktopBootAfterToggle.tasks || []).find((t) => t.id === created.taskId);
    assert.equal(syncedTask?.completed, true, "Desktop did not see task marked completed by Mobile");
    console.log(`[pass] Mobile -> Desktop Task completion sync verified`);

    // 5. Mobile creates an Idea via Capture UI -> Desktop sees it after focus sync
    const ideaText = `${TAG} Mobile Idea`;
    await mobile.getByRole("button", { name: "Capture", exact: true }).click();
    await mobile.waitForTimeout(300);
    await mobile.getByRole("button", { name: "idea", exact: true }).click();
    await mobile.locator("#mobile-capture-textarea").fill(ideaText);
    await Promise.all([
      mobile.waitForResponse((r) => r.url().endsWith("/api/ideas") && r.request().method() === "POST"),
      mobile.getByRole("button", { name: "Save idea" }).click(),
    ]);
    await mobile.waitForTimeout(400);

    await triggerFocusSync(desktop);
    const desktopIdeasPayload = await desktop.evaluate(() => fetch("/api/ideas").then((r) => r.json()));
    const desktopIdeas = Array.isArray(desktopIdeasPayload)
      ? desktopIdeasPayload
      : Array.isArray(desktopIdeasPayload?.ideas)
        ? desktopIdeasPayload.ideas
        : [];
    const foundIdea = desktopIdeas.find((i) => i.content === ideaText);
    assert.ok(foundIdea?.id, "Desktop did not receive Mobile-captured Idea");
    created.ideaId = foundIdea.id;
    console.log(`[pass] Mobile -> Desktop Quick Capture Idea sync verified`);

    // 6. Mobile creates a Note linked to the Project -> Desktop sees it
    const noteContent = `${TAG} Synced from phone`;
    const createdNote = await mobile.evaluate(async ({ content, projectId }) => {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, projectId }),
      });
      return { ok: res.ok, data: await res.json() };
    }, { content: noteContent, projectId: created.projectId });
    assert.ok(createdNote.ok && createdNote.data?.id, "Failed to create note on Mobile");
    created.noteId = createdNote.data.id;

    await triggerFocusSync(desktop);
    const desktopBootNote = await desktop.evaluate(() => fetch("/api/bootstrap").then((r) => r.json()));
    assert.ok(
      (desktopBootNote.notes || []).some((n) => n.id === created.noteId && n.content === noteContent),
      "Desktop did not see Mobile-created Note"
    );
    console.log(`[pass] Mobile -> Desktop Note sync verified`);

    // 7. Mobile updates Project phase -> Desktop sees updated phase
    const projPatchOk = await mobile.evaluate(async (id) => {
      const res = await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phase: "Ship", status: "Shipped" }),
      });
      return res.ok;
    }, created.projectId);
    assert.ok(projPatchOk, "Project PATCH failed");

    await triggerFocusSync(desktop);
    const desktopBootProj = await desktop.evaluate(() => fetch("/api/bootstrap").then((r) => r.json()));
    const updatedProj = (desktopBootProj.projects || []).find((p) => p.id === created.projectId);
    assert.equal(updatedProj?.phase, "Ship", "Desktop did not see updated Project phase");
    assert.equal(updatedProj?.status, "Shipped", "Desktop did not see updated Project status");
    console.log(`[pass] Mobile -> Desktop Project metadata sync verified`);

    // 8. Verify Sign-Out clears wakeup_bootstrap_cache_v1 on Mobile
    await mobile.evaluate(() => {
      localStorage.setItem("wakeup_bootstrap_cache_v1", JSON.stringify({ cachedAt: Date.now() }));
    });
    await mobile.getByRole("button", { name: "Account and display options" }).click();
    await mobile.waitForTimeout(300);
    await Promise.all([
      mobile.waitForURL((u) => !u.pathname.startsWith("/dashboard"), { timeout: 15000 }),
      mobile.getByRole("button", { name: "Sign out", exact: true }).click(),
    ]);
    const cacheAfterSignOut = await mobile.evaluate(() => localStorage.getItem("wakeup_bootstrap_cache_v1"));
    assert.equal(cacheAfterSignOut, null, "wakeup_bootstrap_cache_v1 was NOT cleared on Sign Out!");
    console.log(`[pass] Sign Out cleared local bootstrap cache cleanly`);

    // 9. Cleanup synthetic records via Desktop
    if (created.noteId) await desktop.evaluate((id) => fetch(`/api/notes?id=${encodeURIComponent(id)}`, { method: "DELETE" }), created.noteId);
    if (created.taskId) await desktop.evaluate((id) => fetch(`/api/tasks?id=${encodeURIComponent(id)}`, { method: "DELETE" }), created.taskId);
    if (created.ideaId) await desktop.evaluate((id) => fetch(`/api/ideas?ideaId=${encodeURIComponent(id)}`, { method: "DELETE" }), created.ideaId);
    if (created.projectId) await desktop.evaluate((id) => fetch(`/api/projects?id=${encodeURIComponent(id)}`, { method: "DELETE" }), created.projectId);

    const afterCleanup = await desktop.evaluate(() => fetch("/api/bootstrap").then((r) => r.json()));
    assert.ok(!(afterCleanup.projects || []).some((p) => p.id === created.projectId), "Project cleanup failed");
    assert.ok(!(afterCleanup.tasks || []).some((t) => t.id === created.taskId), "Task cleanup failed");
    assert.ok(!(afterCleanup.notes || []).some((n) => n.id === created.noteId), "Note cleanup failed");
    assert.ok(!(afterCleanup.ideas || []).some((i) => i.id === created.ideaId), "Idea cleanup failed");
    console.log(`[pass] Synthetic test records cleaned up`);

    assert.equal(consoleErrors.length, 0, `Console errors observed:\n${consoleErrors.join("\n")}`);
    console.log("\nALL CROSS-DEVICE SYNC CHECKS PASSED (0 console errors)");
  } finally {
    await desktopCtx.close();
    await mobileCtx.close();
    await browser.close();
  }
}

main().catch((err) => {
  console.error("CROSS-DEVICE SYNC FAILED:", err);
  process.exit(1);
});
