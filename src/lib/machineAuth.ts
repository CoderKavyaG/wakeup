import crypto from "crypto";
import { isAllowedCapability, MachineCapability } from "./machineProtocol";

/**
 * Filter a persisted machine capability list against the strict protocol allowlist
 * without any implicit wildcard expansion (e.g. "machine.snapshot" never grants other capabilities).
 */
export function filterAuthorizedCapabilities(capabilities: unknown): MachineCapability[] {
  if (!Array.isArray(capabilities)) {
    return [];
  }
  const seen = new Set<MachineCapability>();
  const out: MachineCapability[] = [];
  for (const cap of capabilities) {
    if (typeof cap === "string" && isAllowedCapability(cap) && !seen.has(cap)) {
      seen.add(cap);
      out.push(cap);
    }
  }
  return out;
}

/**
 * Strictly authorize whether a machine record is permitted to execute `action`.
 */
export function canExecuteMachineCapability(
  capabilities: unknown,
  action: string
): boolean {
  if (!isAllowedCapability(action)) {
    return false;
  }
  return filterAuthorizedCapabilities(capabilities).includes(action);
}

/**
 * Validate and canonicalize a PEM-encoded Ed25519 SPKI public key.
 */
export function validateEd25519PublicKeyPem(
  input: unknown
): { ok: true; publicKey: string } | { ok: false; error: string } {
  if (typeof input !== "string" || !input.includes("BEGIN PUBLIC KEY")) {
    return { ok: false, error: "Valid Ed25519 publicKey PEM is required" };
  }
  try {
    const keyObj = crypto.createPublicKey(input);
    if (keyObj.asymmetricKeyType !== "ed25519") {
      return { ok: false, error: "Only Ed25519 public keys are accepted" };
    }
    const normalized = keyObj.export({ type: "spki", format: "pem" }).toString();
    return { ok: true, publicKey: normalized };
  } catch {
    return { ok: false, error: "Malformed Ed25519 publicKey PEM" };
  }
}
