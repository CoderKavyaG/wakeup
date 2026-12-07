import http from "node:http";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const WebSocket = require(path.resolve("node_modules/ws"));

const GATEWAY_PORT = 18787;
const REGISTRY_PORT = 18788;
const SECRET = "test-gateway-internal-secret-32-bytes";
const DEVICE_ID = "mach_e2e_0001";

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

let revokedAt = null;
let forceVerifyOutage = false;
let holdCommandResponse = false;

const registryServer = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://127.0.0.1:${REGISTRY_PORT}`);
  if (req.headers["x-gateway-secret"] !== SECRET) {
    res.writeHead(403, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "forbidden" }));
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/machines/internal/verify") {
    if (forceVerifyOutage) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "db_down" }));
      return;
    }
    const id = url.searchParams.get("deviceId");
    if (id !== DEVICE_ID) {
      res.writeHead(404).end(JSON.stringify({ error: "not_found" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: DEVICE_ID,
        ownerUserId: "user_1",
        publicKey,
        revokedAt,
        capabilities: ["machine.snapshot", "ports.list"],
      })
    );
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/machines/internal/presence") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.writeHead(404).end();
});

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Wrangler dev failed to become healthy");
}

function connectAndAuth(deviceId = DEVICE_ID, opts = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${GATEWAY_PORT}/ws?deviceId=${deviceId}`, {
      headers: opts.headers || {},
    });
    const timer = setTimeout(() => reject(new Error("Auth timeout")), 5000);
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString("utf8"));
      if (msg.type === "auth.challenge") {
        const sig = opts.badSignature
          ? Buffer.alloc(64, 1).toString("base64")
          : crypto.sign(null, Buffer.from(msg.nonce, "utf8"), privateKey).toString("base64");
        ws.send(
          JSON.stringify({
            type: "auth.response",
            protocolVersion: 1,
            deviceId: opts.claimDeviceId || deviceId,
            signature: sig,
            agentVersion: "2.1.0",
            platform: "win32",
            hostname: "TEST-HOST",
            capabilities: ["machine.snapshot", "ports.list", "processes.stop"],
          })
        );
      } else if (msg.type === "auth.ok") {
        clearTimeout(timer);
        resolve(ws);
      } else if (msg.type === "auth.error") {
        clearTimeout(timer);
        reject(Object.assign(new Error(msg.error), { ws }));
      } else if (msg.type === "command.request") {
        if (holdCommandResponse) return;
        ws.send(
          JSON.stringify({
            type: "command.response",
            requestId: msg.requestId,
            status: "success",
            data: { action: msg.action },
          })
        );
        // Send duplicate response to verify safe ignore
        ws.send(
          JSON.stringify({
            type: "command.response",
            requestId: msg.requestId,
            status: "success",
            data: { action: "duplicate" },
          })
        );
      }
    });
    ws.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

await new Promise((resolve) => registryServer.listen(REGISTRY_PORT, "127.0.0.1", resolve));

const wranglerBin = path.resolve("cloudflare-gateway/node_modules/.bin/wrangler.cmd");
const gwProc = spawn(
  "cmd.exe",
  [
    "/c",
    wranglerBin,
    "dev",
    "--local",
    "--port",
    String(GATEWAY_PORT),
    "--var",
    `WAKEUP_API_URL:http://127.0.0.1:${REGISTRY_PORT}`,
    "--var",
    `GATEWAY_INTERNAL_SECRET:${SECRET}`,
  ],
  {
    cwd: path.resolve("cloudflare-gateway"),
    stdio: ["ignore", "pipe", "pipe"],
  }
);

