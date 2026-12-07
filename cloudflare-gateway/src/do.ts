import { DurableObject } from "cloudflare:workers";
import {
  AUTH_TIMEOUT_MS,
  HEARTBEAT_TIMEOUT_MS,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  isAllowedCapability,
  validateAuthResponse,
  validateCommandRequest,
  type MachineCapability,
} from "./protocol";
import { generateNonceHex, verifyEd25519Signature } from "./crypto";

import type { RateLimiterDO } from "./rate-limiter";

export interface Env {
  MACHINE_GATEWAY_DO: DurableObjectNamespace<MachineGatewayDO>;
  RATE_LIMITER_DO: DurableObjectNamespace<RateLimiterDO>;
  WAKEUP_API_URL: string;
  GATEWAY_INTERNAL_SECRET: string;
}

export interface DeviceRecord {
  id: string;
  ownerUserId: string;
  publicKey: string;
  revokedAt: string | null;
  capabilities: string[];
}

export interface SocketAttachment {
  nonce: string;
  issuedAt: number;
  authenticated: boolean;
  deviceId: string | null;
  expectedDeviceId: string;
  agentVersion?: string;
  platform?: string;
  hostname?: string;
  capabilities?: MachineCapability[];
  connectedAt?: number;
  lastHeartbeatAt?: number;
  lastDbPresenceSyncAt?: number;
  telemetry?: {
    cpu?: number;
    ram?: number;
    activePortsCount?: number;
  };
}

