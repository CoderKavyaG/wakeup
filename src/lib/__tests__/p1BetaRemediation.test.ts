import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateAccessPolicy,
  type AccessDenialReason,
  type LaunchConfigSnapshot,
} from "../betaPolicy";
import { mapAccessReasonToUi } from "../betaReasonUi";
import { evaluatePageRouteAccess, sanitizeInternalNextPath } from "../routePolicy";
import {
  ensureGlobalLaunchConfig,
  type LaunchConfigInitStore,
} from "../launchConfig";
import {
  isBlockedIpOrHostname,
  resolvePublicHttpTarget,
  safePublicFetchText,
} from "../publicUrlGuard";

function simulateNavigation(input: {
  startPath: string;
  startSearch?: string;
  isLoggedIn: boolean;
  userRole: "user" | "admin";
  accessStatus: "PENDING" | "ACTIVE" | "SUSPENDED" | "REVOKED";
  launchConfig: LaunchConfigSnapshot | null;
  maxHops?: number;
}): { finalPath: string; hops: number; visited: string[] } {
  let pathname = input.startPath;
  let search = input.startSearch || "";
  const visited: string[] = [];
  const maxHops = input.maxHops ?? 10;

  for (let hop = 0; hop < maxHops; hop++) {
    visited.push(`${pathname}${search}`);
    const mw = evaluatePageRouteAccess({
      pathname,
      search,
      isLoggedIn: input.isLoggedIn,
    });
    if (mw.action === "redirect") {
      const nextUrl = new URL(`https://wakeup.local${mw.destination}`);
      pathname = nextUrl.pathname;
      search = nextUrl.search;
      continue;
    }

    if (!input.isLoggedIn) {
      return { finalPath: `${pathname}${search}`, hops: hop, visited };
    }

    const decision = evaluateAccessPolicy({
      user: {
        email: "actor@wakeup.test",
        role: input.userRole,
        accessStatus: input.accessStatus,
      },
      launchConfig: input.launchConfig,
    });

    if (pathname === "/dashboard" || pathname === "/pair") {
      if (!decision.allowed) {
        pathname = "/";
        search = `?beta=${encodeURIComponent(decision.reason)}`;
        continue;
      }
    } else if (pathname === "/admin") {
      if (!decision.allowed) {
        pathname = "/";
        search = `?beta=${encodeURIComponent(decision.reason)}`;
        continue;
      }
      if (input.userRole !== "admin") {
        pathname = "/dashboard";
        search = "";
        continue;
      }
    } else if (pathname === "/beta-access") {
      if (decision.allowed) {
        pathname = "/dashboard";
        search = "";
        continue;
      }
      pathname = "/";
      search = `?beta=${encodeURIComponent(decision.reason)}`;
      continue;
    }

    return { finalPath: `${pathname}${search}`, hops: hop, visited };
  }

  throw new Error(`Redirect loop detected: ${visited.join(" -> ")}`);
}

const PRIV_BETA: LaunchConfigSnapshot = {
  id: "global",
  mode: "PRIVATE_BETA",
  emergencyPaused: false,
};

