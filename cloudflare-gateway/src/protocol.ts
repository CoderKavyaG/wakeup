export const PROTOCOL_VERSION = 1;
export const MAX_MESSAGE_BYTES = 512 * 1024;
export const MAX_REVOKE_BYTES = 16 * 1024;
export const HEARTBEAT_TIMEOUT_MS = 90_000;
export const AUTH_TIMEOUT_MS = 10_000;

export const MACHINE_CAPABILITIES = [
  "machine.snapshot",
  "machine.health",
  "ports.list",
  "processes.stop",
  "workspace.read",
  "workspace.open",
  "workspace.launchScript",
  "workspace.register",
  "workspace.scan",
  "workspace.pickFolder",
  "workspace.readTopicFiles",
  "workspace.writeContext",
  "application.launch",
] as const;

export type MachineCapability = (typeof MACHINE_CAPABILITIES)[number];

const CAPABILITY_SET = new Set<string>(MACHINE_CAPABILITIES);
const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export function isValidDeviceId(value: unknown): value is string {
  return typeof value === "string" && DEVICE_ID_REGEX.test(value.trim());
}

export function isAllowedCapability(action: unknown): action is MachineCapability {
  return typeof action === "string" && CAPABILITY_SET.has(action);
}

export interface AuthResponseMessage {
  deviceId: string;
  signature: string;
  agentVersion: string;
  platform: string;
  hostname: string;
  capabilities: MachineCapability[];
}

export function validateAuthResponse(
  msg: unknown
): { ok: true; value: AuthResponseMessage } | { ok: false; error: string } {
  if (!msg || typeof msg !== "object") {
    return { ok: false, error: "Invalid message" };
  }
  const m = msg as Record<string, unknown>;
  if (m.type !== "auth.response") {
    return { ok: false, error: "Expected auth.response" };
  }
  if (m.protocolVersion !== PROTOCOL_VERSION) {
    return { ok: false, error: `Unsupported protocol version: ${String(m.protocolVersion)}` };
  }
  if (!isValidDeviceId(m.deviceId)) {
    return { ok: false, error: "Invalid deviceId" };
  }
  if (typeof m.signature !== "string" || !m.signature.trim() || m.signature.length > 512) {
    return { ok: false, error: "Missing or invalid signature" };
  }
  if (!Array.isArray(m.capabilities)) {
    return { ok: false, error: "Capabilities must be an array" };
  }

  const capabilities = Array.from(
    new Set(m.capabilities.filter((c): c is MachineCapability => isAllowedCapability(c)))
  );

  return {
    ok: true,
    value: {
      deviceId: (m.deviceId as string).trim(),
      signature: m.signature.trim(),
      agentVersion:
        typeof m.agentVersion === "string" && m.agentVersion.length <= 64
          ? m.agentVersion
          : "2.0.0",
      platform:
        typeof m.platform === "string" && m.platform.length <= 64
          ? m.platform
          : "unknown",
      hostname:
        typeof m.hostname === "string" && m.hostname.length <= 128
          ? m.hostname
          : "unknown",
      capabilities,
    },
  };
}

export interface CommandRequestValue {
  deviceId: string;
  action: MachineCapability;
  payload: Record<string, unknown>;
  timeoutMs: number;
}

export function validateCommandRequest(
  body: unknown
): { ok: true; value: CommandRequestValue } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid body" };
  }
  const b = body as Record<string, unknown>;
  if (!isValidDeviceId(b.deviceId)) {
    return { ok: false, error: "Invalid deviceId" };
  }
  if (!isAllowedCapability(b.action)) {
    return { ok: false, error: `Action "${String(b.action)}" is not permitted` };
  }
  if (
    b.payload !== undefined &&
    (typeof b.payload !== "object" || b.payload === null || Array.isArray(b.payload))
  ) {
    return { ok: false, error: "Payload must be a JSON object" };
  }
  const maxTimeout = b.action === "workspace.pickFolder" ? 60_000 : 30_000;
  const rawTimeout = Number(b.timeoutMs);
  const timeoutMs = Math.min(
    Math.max(Number.isFinite(rawTimeout) ? rawTimeout : 12_000, 1_000),
    maxTimeout
  );

  return {
    ok: true,
    value: {
      deviceId: (b.deviceId as string).trim(),
      action: b.action,
      payload: (b.payload as Record<string, unknown>) || {},
      timeoutMs,
    },
  };
}
