import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  issueTelegramLinkToken,
  redeemTelegramLinkCode,
  type TelegramLinkStore,
} from "../telegramLink";
import {
  createLocalDevStorageAdapter,
  MAX_MEDIA_UPLOAD_BYTES,
  resolveMediaStorageAdapter,
  StorageNotConfiguredError,
  validateAndBuildMediaObject,
} from "../mediaStorage";
import {
  checkDistributedRateLimit,
  clearInMemoryRateLimitsForTests,
} from "../ratelimit";
import { isCanonicalOriginConfigured, resolveCanonicalOrigin } from "../appOrigin";
import {
  evaluatePageRouteAccess,
  sanitizeInternalNextPath,
} from "../routePolicy";

const ROOT = path.resolve(__dirname, "../../..");

function createMockTelegramStore() {
  const tokens = new Map<
    string,
    { userId: string; expiresAt: Date; consumedAt: Date | null }
  >();
  const links = new Map<string, string>(); // userId -> chatId

  const store: TelegramLinkStore = {
    async invalidateUserTokens(userId, now) {
      for (const entry of tokens.values()) {
        if (entry.userId === userId && entry.consumedAt === null) {
          entry.consumedAt = now;
        }
      }
    },
    async insertToken({ userId, tokenHash, expiresAt }) {
      tokens.set(tokenHash, { userId, expiresAt, consumedAt: null });
    },
    async consumeTokenAtomically({ tokenHash, now }) {
      const entry = tokens.get(tokenHash);
      if (!entry) return null;
      if (entry.consumedAt !== null) return null;
      if (entry.expiresAt.getTime() <= now.getTime()) return null;
      entry.consumedAt = now;
      return { userId: entry.userId };
    },
    async upsertTelegramLink({ userId, chatId }) {
      links.set(userId, chatId);
    },
  };

  return { store, tokens, links };
}

test("Telegram link: valid token links user without exposing userId or storing plaintext", async () => {
  const { store, tokens, links } = createMockTelegramStore();
  const userId = "cm_user_secret_123456";
  const now = new Date("2026-12-04T12:00:00Z");

  const { code } = await issueTelegramLinkToken(store, userId, { now });
  assert.ok(code.startsWith("WAKEUP-LK-"));
  assert.ok(!code.includes(userId.slice(0, 8)));

  // Only SHA-256 hash stored, never the raw code
  assert.equal(tokens.size, 1);
  const [storedHash] = Array.from(tokens.keys());
  assert.equal(storedHash.length, 64);
  assert.ok(!code.includes(storedHash));

  const res = await redeemTelegramLinkCode(store, code, "chat_999", {
    now: new Date(now.getTime() + 60_000),
  });
  assert.deepEqual(res, { ok: true, userId });
  assert.equal(links.get(userId), "chat_999");
});

test("Telegram link: rejects expired, reused, invalid, and legacy predictable tokens", async () => {
  const { store } = createMockTelegramStore();
  const userId = "cm_user_abc";
  const now = new Date("2026-12-04T12:00:00Z");

  const { code } = await issueTelegramLinkToken(store, userId, { now, ttlMs: 5_000 });

  // Expired
  const expiredRes = await redeemTelegramLinkCode(store, code, "chat_1", {
    now: new Date(now.getTime() + 6_000),
  });
  assert.deepEqual(expiredRes, { ok: false, reason: "invalid_or_expired" });

  // Issue fresh token, redeem once, reject replay
  const fresh = await issueTelegramLinkToken(store, userId, { now });
  const okRes = await redeemTelegramLinkCode(store, fresh.code, "chat_2", { now });
  assert.equal(okRes.ok, true);
  const replayRes = await redeemTelegramLinkCode(store, fresh.code, "chat_3", { now });
  assert.deepEqual(replayRes, { ok: false, reason: "invalid_or_expired" });

  // Reject legacy predictable WAKEUP-<userId> and malformed tokens
  const legacyRes = await redeemTelegramLinkCode(store, `WAKEUP-${userId}`, "chat_4", { now });
  assert.deepEqual(legacyRes, { ok: false, reason: "invalid_or_expired" });
});

