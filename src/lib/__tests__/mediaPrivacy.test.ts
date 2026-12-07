import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createLocalDevStorageAdapter,
  createVercelBlobStorageAdapter,
  detectImageSignature,
  isInternalMediaUrl,
  MAX_MEDIA_UPLOAD_BYTES,
  sanitizeMediaItemForClient,
  toClientMediaUrl,
  validateAndBuildMediaObject,
} from "../mediaStorage";

const ROOT = process.cwd();

test("Private media storage writes outside public/, isolates users/projects, and blocks traversal & encoded traversal", async () => {
  const tmpPrivateDir = path.join(ROOT, ".tmp-media-privacy-test");
  fs.rmSync(tmpPrivateDir, { recursive: true, force: true });

  try {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    const prepared = validateAndBuildMediaObject({
      bytes: pngBytes,
      declaredMimeType: "image/png",
      userId: "user_a",
      projectId: "proj_a",
    });

    const adapter = createLocalDevStorageAdapter(tmpPrivateDir);
    const stored = await adapter.putObject({
      objectKey: prepared.objectKey,
      bytes: pngBytes,
      contentType: prepared.verified.mimeType,
    });

    assert.ok(stored.url.startsWith("private://uploads/user_a/proj_a/"));
    assert.equal(stored.url.startsWith("/uploads/"), false);

    // Owner + matching project can read
    const ownerRead = await adapter.readObject({
      url: stored.url,
      userId: "user_a",
      projectId: "proj_a",
    });
    assert.ok(ownerRead);
    assert.equal(ownerRead.contentType, "image/png");

    // Cross-user and cross-project reads are blocked
    assert.equal(
      await adapter.readObject({ url: stored.url, userId: "user_b", projectId: "proj_a" }),
      null
    );
    assert.equal(
      await adapter.readObject({ url: stored.url, userId: "user_a", projectId: "proj_b" }),
      null
    );

    // Path traversal & encoded traversal reads are blocked
    for (const badUrl of [
      "private://uploads/user_a/proj_a/../../secret.png",
      "private://uploads/user_a/proj_a/%2e%2e/%2e%2e/secret.png",
      "https://evil.example.com/payload.png",
      "file:///etc/passwd",
      "",
    ]) {
      assert.equal(
        await adapter.readObject({ url: badUrl, userId: "user_a", projectId: "proj_a" }),
        null
      );
    }
  } finally {
    fs.rmSync(tmpPrivateDir, { recursive: true, force: true });
  }
});

test("Upload validation rejects SVG scripts, HTML disguised as PNG, signature mismatch, and oversized payloads", () => {
  const svgXss = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: svgXss,
        declaredMimeType: "image/svg+xml",
        userId: "user_1",
        projectId: "proj_1",
      }),
    /Unsupported MIME type/
  );

  const htmlDisguised = new TextEncoder().encode("<html><body><script>alert(1)</script></body></html>");
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: htmlDisguised,
        declaredMimeType: "image/png",
        userId: "user_1",
        projectId: "proj_1",
      }),
    /Invalid or unsupported image signature/
  );

  // Valid JPEG bytes declared as image/png -> signature mismatch rejected
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  assert.equal(detectImageSignature(jpegBytes)?.mimeType, "image/jpeg");
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: jpegBytes,
        declaredMimeType: "image/png",
        userId: "user_1",
        projectId: "proj_1",
      }),
    /does not match declared MIME type/
  );

  const oversized = new Uint8Array(MAX_MEDIA_UPLOAD_BYTES + 1);
  assert.throws(
    () =>
      validateAndBuildMediaObject({
        bytes: oversized,
        declaredMimeType: "image/png",
        userId: "user_1",
        projectId: "proj_1",
      }),
    /5MB upload limit/
  );
});

