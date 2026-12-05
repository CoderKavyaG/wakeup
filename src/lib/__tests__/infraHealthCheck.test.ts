import test from "node:test";
import assert from "node:assert/strict";
import {
  checkInfrastructureLink,
  classifyStoredLinkStatus,
  validateTargetUrl,
} from "../infraHealthCheck";

function mockResponse(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers });
}

test("1. Successful HTTP 200 response returns healthy", async () => {
  const result = await checkInfrastructureLink(
    { url: "https://example.com", type: "production" },
    {
      fetchFn: async () => mockResponse(200),
    }
  );
  assert.equal(result.healthState, "healthy");
  assert.equal(result.httpStatus, 200);
  assert.equal(result.label, "Healthy");
});

test("2. HTTP 404 on normal HTTP service returns degraded (not found)", async () => {
  const result = await checkInfrastructureLink(
    { url: "https://example.com/missing", type: "api" },
    {
      fetchFn: async () => mockResponse(404),
    }
  );
  assert.equal(result.healthState, "degraded");
  assert.equal(result.httpStatus, 404);
  assert.match(result.label, /404/);
});

test("3. HTTP 500 on normal HTTP service returns degraded", async () => {
  const result = await checkInfrastructureLink(
    { url: "https://example.com/api", type: "api" },
    {
      fetchFn: async () => mockResponse(500),
    }
  );
  assert.equal(result.healthState, "degraded");
  assert.equal(result.httpStatus, 500);
});

test("4. Connection refused returns unreachable", async () => {
  const result = await checkInfrastructureLink(
    { url: "https://example.com", type: "hosting" },
    {
      fetchFn: async () => {
        const err = new Error("connect ECONNREFUSED");
        (err as any).code = "ECONNREFUSED";
        throw err;
      },
    }
  );
  assert.equal(result.healthState, "unreachable");
  assert.equal(result.httpStatus, null);
  assert.equal(result.detail, "Connection refused");
});

test("5. Timeout (AbortError) returns unreachable", async () => {
  const result = await checkInfrastructureLink(
    { url: "https://example.com", type: "hosting" },
    {
      fetchFn: async () => {
        const err = new Error("The operation was aborted");
        err.name = "AbortError";
        throw err;
      },
    }
  );
  assert.equal(result.healthState, "unreachable");
  assert.equal(result.httpStatus, null);
  assert.equal(result.detail, "Request timed out");
});

test("6a. Safe HTTP redirect to public HTTPS URL succeeds", async () => {
  let calls = 0;
  const result = await checkInfrastructureLink(
    { url: "https://example.com", type: "production" },
    {
      fetchFn: async (input) => {
        calls++;
        if (String(input) === "https://example.com/") {
          return mockResponse(301, { location: "https://www.example.com/app" });
        }
        return mockResponse(200);
      },
    }
  );
  assert.equal(calls, 2);
  assert.equal(result.healthState, "healthy");
  assert.equal(result.httpStatus, 200);
});

test("6b. Redirect to metadata/private IP is blocked by SSRF policy", async () => {
  const result = await checkInfrastructureLink(
    { url: "https://example.com", type: "production" },
    {
      fetchFn: async () => mockResponse(302, { location: "http://169.254.169.254/latest/meta-data" }),
    }
  );
  assert.equal(result.healthState, "unauthorized");
  assert.equal(result.httpStatus, null);
  assert.match(result.detail, /Redirect blocked/);
});