test("P1 Route Policy: zero redirect loops across Anonymous, Pending, Suspended, Revoked, Active, Admin", () => {
  // Anonymous visitor
  assert.equal(
    simulateNavigation({
      startPath: "/",
      isLoggedIn: false,
      userRole: "user",
      accessStatus: "PENDING",
      launchConfig: PRIV_BETA,
    }).finalPath,
    "/"
  );
  assert.equal(
    simulateNavigation({
      startPath: "/dashboard",
      isLoggedIn: false,
      userRole: "user",
      accessStatus: "PENDING",
      launchConfig: PRIV_BETA,
    }).finalPath,
    "/?next=%2Fdashboard"
  );

  // Authenticated PENDING user
  for (const startPath of ["/", "/beta-access", "/dashboard", "/admin"]) {
    const res = simulateNavigation({
      startPath,
      startSearch: startPath === "/" ? "?beta=pending&next=//evil.example" : "",
      isLoggedIn: true,
      userRole: "user",
      accessStatus: "PENDING",
      launchConfig: PRIV_BETA,
    });
    assert.equal(
      res.finalPath,
      startPath === "/" ? "/?beta=pending&next=//evil.example" : "/?beta=beta_access_required"
    );
    assert.ok(res.hops <= 2);
  }

  // Authenticated SUSPENDED & REVOKED users
  for (const [accessStatus, expectedReason] of [
    ["SUSPENDED", "access_suspended"],
    ["REVOKED", "access_revoked"],
  ] as const) {
    assert.equal(
      simulateNavigation({
        startPath: "/dashboard",
        isLoggedIn: true,
        userRole: "user",
        accessStatus,
        launchConfig: PRIV_BETA,
      }).finalPath,
      `/?beta=${expectedReason}`
    );
    assert.equal(
      simulateNavigation({
        startPath: "/",
        isLoggedIn: true,
        userRole: "user",
        accessStatus,
        launchConfig: PRIV_BETA,
      }).finalPath,
      "/"
    );
  }

  // Authenticated ACTIVE non-admin user
  assert.equal(
    simulateNavigation({
      startPath: "/dashboard",
      isLoggedIn: true,
      userRole: "user",
      accessStatus: "ACTIVE",
      launchConfig: PRIV_BETA,
    }).finalPath,
    "/dashboard"
  );
  assert.equal(
    simulateNavigation({
      startPath: "/beta-access",
      isLoggedIn: true,
      userRole: "user",
      accessStatus: "ACTIVE",
      launchConfig: PRIV_BETA,
    }).finalPath,
    "/dashboard"
  );
  assert.equal(
    simulateNavigation({
      startPath: "/admin",
      isLoggedIn: true,
      userRole: "user",
      accessStatus: "ACTIVE",
      launchConfig: PRIV_BETA,
    }).finalPath,
    "/dashboard"
  );
  assert.equal(
    simulateNavigation({
      startPath: "/",
      isLoggedIn: true,
      userRole: "user",
      accessStatus: "ACTIVE",
      launchConfig: PRIV_BETA,
    }).finalPath,
    "/"
  );

  // Admin user
  assert.equal(
    simulateNavigation({
      startPath: "/admin",
      isLoggedIn: true,
      userRole: "admin",
      accessStatus: "ACTIVE",
      launchConfig: null,
    }).finalPath,
    "/admin"
  );
});

test("P1 Beta Reason Mapping: covers all AccessDenialReason union values + fails closed on unknown", () => {
  const expected: Record<
    AccessDenialReason,
    { gateKey: string; canJoinWaitlist: boolean }
  > = {
    beta_access_required: { gateKey: "pending", canJoinWaitlist: true },
    access_suspended: { gateKey: "suspended", canJoinWaitlist: false },
    access_revoked: { gateKey: "revoked", canJoinWaitlist: false },
    launch_paused: { gateKey: "paused", canJoinWaitlist: false },
    launch_config_missing: { gateKey: "unavailable", canJoinWaitlist: false },
  };

  for (const [reason, exp] of Object.entries(expected)) {
    const mapped = mapAccessReasonToUi(reason);
    assert.equal(mapped.gateKey, exp.gateKey);
    assert.equal(mapped.canJoinWaitlist, exp.canJoinWaitlist);
    assert.ok(mapped.title.length > 0);
    assert.ok(mapped.description.length > 0);
  }

  // Unknown/malformed reason codes fail closed cleanly
  for (const unknown of [undefined, null, "", "unexpected_state", "approved"]) {
    const mapped = mapAccessReasonToUi(unknown);
    assert.equal(mapped.gateKey, "restricted");
    assert.equal(mapped.tone, "blocked");
    assert.equal(mapped.canJoinWaitlist, false);
  }
});

