export const PROTOCOL_VERSION = 1;
export const MAX_MESSAGE_BYTES = 512 * 1024; // 512 KB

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

export type MachinePresence =
  | "online"
  | "reconnecting"
  | "offline"
  | "unauthorized"
  | "revoked";

export interface AuthChallengeMessage {
  type: "auth.challenge";
  protocolVersion: number;
  nonce: string;
  serverTime: number;
}

export interface AuthResponseMessage {
  type: "auth.response";
  protocolVersion: number;
  deviceId: string;
  signature: string; // Base64 Ed25519 signature of nonce
  agentVersion: string;
  platform: string;
  hostname: string;
  capabilities: MachineCapability[];
}

export interface AuthResultMessage {
  type: "auth.ok" | "auth.error";
  deviceId?: string;
  error?: string;
}

export interface HeartbeatMessage {
  type: "heartbeat";
  deviceId: string;
  timestamp: number;
  cpu?: number;
  ram?: number;
  activePortsCount?: number;
}

export interface CommandRequestMessage {
  type: "command.request";
  requestId: string;
  deviceId: string;
  action: MachineCapability;
  payload: Record<string, unknown>;
  issuedAt: number;
  expiresAt: number;
}

export interface CommandResponseMessage {
  type: "command.response";
  requestId: string;
  deviceId: string;
  status: "success" | "error";
  result: unknown;
  error: { code: string; message: string } | null;
}

export type GatewayMessage =
  | AuthChallengeMessage
  | AuthResponseMessage
  | AuthResultMessage
  | HeartbeatMessage
  | CommandRequestMessage
  | CommandResponseMessage;

export function isAllowedCapability(action: string): action is MachineCapability {
  return (MACHINE_CAPABILITIES as readonly string[]).includes(action);
}

export function isExpiredCommand(cmd: Pick<CommandRequestMessage, "expiresAt">, now = Date.now()): boolean {
  return typeof cmd.expiresAt !== "number" || now > cmd.expiresAt;
}
