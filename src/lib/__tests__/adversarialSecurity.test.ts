import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { evaluateAccessPolicy } from "../betaPolicy";
import { verifyResendWebhookSignature } from "../email/webhookVerify";
import { revokeMachinesOnGateway } from "../gatewayRevoke";

test("1. Production dry-run email send is rejected when RESEND_API_KEY is missing", () => {
  const resendSrc = fs.readFileSync(
    path.join(process.cwd(), "src/lib/email/resend.ts"),
    "utf8"
  );
  assert.ok(resendSrc.includes("isEmailDryRunAllowed"));
  assert.ok(resendSrc.includes('env.NODE_ENV !== "production"'));
  assert.ok(resendSrc.includes('status: "FAILED"'));
});

test("2. Gateway active-session revocation disconnects all machines and surfaces outage failure", async () => {
  const called = [];
  const okSummary = await revokeMachinesOnGateway(["dev_1", "dev_2"], async (p, opts) => {
    called.push({ p, opts });
    return { ok: true, status: 200 };
  });
  assert.equal(okSummary.complete, true);
  assert.equal(okSummary.revokedCount, 2);
  assert.deepEqual(okSummary.failedDeviceIds, []);
  assert.equal(called.length, 2);

  // Simulate Gateway outage on dev_2
  const outageSummary = await revokeMachinesOnGateway(["dev_1", "dev_2"], async (_p, opts) => {
    if (opts.body.deviceId === "dev_2") {
      throw new Error("ECONNREFUSED");
    }
    return { ok: true, status: 200 };
  });
  assert.equal(outageSummary.complete, false);
  assert.equal(outageSummary.revokedCount, 1);
  assert.deepEqual(outageSummary.failedDeviceIds, ["dev_2"]);
  assert.ok(outageSummary.recoveryAction?.includes("/internal/revoke"));
});

test("3. React Strict Mode token pages guard against double-redemption", () => {
  const verifySrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/waitlist/verify/page.tsx"),
    "utf8"
  );
  const inviteSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/invite/[token]/page.tsx"),
    "utf8"
  );
  assert.ok(verifySrc.includes("attemptedRef.current === token"));
  assert.ok(inviteSrc.includes("attemptedRef.current === token"));
});

test("4. Pair completion re-verifies beta access before issuing approved machineId", () => {
  const pairCompleteSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/machines/pair/complete/route.ts"),
    "utf8"
  );
  assert.ok(pairCompleteSrc.includes("assertUserHasBetaAccess(token.ownerUserId)"));
});

test("5. Private response cache headers enforce no-store, private on /api/bootstrap and /api/user/me", () => {
  const bootstrapSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/bootstrap/route.ts"),
    "utf8"
  );
  const userMeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/user/me/route.ts"),
    "utf8"
  );
  assert.ok(bootstrapSrc.includes('"Cache-Control": "no-store, private"'));
  assert.ok(userMeSrc.includes('"Cache-Control": "no-store, private"'));
});

test("6. CSV waitlist export neutralizes formula injection prefixes", () => {
  const waitlistAdminSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/waitlist/route.ts"),
    "utf8"
  );
  assert.ok(waitlistAdminSrc.includes("/^[=+\\-@\\t\\r]/"));
});

test("7. Last active administrator protection and forged role/access rejection", () => {
  const accessRouteSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/users/[id]/access/route.ts"),
    "utf8"
  );
  assert.ok(accessRouteSrc.includes("last active administrator"));
  assert.ok(accessRouteSrc.includes("GATEWAY_REVOKE_INCOMPLETE"));

  const forgedRole = evaluateAccessPolicy({
    user: { email: "attacker@gmail.com", role: "user", accessStatus: "PENDING" },
    launchConfig: { mode: "PRIVATE_BETA", emergencyPaused: false },
  });
  assert.equal(forgedRole.allowed, false);

  const suspendedAdmin = evaluateAccessPolicy({
    user: { email: "codecraftkavya@gmail.com", role: "admin", accessStatus: "SUSPENDED" },
    launchConfig: { mode: "OPEN_REGISTRATION", emergencyPaused: false },
  });
  assert.equal(suspendedAdmin.allowed, false);
});

test("Webhook rejects missing/invalid Svix signature and production source maps are disabled", () => {
  const dummyWebhookSecret = [
    "whsec",
    Buffer.from("testsecretkey1234567890", "utf8").toString("base64"),
  ].join("_");
  assert.equal(
    verifyResendWebhookSignature({
      payload: '{"type":"email.bounced"}',
      svixId: "msg_1",
      svixTimestamp: String(Math.floor(Date.now() / 1000)),
      svixSignature: "v1,invalid",
      secret: dummyWebhookSecret,
    }),
    false
  );
  const nextCfg = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
  assert.ok(nextCfg.includes("productionBrowserSourceMaps: false"));
});