test("P1 LaunchConfig Initialization: idempotent, concurrent-safe, never overwrites existing config", async () => {
  function createMockLaunchStore(initial?: LaunchConfigSnapshot | null) {
    const rows = new Map<string, LaunchConfigSnapshot>();
    const audits: Array<{ actorUserId: string; actorEmail: string; config: LaunchConfigSnapshot }> = [];
    if (initial) rows.set(initial.id, { ...initial });

    const store: LaunchConfigInitStore = {
      async insertGlobalIfMissing({ id, mode, emergencyPaused }) {
        if (rows.has(id)) return null;
        const created: LaunchConfigSnapshot = { id, mode, emergencyPaused };
        rows.set(id, created);
        return created;
      },
      async findGlobal() {
        return rows.get("global") ?? null;
      },
      async recordInitAudit(entry) {
        audits.push(entry);
      },
    };
    return { store, rows, audits };
  }

  // 1. Missing global row creates PRIVATE_BETA, unpaused, with 1 audit record
  const m1 = createMockLaunchStore(null);
  const first = await ensureGlobalLaunchConfig(m1.store, {
    userId: "admin_1",
    email: "admin@wakeup.test",
  });
  assert.equal(first.created, true);
  assert.deepEqual(first.config, {
    id: "global",
    mode: "PRIVATE_BETA",
    emergencyPaused: false,
  });
  assert.equal(m1.rows.size, 1);
  assert.equal(m1.audits.length, 1);

  // 2. Repeated initialization preserves row & writes 0 extra audits
  const second = await ensureGlobalLaunchConfig(m1.store, {
    userId: "admin_1",
    email: "admin@wakeup.test",
  });
  assert.equal(second.created, false);
  assert.equal(m1.rows.size, 1);
  assert.equal(m1.audits.length, 1);

  // 3. Existing OPEN_REGISTRATION / PAUSED / emergencyPaused=true is NEVER overwritten
  for (const existing of [
    { id: "global", mode: "OPEN_REGISTRATION", emergencyPaused: false },
    { id: "global", mode: "PAUSED", emergencyPaused: false },
    { id: "global", mode: "PRIVATE_BETA", emergencyPaused: true },
  ]) {
    const mExisting = createMockLaunchStore(existing);
    const res = await ensureGlobalLaunchConfig(mExisting.store);
    assert.equal(res.created, false);
    assert.deepEqual(res.config, existing);
    assert.equal(mExisting.audits.length, 0);
  }

  // 4. Concurrent initialization produces exactly 1 winner & 0 duplicates
  const mConcurrent = createMockLaunchStore(null);
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, idx) =>
      ensureGlobalLaunchConfig(mConcurrent.store, {
        userId: `admin_${idx}`,
        email: `admin${idx}@wakeup.test`,
      })
    )
  );
  assert.equal(results.filter((r) => r.created).length, 1);
  assert.equal(mConcurrent.rows.size, 1);
  assert.equal(mConcurrent.audits.length, 1);
});

test("SSRF Guard & fetchOGImage: blocks private, encoded, IPv6, multicast, metadata, and redirects", async () => {
  const blockedHosts = [
    "localhost",
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "metadata.google.internal",
    "224.0.0.1",
    "240.0.0.1",
    "::1",
    "fe80::1",
    "ff02::1",
    "fc00::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
  ];
  for (const host of blockedHosts) {
    assert.equal(isBlockedIpOrHostname(host), true, `Expected blocked host: ${host}`);
  }

  // Encoded IPs & malformed URLs rejected without making real network requests
  for (const url of [
    "http://2130706433/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://user:pass@example.com/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "not a url",
  ]) {
    assert.equal(await resolvePublicHttpTarget(url), null, `Expected null for ${url}`);
    assert.equal(await safePublicFetchText(url), null, `Expected safePublicFetchText null for ${url}`);
  }

  // Verify api/projects/[id]/route.ts uses safePublicFetchText and never bare fetch()
  const projectRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/projects/[id]/route.ts"),
    "utf8"
  );
  assert.ok(projectRoute.includes("safePublicFetchText"));
  assert.equal(/\bfetch\s*\(/.test(projectRoute), false);
});

test("Redirect Sanitization & Security Headers: blocks external, protocol-relative, backslash, encoded, and control chars", () => {
  for (const evil of [
    "https://evil.example",
    "http://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/%2f/evil.example",
    "/%5cevil.example",
    "/dashboard\r\nLocation: https://evil.example",
    "javascript:alert(1)",
  ]) {
    assert.equal(sanitizeInternalNextPath(evil), null, `Expected null for ${evil}`);
  }

  assert.equal(sanitizeInternalNextPath("/dashboard"), "/dashboard");
  assert.equal(sanitizeInternalNextPath("/pair?code=123"), "/pair?code=123");
  assert.equal(
    sanitizeInternalNextPath("/dashboard?next=https://evil.example"),
    "/dashboard?next=https://evil.example"
  );

  // Verify GoogleSignInButton uses sanitizeInternalNextPath
  const signInBtn = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/marketing/GoogleSignInButton.tsx"),
    "utf8"
  );
  assert.ok(signInBtn.includes("sanitizeInternalNextPath"));

  // Verify next.config.ts sets required security headers
  const nextCfg = fs.readFileSync(path.resolve(process.cwd(), "next.config.ts"), "utf8");
  for (const h of [
    "X-Content-Type-Options",
    "Referrer-Policy",
    "X-Frame-Options",
    "Content-Security-Policy",
  ]) {
    assert.ok(nextCfg.includes(h), `Missing security header ${h} in next.config.ts`);
  }
});