interface PendingCommand {
  deviceId: string;
  expiresAt: number;
  resolve: (msg: Record<string, unknown>) => void;
  reject: (err: Error & { statusCode?: number; code?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

const REGISTRY_TIMEOUT_MS = 5_000;

export async function fetchDeviceFromRegistry(
  deviceId: string,
  env: Env
): Promise<DeviceRecord | null> {
  const baseUrl = (env.WAKEUP_API_URL || "").replace(/\/$/, "");
  if (!baseUrl || !env.GATEWAY_INTERNAL_SECRET) {
    return null;
  }
  const res = await fetch(
    `${baseUrl}/api/machines/internal/verify?deviceId=${encodeURIComponent(deviceId)}`,
    {
      headers: { "x-gateway-secret": env.GATEWAY_INTERNAL_SECRET },
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    }
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Registry verification HTTP ${res.status}`);
  }
  return (await res.json()) as DeviceRecord;
}

export async function reportPresenceToRegistry(
  deviceId: string,
  state: "online" | "offline",
  env: Env,
  meta: { agentVersion?: string; platform?: string; hostname?: string } = {}
): Promise<void> {
  const baseUrl = (env.WAKEUP_API_URL || "").replace(/\/$/, "");
  if (!baseUrl || !env.GATEWAY_INTERNAL_SECRET) return;
  try {
    await fetch(`${baseUrl}/api/machines/internal/presence`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-gateway-secret": env.GATEWAY_INTERNAL_SECRET,
      },
      body: JSON.stringify({ deviceId, state, ...meta }),
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
  } catch {
    // Presence sync is best-effort telemetry; Neon remains authoritative on verify.
  }
}

export class MachineGatewayDO extends DurableObject<Env> {
  private pendingCommands = new Map<string, PendingCommand>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private getAuthenticatedSocket(deviceId?: string): {
    ws: WebSocket;
    att: SocketAttachment;
  } | null {
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att && att.authenticated && (!deviceId || att.deviceId === deviceId)) {
        return { ws, att };
      }
    }
    return null;
  }

  private rejectAllPending(message: string, statusCode = 503, code = "device_offline"): void {
    for (const [reqId, pending] of this.pendingCommands.entries()) {
      clearTimeout(pending.timer);
      this.pendingCommands.delete(reqId);
      void this.ctx.storage.delete(`cmd:${reqId}`);
      const err = new Error(message) as Error & { statusCode?: number; code?: string };
      err.statusCode = statusCode;
      err.code = code;
      pending.reject(err);
    }
  }

  private disconnectAllSockets(code: number, reason: string): number {
    const sockets = this.ctx.getWebSockets();
    let closedCount = 0;
    for (const ws of sockets) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (att?.authenticated) closedCount += 1;
      try {
        ws.close(code, reason);
      } catch {
        // Ignore already-closed sockets
      }
    }
    return closedCount;
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as SocketAttachment | null;
      if (!att) continue;
      if (!att.authenticated && now - att.issuedAt >= AUTH_TIMEOUT_MS) {
        try {
          ws.send(JSON.stringify({ type: "auth.error", error: "Authentication timeout" }));
          ws.close(4401, "Authentication timeout");
        } catch {}
      } else if (
        att.authenticated &&
        att.lastHeartbeatAt &&
        now - att.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS
      ) {
        try {
          ws.close(4408, "Heartbeat timeout");
        } catch {}
        if (att.deviceId) {
          this.ctx.waitUntil(reportPresenceToRegistry(att.deviceId, "offline", this.env));
        }
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket" && url.pathname === "/ws") {
      const expectedDeviceId = url.searchParams.get("deviceId")?.trim() || "";
      if (!expectedDeviceId) {
        return Response.json({ error: "missing_device_id" }, { status: 400 });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const nonce = generateNonceHex(32);
      const issuedAt = Date.now();

      const attachment: SocketAttachment = {
        nonce,
        issuedAt,
        authenticated: false,
        deviceId: null,
        expectedDeviceId,
      };

      this.ctx.acceptWebSocket(server, [expectedDeviceId]);
      server.serializeAttachment(attachment);

      try {
        server.send(
          JSON.stringify({
            type: "auth.challenge",
            protocolVersion: PROTOCOL_VERSION,
            nonce,
            serverTime: issuedAt,
          })
        );
      } catch {
        try {
          server.close(1011, "Failed to send challenge");
        } catch {}
      }

      const existingAlarm = await this.ctx.storage.getAlarm();
      if (!existingAlarm || existingAlarm > issuedAt + AUTH_TIMEOUT_MS) {
        await this.ctx.storage.setAlarm(issuedAt + AUTH_TIMEOUT_MS);
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === "GET" && url.pathname === "/internal/presence") {
      const deviceId = url.searchParams.get("deviceId")?.trim() || "";
      const active = this.getAuthenticatedSocket(deviceId || undefined);
      if (!active || !active.att.lastHeartbeatAt) {
        return Response.json({ deviceId, online: false, state: "offline" });
      }
      const stale = Date.now() - active.att.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS;
      return Response.json({
        deviceId: active.att.deviceId,
        online: !stale,
        state: stale ? "offline" : "online",
        agentVersion: active.att.agentVersion,
        platform: active.att.platform,
        hostname: active.att.hostname,
        capabilities: active.att.capabilities || [],
        connectedAt: active.att.connectedAt,
        lastHeartbeatAt: active.att.lastHeartbeatAt,
        telemetry: active.att.telemetry || {},
      });
    }

    if (request.method === "POST" && url.pathname === "/internal/revoke") {
      const body = (await request.json().catch(() => ({}))) as { deviceId?: string };
      const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
      const disconnected = this.disconnectAllSockets(4403, "Device revoked by user");
      this.rejectAllPending("Machine access has been revoked", 403, "device_revoked");
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      if (deviceId) {
        this.ctx.waitUntil(reportPresenceToRegistry(deviceId, "offline", this.env));
      }
      return Response.json({ ok: true, revoked: true, disconnected: disconnected > 0 });
    }

    if (request.method === "POST" && url.pathname === "/internal/command") {
      const parsedBody = await request.json().catch(() => null);
      const validation = validateCommandRequest(parsedBody);
      if (!validation.ok) {
        return Response.json({ error: validation.error }, { status: 400 });
      }

      const { deviceId, action, payload, timeoutMs } = validation.value;
      const active = this.getAuthenticatedSocket(deviceId);
      if (!active || active.ws.readyState !== WebSocket.OPEN) {
        return Response.json(
          { error: "Machine is currently offline", code: "device_offline" },
          { status: 503 }
        );
      }

      const currentCapabilities = active.att.capabilities || [];
      if (!currentCapabilities.includes(action)) {
        return Response.json(
          { error: `Device is not authorized for capability "${action}"`, code: "capability_denied" },
          { status: 403 }
        );
      }

      // Fail closed: re-verify live revocation & capabilities against Neon before dispatching
      let freshRecord: DeviceRecord | null;
      try {
        freshRecord = await fetchDeviceFromRegistry(deviceId, this.env);
      } catch {
        return Response.json(
          { error: "Unable to verify device authorization", code: "verification_unavailable" },
          { status: 503 }
        );
      }

      if (!freshRecord || freshRecord.revokedAt) {
        this.disconnectAllSockets(4403, "Device revoked or unknown");
        this.rejectAllPending("Machine access has been revoked", 403, "device_revoked");
        return Response.json(
          { error: "Machine access has been revoked", code: "device_revoked" },
          { status: 403 }
        );
      }

      const serverCaps = Array.isArray(freshRecord.capabilities)
        ? freshRecord.capabilities.filter((c): c is MachineCapability => isAllowedCapability(c))
        : [];
      const narrowedCaps = currentCapabilities.filter((c) => serverCaps.includes(c));
      if (narrowedCaps.length !== currentCapabilities.length) {
        active.att.capabilities = narrowedCaps;
        active.ws.serializeAttachment(active.att);
      }

      if (!serverCaps.includes(action) || !narrowedCaps.includes(action)) {
        return Response.json(
          { error: `Device is not authorized for capability "${action}"`, code: "capability_denied" },
          { status: 403 }
        );
      }

      const requestId = crypto.randomUUID();
      const issuedAt = Date.now();
      const expiresAt = issuedAt + timeoutMs;

      await this.ctx.storage.put(`cmd:${requestId}`, { deviceId, expiresAt });

      const frame = JSON.stringify({
        type: "command.request",
        requestId,
        deviceId,
        action,
        payload,
        issuedAt,
        expiresAt,
      });

      try {
        const response = await new Promise<Record<string, unknown>>((resolve, reject) => {
          const timer = setTimeout(() => {
            this.pendingCommands.delete(requestId);
            void this.ctx.storage.delete(`cmd:${requestId}`);
            const err = new Error("Command timed out waiting for machine response") as Error & {
              statusCode?: number;
              code?: string;
            };
            err.statusCode = 504;
            err.code = "command_timeout";
            reject(err);
          }, timeoutMs);

          this.pendingCommands.set(requestId, { deviceId, expiresAt, resolve, reject, timer });

          try {
            active.ws.send(frame);
          } catch {
            clearTimeout(timer);
            this.pendingCommands.delete(requestId);
            void this.ctx.storage.delete(`cmd:${requestId}`);
            const err = new Error("Failed to transmit command to machine") as Error & {
              statusCode?: number;
              code?: string;
            };
            err.statusCode = 503;
            err.code = "send_failed";
            reject(err);
          }
        });

        return Response.json(response, {
          status: response.status === "success" ? 200 : 422,
        });
      } catch (err) {
        const e = err as Error & { statusCode?: number; code?: string };
        return Response.json(
          { error: e.message || "Gateway command error", code: e.code || "gateway_error" },
          { status: e.statusCode || 500 }
        );
      }
    }

    return Response.json({ error: "not_found" }, { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer): Promise<void> {
    const rawBytes =
      typeof rawMessage === "string"
        ? new TextEncoder().encode(rawMessage).byteLength
        : rawMessage.byteLength;
    if (rawBytes > MAX_MESSAGE_BYTES) {
      ws.close(1009, "Message exceeds max size");
      return;
    }

    const text =
      typeof rawMessage === "string" ? rawMessage : new TextDecoder().decode(rawMessage);
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }

    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (!att) {
      ws.close(4401, "Missing session state");
      return;
    }

    if (!att.authenticated) {
      if (Date.now() - att.issuedAt > AUTH_TIMEOUT_MS || !att.nonce) {
        ws.send(JSON.stringify({ type: "auth.error", error: "Authentication timeout" }));
        ws.close(4401, "Authentication timeout");
        return;
      }

      const parsed = validateAuthResponse(msg);
      if (!parsed.ok) {
        ws.send(JSON.stringify({ type: "auth.error", error: parsed.error }));
        ws.close(4401, parsed.error);
        return;
      }

      const { deviceId, signature, agentVersion, platform, hostname, capabilities: clientCaps } =
        parsed.value;

      if (deviceId !== att.expectedDeviceId) {
        ws.send(JSON.stringify({ type: "auth.error", error: "Device ID mismatch" }));
        ws.close(4401, "Device ID mismatch");
        return;
      }

      let deviceRecord: DeviceRecord | null;
      try {
        deviceRecord = await fetchDeviceFromRegistry(deviceId, this.env);
      } catch {
        ws.send(JSON.stringify({ type: "auth.error", error: "Verification failed" }));
        ws.close(4500, "Verification failed");
        return;
      }

      if (!deviceRecord || deviceRecord.revokedAt) {
        ws.send(
          JSON.stringify({ type: "auth.error", error: "Device not registered or revoked" })
        );
        ws.close(4403, "Device revoked or unknown");
        return;
      }

      const sigOk = await verifyEd25519Signature(deviceRecord.publicKey, att.nonce, signature);
      if (!sigOk) {
        ws.send(JSON.stringify({ type: "auth.error", error: "Invalid device signature" }));
        ws.close(4401, "Invalid signature");
        return;
      }

      const serverCaps = Array.isArray(deviceRecord.capabilities)
        ? deviceRecord.capabilities.filter((c): c is MachineCapability => isAllowedCapability(c))
        : [];
      const effectiveCapabilities = serverCaps.filter((c) => clientCaps.includes(c));

      // Replace any previous authenticated sockets for this machine
      for (const existing of this.ctx.getWebSockets()) {
        if (existing === ws) continue;
        const existingAtt = existing.deserializeAttachment() as SocketAttachment | null;
        if (existingAtt?.authenticated) {
          try {
            existing.close(4409, "Replaced by newer connection");
          } catch {}
        }
      }

      const now = Date.now();
      const updatedAtt: SocketAttachment = {
        nonce: "",
        issuedAt: att.issuedAt,
        authenticated: true,
        deviceId,
        expectedDeviceId: att.expectedDeviceId,
        agentVersion,
        platform,
        hostname,
        capabilities: effectiveCapabilities,
        connectedAt: now,
        lastHeartbeatAt: now,
        lastDbPresenceSyncAt: now,
        telemetry: {},
      };
      ws.serializeAttachment(updatedAtt);

      ws.send(JSON.stringify({ type: "auth.ok", deviceId }));
      this.ctx.waitUntil(
        reportPresenceToRegistry(deviceId, "online", this.env, {
          agentVersion,
          platform,
          hostname,
        })
      );
      return;
    }

    // Authenticated messages
    if (msg.type === "heartbeat") {
      const now = Date.now();
      const prevSync = att.lastDbPresenceSyncAt || 0;
      const prevTel = att.telemetry || {};
      att.lastHeartbeatAt = now;
      att.telemetry = {
        cpu: typeof msg.cpu === "number" ? msg.cpu : prevTel.cpu,
        ram: typeof msg.ram === "number" ? msg.ram : prevTel.ram,
        activePortsCount:
          typeof msg.activePortsCount === "number"
            ? msg.activePortsCount
            : prevTel.activePortsCount,
      };
      if (now - prevSync > 60_000 && att.deviceId) {
        att.lastDbPresenceSyncAt = now;
        this.ctx.waitUntil(
          reportPresenceToRegistry(att.deviceId, "online", this.env, {
            agentVersion: att.agentVersion,
            platform: att.platform,
            hostname: att.hostname,
          })
        );
      }
      ws.serializeAttachment(att);
      return;
    }

    if (msg.type === "command.response" && typeof msg.requestId === "string") {
      const pending = this.pendingCommands.get(msg.requestId);
      if (!pending || pending.deviceId !== att.deviceId) {
        return;
      }
      if (Date.now() > pending.expiresAt) {
        clearTimeout(pending.timer);
        this.pendingCommands.delete(msg.requestId);
        void this.ctx.storage.delete(`cmd:${msg.requestId}`);
        return;
      }
      clearTimeout(pending.timer);
      this.pendingCommands.delete(msg.requestId);
      void this.ctx.storage.delete(`cmd:${msg.requestId}`);
      pending.resolve(msg);
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as SocketAttachment | null;
    if (att?.authenticated && att.deviceId) {
      const stillConnected = this.getAuthenticatedSocket(att.deviceId);
      if (!stillConnected || stillConnected.ws === ws) {
        this.rejectAllPending("Device disconnected during command");
        void reportPresenceToRegistry(att.deviceId, "offline", this.env);
      }
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