test("7. GitHub repository checks distinguish 200, 403, and 404", async () => {
  const okRes = await checkInfrastructureLink(
    { url: "https://github.com/coderkavyag/wakeup", type: "repository" },
    { fetchFn: async () => mockResponse(200) }
  );
  assert.equal(okRes.healthState, "healthy");
  assert.equal(okRes.httpStatus, 200);

  const authRes = await checkInfrastructureLink(
    { url: "https://github.com/coderkavyag/wakeup", type: "repository" },
    { fetchFn: async () => mockResponse(403) }
  );
  assert.equal(authRes.healthState, "unauthorized");
  assert.equal(authRes.httpStatus, 403);

  const missingRes = await checkInfrastructureLink(
    { url: "https://github.com/coderkavyag/missing-repo", type: "repository" },
    { fetchFn: async () => mockResponse(404) }
  );
  assert.equal(missingRes.healthState, "degraded");
  assert.equal(missingRes.httpStatus, 404);
});

test("8. WebSocket gateway returning 404 on /health is classified as Reachable, not Down", async () => {
  const result = await checkInfrastructureLink(
    {
      url: "http://127.0.0.1:8080",
      label: "Machine Gateway Relay",
      provider: "Node WebSocket",
      environment: "local",
    },
    {
      requestOrigin: "http://localhost:3000",
      fetchFn: async () => mockResponse(404),
    }
  );
  assert.equal(result.healthState, "reachable");
  assert.equal(result.httpStatus, 404);
  assert.equal(result.label, "Reachable");

  const stored = classifyStoredLinkStatus({
    url: "http://127.0.0.1:8080",
    label: "Machine Gateway Relay",
    provider: "Node WebSocket",
    lastStatus: 404,
  });
  assert.equal(stored.healthState, "reachable");
});

test("9. Gateway /health returning 200 OK is classified as Healthy", async () => {
  let requestedUrl = "";
  const result = await checkInfrastructureLink(
    {
      url: "ws://127.0.0.1:8080",
      label: "Machine Gateway Relay",
      provider: "Node WebSocket",
      environment: "local",
    },
    {
      requestOrigin: "http://localhost:3000",
      fetchFn: async (input) => {
        requestedUrl = String(input);
        return mockResponse(200);
      },
    }
  );
  assert.equal(requestedUrl, "http://127.0.0.1:8080/health");
  assert.equal(result.healthState, "healthy");
  assert.equal(result.httpStatus, 200);
});

test("10. Local development self-ping returns healthy without blocking fetch", async () => {
  let fetchCalled = false;
  const result = await checkInfrastructureLink(
    {
      url: "http://localhost:3000",
      label: "Wakeup Local App",
      provider: "Next.js",
      environment: "local",
    },
    {
      requestOrigin: "http://localhost:3000",
      fetchFn: async () => {
        fetchCalled = true;
        return mockResponse(504);
      },
    }
  );
  assert.equal(fetchCalled, false);
  assert.equal(result.healthState, "healthy");
  assert.equal(result.httpStatus, 200);
});

test("11. SSRF rejection blocks metadata, private IPs, and untrusted loopback", async () => {
  const blockedUrls = [
    { url: "http://169.254.169.254/latest/meta-data", env: "production" },
    { url: "http://[::ffff:169.254.169.254]/latest/meta-data", env: "production" },
    { url: "http://[::ffff:127.0.0.1]/", env: "production" },
    { url: "http://10.0.0.5:8080", env: "local" },
    { url: "http://192.168.1.10", env: "production" },
    { url: "http://[::1]:3000", env: "production" },
    { url: "http://localhost:3000", env: "production" },
  ];

  for (const item of blockedUrls) {
    const check = validateTargetUrl(
      item.url,
      { url: item.url, environment: item.env },
      "http://localhost:3000"
    );
    assert.equal(check.ok, false, `Expected ${item.url} (env=${item.env}) to be blocked`);
  }
});

test("12. Invalid URL and unsafe protocols are rejected", async () => {
  for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "ftp://example.com", "not-a-url"]) {
    const result = await checkInfrastructureLink({ url: bad });
    assert.notEqual(result.healthState, "healthy");
    assert.equal(result.httpStatus, null);
  }
  const empty = await checkInfrastructureLink({ url: "" });
  assert.equal(empty.healthState, "not_configured");
});