test("Telegram link: concurrent redemption allows at most one winner and isolates users", async () => {
  const { store, links } = createMockTelegramStore();
  const now = new Date("2026-12-04T12:00:00Z");

  const userACode = await issueTelegramLinkToken(store, "user_A", { now });
  await issueTelegramLinkToken(store, "user_B", { now });

  const [r1, r2] = await Promise.all([
    redeemTelegramLinkCode(store, userACode.code, "chat_A", { now }),
    redeemTelegramLinkCode(store, userACode.code, "chat_attacker", { now }),
  ]);

  const successes = [r1, r2].filter((r) => r.ok);
  assert.equal(successes.length, 1);
  assert.equal(links.get("user_A"), "chat_A");
  assert.equal(links.get("user_B"), undefined);
});

test("Telegram routes enforce auth, rate limit, webhook timingSafeEqual, and remove userId prefix", () => {
  const linkRoute = fs.readFileSync(
    path.join(ROOT, "src/app/api/capture/telegram/link/route.ts"),
    "utf8"
  );
  const webhookRoute = fs.readFileSync(
    path.join(ROOT, "src/app/api/capture/telegram/route.ts"),
    "utf8"
  );
  const timelineRoute = fs.readFileSync(
    path.join(ROOT, "src/app/api/system/timeline/route.ts"),
    "utf8"
  );
  const projectsWidget = fs.readFileSync(
    path.join(ROOT, "src/components/widgets/ProjectsWidget.tsx"),
    "utf8"
  );

  assert.ok(linkRoute.includes("auth()"));
  assert.ok(linkRoute.includes("failClosed: true"));
  assert.ok(webhookRoute.includes("timingSafeEqual"));
  assert.ok(webhookRoute.includes("telegram-link-attempt:"));
  assert.ok(!webhookRoute.includes("startsWith: shortId"));
  assert.ok(!timelineRoute.includes("userId.slice(0, 8)"));
  assert.ok(!projectsWidget.includes("userId.slice(0, 8)"));
});

test("Media storage validates image magic bytes, size, traversal, and serverless fail-closed", async () => {
  // Valid PNG signature
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
  const prepared = validateAndBuildMediaObject({
    bytes: pngBytes,
    declaredMimeType: "image/png",
    userId: "user_1",
    projectId: "proj_1",
  });
  assert.ok(prepared.objectKey.startsWith("uploads/user_1/proj_1/"));
  assert.ok(prepared.objectKey.endsWith(".png"));

  // SVG / HTML XSS payload disguised as PNG fails magic-byte check
  const svgBytes = new TextEncoder().encode("<svg onload=alert(1)></svg>");
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: svgBytes,
        declaredMimeType: "image/png",
        userId: "user_1",
        projectId: "proj_1",
      }),
    /Invalid or unsupported image signature/
  );

  // Oversized upload rejected
  const big = new Uint8Array(MAX_MEDIA_UPLOAD_BYTES + 1);
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: big,
        declaredMimeType: "image/png",
        userId: "user_1",
        projectId: "proj_1",
      }),
    /5MB upload limit/
  );

  // Path traversal rejected
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: pngBytes,
        declaredMimeType: "image/png",
        userId: "../etc",
        projectId: "proj_1",
      }),
    /Invalid storage path segment/
  );
  const localDev = createLocalDevStorageAdapter(path.join(ROOT, ".tmp-unused"));
  await assert.rejects(
    () => localDev.putObject({ objectKey: "../evil.png", bytes: pngBytes, contentType: "image/png" }),
    /Path traversal blocked/
  );

  // Production serverless without BLOB_READ_WRITE_TOKEN fails closed
  assert.throws(
    () => resolveMediaStorageAdapter({ blobToken: "", isServerlessOrProd: true }),
    StorageNotConfiguredError
  );
});

