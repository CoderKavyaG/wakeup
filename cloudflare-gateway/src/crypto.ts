const PEM_HEADER = "-----BEGIN PUBLIC KEY-----";
const PEM_FOOTER = "-----END PUBLIC KEY-----";

function decodeBase64Strict(b64: string): Uint8Array | null {
  if (!b64 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) {
    return null;
  }
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Strictly parses an SPKI PEM Ed25519 public key into DER bytes.
 * Rejects malformed headers, non-base64 characters, or implausible lengths.
 */
export function parseSpkiPemToDer(publicKeyPem: string): Uint8Array | null {
  if (typeof publicKeyPem !== "string" || publicKeyPem.length > 1024) {
    return null;
  }
  const normalized = publicKeyPem.replace(/\r\n/g, "\n").trim();
  if (!normalized.startsWith(PEM_HEADER) || !normalized.endsWith(PEM_FOOTER)) {
    return null;
  }
  const inner = normalized
    .slice(PEM_HEADER.length, normalized.length - PEM_FOOTER.length)
    .replace(/\s+/g, "");
  const der = decodeBase64Strict(inner);
  // Ed25519 SPKI DER is 44 bytes (12-byte AlgorithmIdentifier prefix + 32-byte key)
  if (!der || der.byteLength !== 44) {
    return null;
  }
  return der;
}

export async function verifyEd25519Signature(
  publicKeyPem: string,
  nonce: string,
  signatureBase64: string
): Promise<boolean> {
  try {
    if (!publicKeyPem || !nonce || !signatureBase64) return false;
    const der = parseSpkiPemToDer(publicKeyPem);
    if (!der) return false;

    const sigBytes = decodeBase64Strict(signatureBase64.trim());
    if (!sigBytes || sigBytes.byteLength !== 64) {
      return false;
    }

    const key = await crypto.subtle.importKey(
      "spki",
      der.buffer as ArrayBuffer,
      { name: "Ed25519" },
      false,
      ["verify"]
    );

    const message = new TextEncoder().encode(nonce);
    return await crypto.subtle.verify("Ed25519", key, sigBytes.buffer as ArrayBuffer, message);
  } catch {
    return false;
  }
}

export function generateNonceHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Constant-time string comparison using HMAC-SHA256 digests so lengths are never leaked.
 */
export async function constantTimeSecretEquals(
  provided: string | null | undefined,
  expected: string | undefined
): Promise<boolean> {
  if (typeof provided !== "string" || typeof expected !== "string" || !expected) {
    return false;
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode("wakeup-gateway-secret-compare"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const [macA, macB] = await Promise.all([
    crypto.subtle.sign("HMAC", key, enc.encode(provided)),
    crypto.subtle.sign("HMAC", key, enc.encode(expected)),
  ]);
  const a = new Uint8Array(macA);
  const b = new Uint8Array(macB);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}
