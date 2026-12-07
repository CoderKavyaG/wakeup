import { MachineGatewayDO, type Env } from "./do";
import { RateLimiterDO } from "./rate-limiter";
import { constantTimeSecretEquals } from "./crypto";
import { MAX_MESSAGE_BYTES, MAX_REVOKE_BYTES, isValidDeviceId } from "./protocol";

export { MachineGatewayDO, RateLimiterDO };

const STARTED_AT = Date.now();
const WS_IP_WINDOW_MS = 60_000;
const WS_IP_MAX_ATTEMPTS = 30;

async function checkWsUpgradeRateLimit(ip: string, env: Env): Promise<boolean> {
  if (!env.RATE_LIMITER_DO) return false;
  const stub = env.RATE_LIMITER_DO.get(env.RATE_LIMITER_DO.idFromName(`ws:${ip}`));
  const res = await stub.fetch(
    `https://rl.internal/check?limit=${WS_IP_MAX_ATTEMPTS}&windowMs=${WS_IP_WINDOW_MS}`
  );
  return res.ok;
}

function getClientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

async function verifyInternalRequest(request: Request, env: Env): Promise<boolean> {
  const provided = request.headers.get("x-gateway-secret");
  return constantTimeSecretEquals(provided, env.GATEWAY_INTERNAL_SECRET);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/health" || url.pathname === "/ready")) {
      return Response.json({
        ok: true,
        service: "wakeup-machine-gateway",
        runtime: "cloudflare-workers",
        version: "2.1.0",
        uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
      });
    }

    if (url.pathname === "/ws") {
      if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return Response.json({ error: "websocket_upgrade_required" }, { status: 426 });
      }

      const deviceId =
        url.searchParams.get("deviceId")?.trim() ||
        request.headers.get("x-device-id")?.trim() ||
        "";

      if (!deviceId) {
        return Response.json(
          { error: "missing_device_id", minProtocolVersion: 1 },
          { status: 400 }
        );
      }

      if (!isValidDeviceId(deviceId)) {
        return Response.json({ error: "invalid_device_id" }, { status: 400 });
      }

      if (!(await checkWsUpgradeRateLimit(getClientIp(request), env))) {
        return Response.json({ error: "too_many_requests" }, { status: 429 });
      }

      const stub = env.MACHINE_GATEWAY_DO.get(env.MACHINE_GATEWAY_DO.idFromName(deviceId));
      const doUrl = new URL(request.url);
      doUrl.searchParams.set("deviceId", deviceId);
      return stub.fetch(new Request(doUrl.toString(), request));
    }

    if (!url.pathname.startsWith("/internal/")) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    if (!(await verifyInternalRequest(request, env))) {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }

    if (request.method === "GET" && url.pathname === "/internal/presence") {
      const idsParam = url.searchParams.get("deviceIds") || "";
      const ids = idsParam
        .split(",")
        .map((s) => s.trim())
        .filter((s) => isValidDeviceId(s))
        .slice(0, 50);

      const entries = await Promise.all(
        ids.map(async (id) => {
          const stub = env.MACHINE_GATEWAY_DO.get(env.MACHINE_GATEWAY_DO.idFromName(id));
          const res = await stub.fetch(
            `https://do.internal/internal/presence?deviceId=${encodeURIComponent(id)}`
          );
          const data = await res.json().catch(() => ({ deviceId: id, online: false, state: "offline" }));
          return [id, data] as const;
        })
      );

      return Response.json({ presence: Object.fromEntries(entries) });
    }

    if (request.method === "POST" && url.pathname === "/internal/revoke") {
      const contentType = request.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return Response.json({ error: "unsupported_media_type" }, { status: 415 });
      }
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_REVOKE_BYTES) {
        return Response.json({ error: "payload_too_large" }, { status: 413 });
      }

      let parsed: { deviceId?: unknown };
      try {
        parsed = JSON.parse(raw || "{}");
      } catch {
        return Response.json({ error: "invalid_json" }, { status: 400 });
      }

      if (!isValidDeviceId(parsed.deviceId)) {
        return Response.json({ error: "invalid_device_id" }, { status: 400 });
      }
      const deviceId = parsed.deviceId.trim();
      const stub = env.MACHINE_GATEWAY_DO.get(env.MACHINE_GATEWAY_DO.idFromName(deviceId));
      return stub.fetch("https://do.internal/internal/revoke", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
    }

    if (request.method === "POST" && url.pathname === "/internal/command") {
      const contentType = request.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return Response.json({ error: "unsupported_media_type" }, { status: 415 });
      }
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_MESSAGE_BYTES) {
        return Response.json({ error: "payload_too_large" }, { status: 413 });
      }

      let parsed: { deviceId?: unknown };
      try {
        parsed = JSON.parse(raw || "{}");
      } catch {
        return Response.json({ error: "invalid_json" }, { status: 400 });
      }

      if (!isValidDeviceId(parsed.deviceId)) {
        return Response.json({ error: "invalid_device_id" }, { status: 400 });
      }
      const deviceId = parsed.deviceId.trim();
      const stub = env.MACHINE_GATEWAY_DO.get(env.MACHINE_GATEWAY_DO.idFromName(deviceId));
      return stub.fetch("https://do.internal/internal/command", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: raw,
      });
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  },
};