test("Vercel Blob adapter sets x-access: private and proxies reads with bearer token", async () => {
  const adapter = createVercelBlobStorageAdapter("test-blob-token");
  assert.equal(adapter.isPersistent, true);

  // Verify source explicitly passes x-access: private on PUT and Authorization on GET
  const src = fs.readFileSync(path.join(ROOT, "src/lib/mediaStorage.ts"), "utf8");
  assert.ok(src.includes('"x-access": "private"'));
  assert.ok(src.includes("Authorization: `Bearer ${token}`"));

  // Mock fetch to verify exact REST contract & pathname isolation
  const origFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; headers?: Record<string, string> }> = [];
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers || {}) as Record<string, string>;
    calls.push({ url, method: init?.method, headers });
    if (init?.method === "PUT") {
      return new Response(
        JSON.stringify({ url: "https://store123.private.blob.vercel-storage.com/uploads/user_a/proj_a/test.png" }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    return new Response(pngBytes, { status: 200 });
  }) as typeof fetch;

  try {
    const uploaded = await adapter.putObject({
      objectKey: "uploads/user_a/proj_a/test.png",
      bytes: pngBytes,
      contentType: "image/png",
    });
    assert.equal(
      uploaded.url,
      "https://store123.private.blob.vercel-storage.com/uploads/user_a/proj_a/test.png"
    );
    assert.equal(calls[0].url, "https://blob.vercel-storage.com/uploads/user_a/proj_a/test.png");
    assert.equal(calls[0].method, "PUT");
    assert.equal(calls[0].headers?.["x-access"], "private");
    assert.equal(calls[0].headers?.["Authorization"], "Bearer test-blob-token");

    // Owner + matching project read succeeds with Authorization header
    const okRead = await adapter.readObject({
      url: uploaded.url,
      userId: "user_a",
      projectId: "proj_a",
    });
    assert.ok(okRead);
    assert.equal(okRead.contentType, "image/png");
    assert.equal(calls[1].headers?.["Authorization"], "Bearer test-blob-token");

    // Cross-user, cross-project, and non-blob arbitrary URLs are blocked BEFORE fetch()
    const countBefore = calls.length;
    assert.equal(
      await adapter.readObject({ url: uploaded.url, userId: "user_b", projectId: "proj_a" }),
      null
    );
    assert.equal(
      await adapter.readObject({ url: uploaded.url, userId: "user_a", projectId: "proj_b" }),
      null
    );
    assert.equal(
      await adapter.readObject({
        url: "https://evil.example.com/.blob.vercel-storage.com/uploads/user_a/proj_a/test.png",
        userId: "user_a",
        projectId: "proj_a",
      }),
      null
    );
    assert.equal(calls.length, countBefore);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Analytics privacy filter drops invite/admin/workspace/token routes and strips query params", async () => {
  const { filterAnalyticsEvent } = await import("../analyticsPrivacy");
  assert.equal(
    filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/invite/secret-token-123" }),
    null
  );
  assert.equal(
    filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/admin?tab=users" }),
    null
  );
  assert.equal(
    filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/dashboard" }),
    null
  );
  assert.equal(
    filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/waitlist/verify?token=abc" }),
    null
  );
  assert.equal(
    filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/waitlist/unsubscribe?token=abc" }),
    null
  );
  assert.deepEqual(
    filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/waitlist?utm_source=x" }),
    { type: "pageview", url: "https://wakeup.kavi.live/waitlist" }
  );
  const privacySrc = fs.readFileSync(path.join(ROOT, "src/app/privacy/page.tsx"), "utf8");
  assert.ok(privacySrc.includes("Vercel Web Analytics"));
  assert.ok(privacySrc.includes("Resend"));
});

test("Client media sanitization hides raw Blob and private storage URLs", () => {
  assert.equal(isInternalMediaUrl("private://uploads/u/p/a.png"), true);
  assert.equal(isInternalMediaUrl("/uploads/u/p/a.png"), true);
  assert.equal(
    isInternalMediaUrl("https://abc.public.blob.vercel-storage.com/uploads/u/p/a.png"),
    true
  );
  assert.equal(
    isInternalMediaUrl("https://abc.private.blob.vercel-storage.com/uploads/u/p/a.png"),
    true
  );
  assert.equal(isInternalMediaUrl("https://example.com/preview.png"), false);

  const sanitized = sanitizeMediaItemForClient({
    id: "med_1",
    projectId: "proj_1",
    url: "https://abc.private.blob.vercel-storage.com/uploads/u/p/a.png",
  });
  assert.equal(sanitized.url, "/api/projects/proj_1/media/med_1");

  const external = toClientMediaUrl({
    id: "med_2",
    projectId: "proj_1",
    url: "https://example.com/og.png",
  });
  assert.equal(external, "https://example.com/og.png");
});

test("Private media delivery route, admin routes, and internal machine endpoints enforce strict authorization", () => {
  const mediaRoute = fs.readFileSync(
    path.join(ROOT, "src/app/api/projects/[id]/media/[mediaId]/route.ts"),
    "utf8"
  );
  assert.ok(mediaRoute.includes("requireBetaSession"));
  assert.ok(mediaRoute.includes("project.userId !== betaGate.userId"));
  assert.ok(mediaRoute.includes("item.userId !== betaGate.userId"));
  assert.ok(mediaRoute.includes("no-store, private"));
  assert.ok(mediaRoute.includes("X-Content-Type-Options"));
  assert.ok(mediaRoute.includes("Content-Disposition"));

  // Verify every /api/admin/* route independently calls requireAdminSession()
  const adminApiDir = path.join(ROOT, "src/app/api/admin");
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  const adminRoutes = walk(adminApiDir).filter((f) => f.endsWith("route.ts"));
  assert.ok(adminRoutes.length >= 8);
  for (const routeFile of adminRoutes) {
    const content = fs.readFileSync(routeFile, "utf8");
    assert.ok(
      content.includes("requireAdminSession"),
      `Admin route missing requireAdminSession: ${routeFile}`
    );
  }

  const verifyRoute = fs.readFileSync(
    path.join(ROOT, "src/app/api/machines/internal/verify/route.ts"),
    "utf8"
  );
  assert.ok(verifyRoute.includes("verifyGatewayInternalSecret"));
  assert.ok(verifyRoute.includes("/^[a-zA-Z0-9_-]{8,64}$/"));

  const presenceRoute = fs.readFileSync(
    path.join(ROOT, "src/app/api/machines/internal/presence/route.ts"),
    "utf8"
  );
  assert.ok(presenceRoute.includes("verifyGatewayInternalSecret"));
  assert.ok(presenceRoute.includes("application/json"));
});
