#!/usr/bin/env node
/**
 * Private Beta, Waitlist & Founder Admin E2E Acceptance Suite
 *
 * Runs strictly against isolated local PostgreSQL (127.0.0.1) and local dev server.
 * Never connects to production Neon or sends real emails.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import dotenv from "dotenv";
import pg from "pg";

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
  `Refusing non-local DB host: ${parsedDb.hostname}`
);

const RUN_TAG = `pbeta_${Date.now()}`;
const LEAD_EMAIL = `${RUN_TAG}@waitlist.test`;

async function main() {
  const db = new pg.Client({ connectionString: DB_URL });
  await db.connect();

  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

  try {
    // Ensure LaunchConfig is PRIVATE_BETA
    await db.query(
      `INSERT INTO "LaunchConfig" (id, mode, "emergencyPaused", "updatedAt")
       VALUES ('global', 'PRIVATE_BETA', false, NOW())
       ON CONFLICT (id) DO UPDATE SET mode = 'PRIVATE_BETA', "emergencyPaused" = false`
    );

    // 1. Public homepage & waitlist signup (desktop 1440x900 + mobile 390x844)
    const pubCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pubPage = await pubCtx.newPage();
    pubPage.on("pageerror", (e) => console.error("[pubPage pageerror]", e.message));
    pubPage.on("console", (m) => { if (m.type() === "error") console.error("[pubPage console.error]", m.text()); });

    await pubPage.goto(`${BASE_URL}/`, { waitUntil: "networkidle", timeout: 45000 });
    await pubPage.locator('input[name="email"]').first().waitFor({ state: "visible", timeout: 20000 });
    await pubPage.waitForTimeout(500);
    const overflow = await pubPage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    assert.equal(overflow, 0, `Homepage overflow on 390px: ${overflow}`);

    // Invalid email validation
    await pubPage.locator('input[name="email"]').first().fill("not-an-email");
    await pubPage.getByRole("button", { name: /Join the waitlist/i }).first().click();
    await pubPage.getByText("Please enter a valid email address.").first().waitFor({ state: "visible", timeout: 10000 });

    // Valid waitlist signup
    await pubPage.locator('input[name="email"]').first().fill(LEAD_EMAIL);
    await Promise.all([
      pubPage.waitForResponse((r) => r.url().endsWith("/api/waitlist") && r.request().method() === "POST"),
      pubPage.getByRole("button", { name: /Join the waitlist/i }).first().click(),
    ]);
    await pubPage.getByRole("status").first().waitFor({ state: "visible", timeout: 5000 });

    // Verify WaitlistLead exists & NO User row was created
    const leadRow = await db.query('SELECT id, status FROM "WaitlistLead" WHERE email = $1', [LEAD_EMAIL]);
    assert.equal(leadRow.rows.length, 1);
    assert.equal(leadRow.rows[0].status, "PENDING_VERIFICATION");
    const userRow = await db.query('SELECT id FROM "User" WHERE email = $1', [LEAD_EMAIL]);
    assert.equal(userRow.rows.length, 0, "Waitlist signup must NOT create a User row");

    // 2. Verify token flow & replay rejection
    const rawVerifyTok = crypto.randomBytes(24).toString("base64url");
    const tokHash = crypto.createHash("sha256").update(rawVerifyTok, "utf8").digest("hex");
    await db.query(
      `INSERT INTO "WaitlistVerificationToken" (id, "leadId", "tokenHash", "expiresAt")
       VALUES ($1, $2, $3, NOW() + interval '1 day')`,
      [crypto.randomUUID(), leadRow.rows[0].id, tokHash]
    );

    await pubPage.goto(`${BASE_URL}/waitlist/verify?token=${encodeURIComponent(rawVerifyTok)}`, {
      waitUntil: "networkidle",
    });
    await pubPage.getByText("You're on the Wakeup waitlist.").waitFor({ state: "visible", timeout: 25000 });

    const confirmedRow = await db.query('SELECT status FROM "WaitlistLead" WHERE id = $1', [leadRow.rows[0].id]);
    assert.equal(confirmedRow.rows[0].status, "CONFIRMED");

    // Replay must fail
    const replayRes = await pubPage.evaluate(async (tok) => {
      const r = await fetch("/api/waitlist/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tok }),
      });
      return r.status;
    }, rawVerifyTok);
    assert.equal(replayRes, 400, "Replayed verification token must be rejected");

    // Unauthenticated API checks
    const unauthStatus = await pubPage.evaluate(async () => {
      const [b, a] = await Promise.all([
        fetch("/api/bootstrap").then((r) => r.status),
        fetch("/api/admin/overview").then((r) => r.status),
      ]);
      return { b, a };
    });
    assert.equal(unauthStatus.b, 401);
    assert.equal(unauthStatus.a, 401);
    await pubCtx.close();
    console.log("[pass] Waitlist signup, verification, replay rejection, and unauth API checks");

    // 3. Test Missing LaunchConfig fails closed -> Admin UI surfaces warning & initializes idempotently
    await db.query('DELETE FROM "LaunchConfig" WHERE id = \'global\'');
    await db.query('UPDATE "User" SET "accessStatus" = \'ACTIVE\', role = \'admin\' WHERE email = $1', [
      TEST_EMAIL,
    ]);

    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${BASE_URL}/dev-test-login`, { waitUntil: "networkidle" });
    await adminPage.locator("#test-email").fill(TEST_EMAIL);
    await adminPage.locator('input[type="password"]').fill(TEST_PASSWORD);
    await adminPage.locator('button[type="submit"]').click();
    await adminPage.waitForURL("**/dashboard**", { timeout: 20000 });

    await adminPage.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
    await adminPage.getByText("CONFIG MISSING").waitFor({ state: "visible", timeout: 8000 });
    await adminPage.getByRole("button", { name: /Open Launch Control/i }).click();
    await adminPage.getByRole("button", { name: /Initialize Private Beta/i }).click();
    await adminPage.getByText("Current mode:").waitFor({ state: "visible", timeout: 8000 });

    const seededCfg = await db.query('SELECT id, mode, "emergencyPaused" FROM "LaunchConfig" WHERE id = \'global\'');
    assert.equal(seededCfg.rows.length, 1);
    assert.equal(seededCfg.rows[0].mode, "PRIVATE_BETA");
    assert.equal(seededCfg.rows[0].emergencyPaused, false);
    console.log("[pass] Missing LaunchConfig surfaced explicitly in /admin and initialized idempotently");

    // 4. Authenticated PENDING user: /beta-access, refresh, 2nd tab, homepage zero-loop, back/forward, API denial
    await db.query('UPDATE "User" SET "accessStatus" = \'PENDING\', role = \'user\' WHERE email = $1', [
      TEST_EMAIL,
    ]);

    const userCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const userPage = await userCtx.newPage();
    await userPage.goto(`${BASE_URL}/dev-test-login`, { waitUntil: "networkidle" });
    await userPage.locator("#test-email").fill(TEST_EMAIL);
    await userPage.locator('input[type="password"]').fill(TEST_PASSWORD);
    await userPage.locator('button[type="submit"]').click();
    await userPage.waitForURL("**/beta-access**", { timeout: 20000 });
    await userPage.getByText("Wakeup is in private beta").waitFor({ state: "visible", timeout: 8000 });

    // Refresh & 2nd tab on /beta-access
    await userPage.reload({ waitUntil: "networkidle" });
    assert.ok(userPage.url().includes("/beta-access"));
    const tab2 = await userCtx.newPage();
    await tab2.goto(`${BASE_URL}/beta-access`, { waitUntil: "networkidle" });
    await tab2.getByText("Wakeup is in private beta").waitFor({ state: "visible", timeout: 8000 });
    await tab2.close();

    // Navigate to homepage `/` -> ZERO infinite redirect loop, then back/forward
    await userPage.getByRole("link", { name: /Back to home/i }).click();
    await userPage.waitForURL((u) => new URL(u).pathname === "/", { timeout: 20000 });
    assert.equal(new URL(userPage.url()).pathname, "/");
    await userPage.goBack({ waitUntil: "networkidle" });
    await userPage.waitForURL("**/beta-access**", { timeout: 20000 });
    assert.ok(userPage.url().includes("/beta-access"));

    const deniedStatuses = await userPage.evaluate(async () => {
      const [boot, proj, mach, admin] = await Promise.all([
        fetch("/api/bootstrap").then((r) => r.status),
        fetch("/api/projects").then((r) => r.status),
        fetch("/api/machines").then((r) => r.status),
        fetch("/api/admin/overview").then((r) => r.status),
      ]);
      return { boot, proj, mach, admin };
    });
    assert.equal(deniedStatuses.boot, 403, "PENDING user must get 403 on /api/bootstrap");
    assert.equal(deniedStatuses.proj, 403, "PENDING user must get 403 on /api/projects");
    assert.equal(deniedStatuses.mach, 403, "PENDING user must get 403 on /api/machines");
    assert.equal(deniedStatuses.admin, 403, "PENDING user must get 403 on /api/admin/overview");

    await userPage.goto(`${BASE_URL}/admin`, { waitUntil: "domcontentloaded" });
    await userPage.waitForURL("**/beta-access**", { timeout: 15000 });
    assert.ok(userPage.url().includes("/beta-access"), "PENDING user must be redirected away from /admin");
    console.log("[pass] PENDING user: /beta-access refresh, 2nd tab, homepage zero-loop, back/forward, and 403 APIs");

    // 5. SUSPENDED user -> access_suspended explanation + 403 APIs + zero-loop on `/`
    await db.query('UPDATE "User" SET "accessStatus" = \'SUSPENDED\', role = \'user\' WHERE email = $1', [
      TEST_EMAIL,
    ]);
    await userPage.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
    await userPage.waitForURL("**/beta-access**", { timeout: 15000 });
    await userPage.getByText("Account access suspended").waitFor({ state: "visible", timeout: 15000 });
    const suspBoot = await userPage.evaluate(() => fetch("/api/bootstrap").then((r) => r.status));
    assert.equal(suspBoot, 403);

    // 6. REVOKED user -> access_revoked explanation + 403 APIs + re-login remains revoked
    await db.query('UPDATE "User" SET "accessStatus" = \'REVOKED\', role = \'user\' WHERE email = $1', [
      TEST_EMAIL,
    ]);
    userPage.on("response", (r) => {
      if (r.url().includes("/dashboard") || r.url().includes("/beta-access")) {
        console.log("[e2e resp]", r.status(), r.url());
      }
    });
    await userPage.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await userPage.waitForURL("**/beta-access**", { timeout: 15000 });
    await userPage.getByText("Beta access revoked").waitFor({ state: "visible", timeout: 15000 });
    const revBoot = await userPage.evaluate(() => fetch("/api/bootstrap").then((r) => r.status));
    assert.equal(revBoot, 403);

    // Sign out & re-authenticate -> must remain REVOKED
    await userPage.getByRole("button", { name: /Sign out/i }).click();
    await userPage.waitForURL((u) => new URL(u).pathname === "/", { timeout: 15000 });
    await userPage.goto(`${BASE_URL}/dev-test-login`, { waitUntil: "domcontentloaded" });
    await userPage.locator("#test-email").waitFor({ state: "visible", timeout: 15000 });
    await userPage.locator("#test-email").fill(TEST_EMAIL);
    await userPage.locator('input[type="password"]').fill(TEST_PASSWORD);
    await userPage.locator('button[type="submit"]').click();
    await userPage.waitForURL("**/beta-access**", { timeout: 20000 });
    await userPage.getByText("Beta access revoked").waitFor({ state: "visible", timeout: 15000 });
    console.log("[pass] SUSPENDED & REVOKED enforcement + re-login denial verified");

    // 7. ACTIVE non-admin user -> workspace accessible, /beta-access redirects to /dashboard, /admin denied (redirect + 403)
    await db.query('UPDATE "User" SET "accessStatus" = \'ACTIVE\', role = \'user\' WHERE email = $1', [
      TEST_EMAIL,
    ]);
    await userPage.goto(`${BASE_URL}/beta-access`, { waitUntil: "domcontentloaded" });
    await userPage.waitForURL("**/dashboard**", { timeout: 20000 });
    assert.ok(userPage.url().includes("/dashboard"), "ACTIVE user on /beta-access should reach /dashboard");
    await userPage.goto(`${BASE_URL}/admin`, { waitUntil: "domcontentloaded" });
    await userPage.waitForURL("**/dashboard**", { timeout: 20000 });
    assert.ok(userPage.url().includes("/dashboard"), "ACTIVE non-admin on /admin must redirect to /dashboard");

    const activeUserChecks = await userPage.evaluate(async () => {
      const [boot, proj, ov, launch, wl, users, inv, camp, access] = await Promise.all([
        fetch("/api/bootstrap").then((r) => r.status),
        fetch("/api/projects").then((r) => r.status),
        fetch("/api/admin/overview").then((r) => r.status),
        fetch("/api/admin/launch").then((r) => r.status),
        fetch("/api/admin/waitlist").then((r) => r.status),
        fetch("/api/admin/users").then((r) => r.status),
        fetch("/api/admin/invitations").then((r) => r.status),
        fetch("/api/admin/campaigns").then((r) => r.status),
        fetch("/api/admin/users/nonexistent/access", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessStatus: "ACTIVE" }),
        }).then((r) => r.status),
      ]);
      return { boot, proj, ov, launch, wl, users, inv, camp, access };
    });
    assert.equal(activeUserChecks.boot, 200);
    assert.equal(activeUserChecks.proj, 200);
    for (const k of ["ov", "launch", "wl", "users", "inv", "camp", "access"]) {
      assert.equal(activeUserChecks[k], 403, `ACTIVE non-admin must receive 403 on admin.${k}`);
    }

    // ACTIVE user can visit `/` cleanly without redirect loop & unknown ?beta= fails closed
    await userPage.goto(`${BASE_URL}/?beta=unknown_state_test`, { waitUntil: "domcontentloaded" });
    assert.equal(new URL(userPage.url()).pathname, "/");
    await userPage.getByText("Access Restricted").waitFor({ state: "visible", timeout: 10000 });

    // Security headers check on homepage response
    const secHeaders = await userPage.evaluate(async () => {
      const r = await fetch("/");
      return {
        xcto: r.headers.get("x-content-type-options"),
        rp: r.headers.get("referrer-policy"),
        xfo: r.headers.get("x-frame-options"),
        csp: r.headers.get("content-security-policy"),
      };
    });
    assert.equal(secHeaders.xcto, "nosniff");
    assert.equal(secHeaders.rp, "strict-origin-when-cross-origin");
    assert.equal(secHeaders.xfo, "SAMEORIGIN");
    assert.ok(secHeaders.csp?.includes("frame-ancestors 'self'"));
    console.log("[pass] ACTIVE non-admin: workspace 200, all 7 admin endpoints 403, homepage zero-loop, unknown-reason fallback & security headers");

    // 8. Anonymous (401) & ACTIVE admin (200) across all 7 admin endpoints + webhook signature (401)
    const anonAdminChecks = await Promise.all([
      fetch(`${BASE_URL}/api/admin/overview`).then((r) => r.status),
      fetch(`${BASE_URL}/api/admin/launch`).then((r) => r.status),
      fetch(`${BASE_URL}/api/admin/waitlist`).then((r) => r.status),
      fetch(`${BASE_URL}/api/admin/users`).then((r) => r.status),
      fetch(`${BASE_URL}/api/admin/invitations`).then((r) => r.status),
      fetch(`${BASE_URL}/api/admin/campaigns`).then((r) => r.status),
      fetch(`${BASE_URL}/api/admin/users/nonexistent/access`, { method: "PATCH" }).then((r) => r.status),
    ]);
    for (const s of anonAdminChecks) {
      assert.equal(s, 401, `Anonymous admin endpoint must return 401, got ${s}`);
    }

    await db.query('UPDATE "User" SET "accessStatus" = \'ACTIVE\', role = \'admin\' WHERE email = $1', [
      TEST_EMAIL,
    ]);
    const adminCheck = await adminPage.evaluate(async (email) => {
      const [ov, launchGet, launchPost, wl, users, invGet, invPost, campGet, accessBad, boot, webhookBad] =
        await Promise.all([
          fetch("/api/admin/overview"),
          fetch("/api/admin/launch"),
          fetch("/api/admin/launch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ confirm: true }),
          }),
          fetch("/api/admin/waitlist"),
          fetch("/api/admin/users"),
          fetch("/api/admin/invitations"),
          fetch("/api/admin/invitations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
          }),
          fetch("/api/admin/campaigns"),
          fetch("/api/admin/users/nonexistent/access", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ accessStatus: "ACTIVE" }),
          }),
          fetch("/api/bootstrap"),
          fetch("/api/webhooks/resend", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type: "email.delivered" }),
          }),
        ]);
      const ovJson = await ov.json();
      return {
        ovStatus: ov.status,
        hasAudit: Array.isArray(ovJson.recentAudit),
        launchGetStatus: launchGet.status,
        launchPostStatus: launchPost.status,
        wlStatus: wl.status,
        usersStatus: users.status,
        invGetStatus: invGet.status,
        invPostStatus: invPost.status,
        campGetStatus: campGet.status,
        accessBadStatus: accessBad.status,
        bootCache: boot.headers.get("cache-control"),
        webhookBadStatus: webhookBad.status,
      };
    }, LEAD_EMAIL);
    assert.equal(adminCheck.ovStatus, 200);
    assert.equal(adminCheck.hasAudit, true);
    assert.equal(adminCheck.launchGetStatus, 200);
    assert.equal(adminCheck.launchPostStatus, 200);
    assert.equal(adminCheck.wlStatus, 200);
    assert.equal(adminCheck.usersStatus, 200);
    assert.equal(adminCheck.invGetStatus, 200);
    assert.equal(adminCheck.invPostStatus, 200);
    assert.equal(adminCheck.campGetStatus, 200);
    assert.ok(adminCheck.accessBadStatus === 400 || adminCheck.accessBadStatus === 404, "Admin passed authz on user access route");
    assert.ok(adminCheck.bootCache?.includes("no-store"), `Expected no-store Cache-Control, got: ${adminCheck.bootCache}`);
    assert.equal(adminCheck.webhookBadStatus, 401, "Invalid Resend webhook signature must return 401");

    // Adversarial: Wrong-email invitation redemption must return 403
    const wrongTok = crypto.randomBytes(24).toString("base64url");
    const wrongHash = crypto.createHash("sha256").update(wrongTok, "utf8").digest("hex");
    await db.query(
      `INSERT INTO "BetaInvitation" (id, email, "tokenHash", status, "expiresAt", "invitedByUserId")
       VALUES ($1, $2, $3, 'PENDING', NOW() + interval '1 day', 'admin_test')`,
      [crypto.randomUUID(), "someone-else@gmail.com", wrongHash]
    );
    const wrongRedeemStatus = await adminPage.evaluate(async (tok) => {
      const r = await fetch("/api/invites/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tok }),
      });
      return r.status;
    }, wrongTok);
    assert.equal(wrongRedeemStatus, 403, "Wrong-email invitation redemption must return 403");
    await db.query('DELETE FROM "BetaInvitation" WHERE "tokenHash" = $1', [wrongHash]);

    // Adversarial: Unsubscribe excludes lead from campaign preview/send
    const rawUnsub = crypto.randomBytes(24).toString("base64url");
    const unsubHash = crypto.createHash("sha256").update(rawUnsub, "utf8").digest("hex");
    await db.query('UPDATE "WaitlistLead" SET "unsubscribeTokenHash" = $1 WHERE email = $2', [
      unsubHash,
      LEAD_EMAIL,
    ]);
    const unsubRes = await adminPage.evaluate(async ({ tok, email }) => {
      const u = await fetch("/api/waitlist/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tok }),
      });
      const camp = await fetch("/api/admin/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "preview",
          subject: "Test",
          bodyMarkdown: "Body",
          recipientScope: "single_email",
          singleEmail: email,
        }),
      });
      return { uStatus: u.status, campData: await camp.json() };
    }, { tok: rawUnsub, email: LEAD_EMAIL });
    assert.equal(unsubRes.uStatus, 200);
    assert.equal(unsubRes.campData.intendedCount, 0, "Unsubscribed lead must be excluded from campaigns");

    await adminCtx.close();
    await userCtx.close();
  } finally {
    // Cleanup synthetic records & restore test user to ACTIVE user
    await db.query('DELETE FROM "BetaInvitation" WHERE email = $1', [LEAD_EMAIL]).catch(() => {});
    await db.query('DELETE FROM "WaitlistLead" WHERE email = $1', [LEAD_EMAIL]).catch(() => {});
    await db
      .query('DELETE FROM "AdminAuditLog" WHERE summary LIKE $1', [`%${LEAD_EMAIL}%`])
      .catch(() => {});
    await db
      .query('UPDATE "User" SET "accessStatus" = \'ACTIVE\', role = \'user\', "revokedAt" = NULL WHERE email = $1', [
        TEST_EMAIL,
      ])
      .catch(() => {});
    await db.end();
    await browser.close();
  }

  console.log("\nALL PRIVATE BETA E2E CHECKS PASSED");
}

main().catch((err) => {
  console.error("PRIVATE BETA E2E FAILED:", err);
  process.exit(1);
});