test("Distributed rate limiter enforces limits, resets, concurrent calls, and fail-closed security mode", async () => {
  clearInMemoryRateLimitsForTests();

  // Within limit & exceeding limit (in-memory dev mode)
  const r1 = await checkDistributedRateLimit({
    key: "test:rl:1",
    limit: 2,
    windowMs: 50,
    hasRedisConfig: false,
    isProduction: false,
  });
  const r2 = await checkDistributedRateLimit({
    key: "test:rl:1",
    limit: 2,
    windowMs: 50,
    hasRedisConfig: false,
    isProduction: false,
  });
  const r3 = await checkDistributedRateLimit({
    key: "test:rl:1",
    limit: 2,
    windowMs: 50,
    hasRedisConfig: false,
    isProduction: false,
  });
  assert.equal(r1.allowed, true);
  assert.equal(r2.allowed, true);
  assert.equal(r3.allowed, false);

  // Window reset
  await new Promise((r) => setTimeout(r, 65));
  const afterReset = await checkDistributedRateLimit({
    key: "test:rl:1",
    limit: 2,
    windowMs: 50,
    hasRedisConfig: false,
    isProduction: false,
  });
  assert.equal(afterReset.allowed, true);

  // Concurrent requests respect limit
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () =>
      checkDistributedRateLimit({
        key: "test:rl:concurrent",
        limit: 3,
        windowMs: 5_000,
        hasRedisConfig: false,
        isProduction: false,
      })
    )
  );
  assert.equal(concurrent.filter((r) => r.allowed).length, 3);

  // Production missing Redis with failClosed: true fails closed
  const missingProd = await checkDistributedRateLimit({
    key: "test:rl:prod",
    limit: 5,
    windowMs: 60_000,
    failClosed: true,
    hasRedisConfig: false,
    isProduction: true,
  });
  assert.equal(missingProd.allowed, false);
  assert.equal(missingProd.source, "fail_closed");

  // Redis error behavior: failClosed vs fallback
  const throwingLimiter = {
    async limit() {
      throw new Error("ECONNREFUSED");
    },
  };
  const errClosed = await checkDistributedRateLimit({
    key: "test:rl:err1",
    limit: 5,
    windowMs: 60_000,
    failClosed: true,
    limiterOverride: throwingLimiter,
    hasRedisConfig: true,
    isProduction: true,
  });
  assert.equal(errClosed.allowed, false);
  assert.equal(errClosed.source, "fail_closed");

  const errFallback = await checkDistributedRateLimit({
    key: "test:rl:err2",
    limit: 5,
    windowMs: 60_000,
    failClosed: false,
    limiterOverride: throwingLimiter,
    hasRedisConfig: true,
    isProduction: true,
  });
  assert.equal(errFallback.allowed, true);
  assert.equal(errFallback.source, "memory_fallback");
});

test("Canonical origin and route policy protect dashboard, permit 404, and sanitize redirects", () => {
  // Never falls back to wakeup.sh
  const devOrigin = resolveCanonicalOrigin({ PORT: "3055" });
  assert.equal(devOrigin, "http://localhost:3055");
  assert.equal(isCanonicalOriginConfigured({}), false);
  assert.equal(
    resolveCanonicalOrigin({ NEXT_PUBLIC_APP_URL: "https://app.example.com/path" }),
    "https://app.example.com"
  );
  assert.equal(
    isCanonicalOriginConfigured({ NEXT_PUBLIC_APP_URL: "https://app.example.com" }),
    true
  );

  // Route policy
  assert.deepEqual(
    evaluatePageRouteAccess({ pathname: "/docs", isLoggedIn: false }),
    { action: "next" }
  );
  assert.deepEqual(
    evaluatePageRouteAccess({ pathname: "/nonexistent-404", isLoggedIn: false }),
    { action: "next" }
  );
  assert.deepEqual(
    evaluatePageRouteAccess({ pathname: "/api/nonexistent", isLoggedIn: false }),
    { action: "next" }
  );
  assert.deepEqual(
    evaluatePageRouteAccess({ pathname: "/dashboard", isLoggedIn: false }),
    { action: "redirect", destination: "/?next=%2Fdashboard" }
  );
  assert.deepEqual(
    evaluatePageRouteAccess({ pathname: "/", isLoggedIn: true }),
    { action: "redirect", destination: "/dashboard" }
  );

  // Redirect sanitization
  assert.equal(sanitizeInternalNextPath("//evil.com"), null);
  assert.equal(sanitizeInternalNextPath("https://evil.com"), null);
  assert.equal(sanitizeInternalNextPath("/\\evil.com"), null);
  assert.equal(sanitizeInternalNextPath("/pair?code=123"), "/pair?code=123");
});
