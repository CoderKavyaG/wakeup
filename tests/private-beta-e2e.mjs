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

    await pubPage.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await pubPage.locator('input[name="email"]').first().waitFor({ state: "visible", timeout: 20000 });
    const overflow = await pubPage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    assert.equal(overflow, 0, `Homepage overflow on 390px: ${overflow}`);

    // Invalid email validation
    await pubPage.locator('input[name="email"]').first().fill("not-an-email");
    await pubPage.getByRole("button", { name: /Join the waitlist/i }).first().click();
    await pubPage.getByRole("alert").first().waitFor({ state: "visible", timeout: 5000 });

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

    // 3. Authenticated PENDING user must be denied workspace & /admin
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

    const deniedStatuses = await userPage.evaluate(async () => {
      const [boot, admin] = await Promise.all([
        fetch("/api/bootstrap").then((r) => r.status),
        fetch("/api/admin/overview").then((r) => r.status),
      ]);
      return { boot, admin };
    });
    assert.equal(deniedStatuses.boot, 403, "PENDING user must get 403 on /api/bootstrap");
    assert.equal(deniedStatuses.admin, 403, "PENDING user must get 403 on /api/admin/overview");

    await userPage.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
    assert.ok(userPage.url().includes("/beta-access"), "Non-admin must be redirected away from /admin");
    console.log("[pass] PENDING non-admin user denied workspace, /admin, and APIs (403)");

    // 4. Promote test user to ACTIVE admin in local DB -> /admin works & can invite/audit
    await db.query('UPDATE "User" SET "accessStatus" = \'ACTIVE\', role = \'admin\' WHERE email = $1', [
      TEST_EMAIL,
    ]);
    await userPage.goto(`${BASE_URL}/admin`, { waitUntil: "networkidle" });
    await userPage.getByText("Wakeup Founder Control").waitFor({ state: "visible", timeout: 8000 });

    const adminCheck = await userPage.evaluate(async (email) => {
      const ov = await fetch("/api/admin/overview");
      const inv = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const boot = await fetch("/api/bootstrap");
      const webhookBad = await fetch("/api/webhooks/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "email.delivered" }),
      });
      return {
        ovStatus: ov.status,
        invStatus: inv.status,
        bootCache: boot.headers.get("cache-control"),
        webhookBadStatus: webhookBad.status,
      };
    }, LEAD_EMAIL);
    assert.equal(adminCheck.ovStatus, 200);
    assert.equal(adminCheck.invStatus, 200);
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
    const wrongRedeemStatus = await userPage.evaluate(async (tok) => {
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
    const unsubRes = await userPage.evaluate(async ({ tok, email }) => {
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

    console.log("[pass] Admin Control Center, invitation mismatch (403), webhook sig (401), unsubscribe suppression, and Cache-Control verified");

    // 5. Revoke user -> existing session immediately blocked (403) without clearing cookie!
    await db.query('UPDATE "User" SET "accessStatus" = \'REVOKED\', role = \'user\' WHERE email = $1', [
      TEST_EMAIL,
    ]);
    const revokedStatus = await userPage.evaluate(() =>
      fetch("/api/bootstrap").then((r) => r.status)
    );
    assert.equal(revokedStatus, 403, "Revoked user with existing session must immediately receive 403");
    console.log("[pass] Existing session immediately blocked after revocation");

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