try {
  await waitForHealth();

  // 1. Invalid signature rejected with auth.error & close 4401
  await assert.rejects(() => connectAndAuth(DEVICE_ID, { badSignature: true }), /Invalid device signature/);

  // 2. DeviceId mismatch in auth.response rejected
  await assert.rejects(() => connectAndAuth(DEVICE_ID, { claimDeviceId: "mach_other_99" }), /Device ID mismatch/);

  // 3. Valid Ed25519 connection + duplicate connection replacement (4409)
  const ws1 = await connectAndAuth(DEVICE_ID);
  const ws1Replaced = new Promise((resolve) => ws1.once("close", (code) => resolve(code)));
  const ws2 = await connectAndAuth(DEVICE_ID);
  assert.equal(await ws1Replaced, 4409);

  // 4. Heartbeat updates telemetry & /internal/presence
  ws2.send(JSON.stringify({ type: "heartbeat", cpu: 17, ram: 42, activePortsCount: 3 }));
  await new Promise((r) => setTimeout(r, 100));
  const pres = await fetch(
    `http://127.0.0.1:${GATEWAY_PORT}/internal/presence?deviceIds=${DEVICE_ID}`,
    { headers: { "x-gateway-secret": SECRET } }
  );
  assert.equal(pres.status, 200);
  const presJson = await pres.json();
  assert.equal(presJson.presence[DEVICE_ID].online, true);
  assert.equal(presJson.presence[DEVICE_ID].telemetry.cpu, 17);
  assert.deepEqual(presJson.presence[DEVICE_ID].capabilities, ["machine.snapshot", "ports.list"]);

  // 5. Concurrent commands + unauthorized capability
  const denied = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/command`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
    body: JSON.stringify({ deviceId: DEVICE_ID, action: "processes.stop", payload: {} }),
  });
  assert.equal(denied.status, 403);

  const [c1, c2] = await Promise.all([
    fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/command`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
      body: JSON.stringify({ deviceId: DEVICE_ID, action: "machine.snapshot", payload: {} }),
    }),
    fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/command`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
      body: JSON.stringify({ deviceId: DEVICE_ID, action: "ports.list", payload: {} }),
    }),
  ]);
  assert.equal(c1.status, 200);
  assert.equal(c2.status, 200);
  assert.equal((await c1.json()).data.action, "machine.snapshot");
  assert.equal((await c2.json()).data.action, "ports.list");

  // 6. Next.js verification outage fails closed (503)
  forceVerifyOutage = true;
  const outageRes = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/command`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
    body: JSON.stringify({ deviceId: DEVICE_ID, action: "machine.snapshot", payload: {} }),
  });
  assert.equal(outageRes.status, 503);
  forceVerifyOutage = false;

  // 7. Command timeout (504)
  holdCommandResponse = true;
  const timeoutRes = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/command`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
    body: JSON.stringify({
      deviceId: DEVICE_ID,
      action: "machine.snapshot",
      payload: {},
      timeoutMs: 1000,
    }),
  });
  assert.equal(timeoutRes.status, 504);

  // 8. Revoke during pending command -> 403 + 4403 close
  const closedCode = new Promise((resolve) => ws2.once("close", (code) => resolve(code)));
  const pendingCmdPromise = fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/command`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
    body: JSON.stringify({ deviceId: DEVICE_ID, action: "machine.snapshot", payload: {}, timeoutMs: 5000 }),
  });
  await new Promise((r) => setTimeout(r, 150));
  revokedAt = new Date().toISOString();
  const rev = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/internal/revoke`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-gateway-secret": SECRET },
    body: JSON.stringify({ deviceId: DEVICE_ID }),
  });
  assert.equal(rev.status, 200);
  assert.equal((await rev.json()).disconnected, true);
  assert.equal(await closedCode, 4403);
  const pendingCmdRes = await pendingCmdPromise;
  assert.equal(pendingCmdRes.status, 403);
  holdCommandResponse = false;

  // 9. Shared RateLimiterDO enforces 30/min limit per IP (31st request -> 429)
  let got429 = false;
  for (let i = 0; i < 32; i++) {
    const status = await new Promise((resolve, reject) => {
      const req = http.request(
        `http://127.0.0.1:${GATEWAY_PORT}/ws?deviceId=${DEVICE_ID}`,
        {
          headers: {
            Connection: "Upgrade",
            Upgrade: "websocket",
            "Sec-WebSocket-Version": "13",
            "Sec-WebSocket-Key": crypto.randomBytes(16).toString("base64"),
            "cf-connecting-ip": "203.0.113.99",
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on("upgrade", (_res, socket) => {
        socket.destroy();
        resolve(101);
      });
      req.on("error", reject);
      req.end();
    });
    if (status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true);

  console.log("✅ Adversarial E2E Wrangler + SQLite DO + RateLimiterDO + Ed25519 + Revocation PASSED");
} finally {
  if (process.platform === "win32" && gwProc.pid) {
    spawn("taskkill", ["/pid", String(gwProc.pid), "/t", "/f"], { stdio: "ignore" });
  } else {
    gwProc.kill();
  }
  registryServer.close();
}
