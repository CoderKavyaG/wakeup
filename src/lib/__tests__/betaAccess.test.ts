import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateAccessPolicy,
  isInitialAdminEmail,
  normalizeEmail,
} from "../betaPolicy";

const PRIV_BETA = { mode: "PRIVATE_BETA", emergencyPaused: false };
const OPEN_REG = { mode: "OPEN_REGISTRATION", emergencyPaused: false };
const PAUSED = { mode: "PAUSED", emergencyPaused: false };
const EMERGENCY = { mode: "OPEN_REGISTRATION", emergencyPaused: true };

test("Initial admin email matching is normalized and exact", () => {
  assert.equal(normalizeEmail("  CodeCraftKavya@Gmail.com "), "codecraftkavya@gmail.com");
  assert.equal(isInitialAdminEmail("CodeCraftKavya@gmail.com"), true);
  assert.equal(isInitialAdminEmail("other@gmail.com"), false);
  assert.equal(isInitialAdminEmail(""), false);
});

test("PRIVATE_BETA allows ACTIVE admin and ACTIVE user, denies PENDING/SUSPENDED/REVOKED", () => {
  assert.deepEqual(
    evaluateAccessPolicy({
      user: { email: "codecraftkavya@gmail.com", role: "admin", accessStatus: "ACTIVE" },
      launchConfig: PRIV_BETA,
    }),
    { allowed: true, isAdmin: true }
  );

  assert.deepEqual(
    evaluateAccessPolicy({
      user: { email: "approved@example.com", role: "user", accessStatus: "ACTIVE" },
      launchConfig: PRIV_BETA,
    }),
    { allowed: true, isAdmin: false }
  );

  const pending = evaluateAccessPolicy({
    user: { email: "existing@example.com", role: "user", accessStatus: "PENDING" },
    launchConfig: PRIV_BETA,
  });
  assert.equal(pending.allowed, false);
  if (!pending.allowed) assert.equal(pending.reason, "beta_access_required");

  const suspended = evaluateAccessPolicy({
    user: { email: "user@example.com", role: "user", accessStatus: "SUSPENDED" },
    launchConfig: PRIV_BETA,
  });
  assert.equal(suspended.allowed, false);
  if (!suspended.allowed) assert.equal(suspended.reason, "access_suspended");

  const revoked = evaluateAccessPolicy({
    user: { email: "user@example.com", role: "user", accessStatus: "REVOKED" },
    launchConfig: PRIV_BETA,
  });
  assert.equal(revoked.allowed, false);
  if (!revoked.allowed) assert.equal(revoked.reason, "access_revoked");
});

test("Missing launchConfig fails closed for non-admins", () => {
  const res = evaluateAccessPolicy({
    user: { email: "approved@example.com", role: "user", accessStatus: "ACTIVE" },
    launchConfig: null,
  });
  assert.equal(res.allowed, false);
  if (!res.allowed) assert.equal(res.reason, "launch_config_missing");
});

test("OPEN_REGISTRATION allows PENDING/ACTIVE users but keeps SUSPENDED/REVOKED blocked", () => {
  assert.equal(
    evaluateAccessPolicy({
      user: { email: "newuser@gmail.com", role: "user", accessStatus: "PENDING" },
      launchConfig: OPEN_REG,
    }).allowed,
    true
  );
  assert.equal(
    evaluateAccessPolicy({
      user: { email: "banned@gmail.com", role: "user", accessStatus: "REVOKED" },
      launchConfig: OPEN_REG,
    }).allowed,
    false
  );
  assert.equal(
    evaluateAccessPolicy({
      user: { email: "suspended@gmail.com", role: "user", accessStatus: "SUSPENDED" },
      launchConfig: OPEN_REG,
    }).allowed,
    false
  );
});

test("PAUSED and emergencyPaused block non-admins while keeping ACTIVE admin unblocked", () => {
  assert.equal(
    evaluateAccessPolicy({
      user: { email: "approved@example.com", role: "user", accessStatus: "ACTIVE" },
      launchConfig: PAUSED,
    }).allowed,
    false
  );
  assert.equal(
    evaluateAccessPolicy({
      user: { email: "approved@example.com", role: "user", accessStatus: "ACTIVE" },
      launchConfig: EMERGENCY,
    }).allowed,
    false
  );
  assert.equal(
    evaluateAccessPolicy({
      user: { email: "codecraftkavya@gmail.com", role: "admin", accessStatus: "ACTIVE" },
      launchConfig: EMERGENCY,
    }).allowed,
    true
  );
});

test("All protected API routes enforce requireBetaSession or explicit gateway/webhook secret", () => {
  const apiRoot = path.resolve(process.cwd(), "src/app/api");
  const publicOrSecretRoutes = new Set([
    path.join("analytics", "collect", "route.ts"),
    path.join("auth", "[...nextauth]", "route.ts"),
    path.join("auth", "register", "route.ts"),
    path.join("capture", "telegram", "route.ts"),
    path.join("github", "webhooks", "route.ts"),
    path.join("ide", "bridge", "route.ts"),
    path.join("invites", "redeem", "route.ts"),
    path.join("machines", "internal", "presence", "route.ts"),
    path.join("machines", "internal", "verify", "route.ts"),
    path.join("machines", "pair", "init", "route.ts"),
    path.join("machines", "pair", "complete", "route.ts"),
    path.join("waitlist", "route.ts"),
    path.join("waitlist", "status", "route.ts"),
    path.join("waitlist", "notice", "route.ts"),
    path.join("waitlist", "verify", "route.ts"),
    path.join("waitlist", "unsubscribe", "route.ts"),
    path.join("webhooks", "resend", "route.ts"),
  ]);

  function walk(dir: string): string[] {
    let out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out = out.concat(walk(full));
      else if (entry.name === "route.ts") out.push(full);
    }
    return out;
  }

  for (const file of walk(apiRoot)) {
    const rel = path.relative(apiRoot, file);
    if (publicOrSecretRoutes.has(rel)) continue;
    const src = fs.readFileSync(file, "utf8");
    assert.equal(
      src.includes("requireBetaSession") || src.includes("requireAdminSession"),
      true,
      `API route ${rel} must enforce requireBetaSession or requireAdminSession`
    );
  }
});
