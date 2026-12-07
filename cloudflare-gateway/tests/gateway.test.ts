import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { SELF, fetchMock } from "cloudflare:test";
import { parseSpkiPemToDer, verifyEd25519Signature, constantTimeSecretEquals } from "../src/crypto";
import { isValidDeviceId, validateCommandRequest } from "../src/protocol";

const TEST_SECRET = "test-gateway-internal-secret-32-bytes";
const TEST_DEVICE_ID = "mach_test_0001";

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function spkiToPem(spki: ArrayBuffer): string {
  const b64 = arrayBufferToBase64(spki);
  const lines = b64.match(/.{1,64}/g) || [];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

async function generateEd25519TestIdentity() {
  const kp = (await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"])) as CryptoKeyPair;
  const spki = (await crypto.subtle.exportKey("spki", kp.publicKey)) as ArrayBuffer;
  return {
    privateKey: kp.privateKey,
    publicKeyPem: spkiToPem(spki),
  };
}

async function signNonceWebCrypto(privateKey: CryptoKey, nonce: string): Promise<string> {
  const sig = await crypto.subtle.sign(
    "Ed25519",
    privateKey,
    new TextEncoder().encode(nonce)
  );
  return arrayBufferToBase64(sig);
}

describe("Cloudflare Gateway Crypto & Protocol", () => {
  it("parses valid Ed25519 SPKI PEM and verifies signatures", async () => {
    const id = await generateEd25519TestIdentity();
    const der = parseSpkiPemToDer(id.publicKeyPem);
    expect(der).not.toBeNull();
    expect(der!.byteLength).toBe(44);

    const nonce = "a".repeat(64);
    const sig = await signNonceWebCrypto(id.privateKey, nonce);
    expect(await verifyEd25519Signature(id.publicKeyPem, nonce, sig)).toBe(true);
    expect(await verifyEd25519Signature(id.publicKeyPem, "wrong-nonce", sig)).toBe(false);
  });

  it("rejects malformed PEM, invalid base64, and bad deviceIds", async () => {
    expect(parseSpkiPemToDer("not-a-pem")).toBeNull();
    expect(parseSpkiPemToDer("-----BEGIN PUBLIC KEY-----\n***invalid***\n-----END PUBLIC KEY-----")).toBeNull();
    expect(await verifyEd25519Signature("bad", "nonce", "bad")).toBe(false);

    expect(isValidDeviceId("mach_test_0001")).toBe(true);
    expect(isValidDeviceId("../etc/passwd")).toBe(false);
    expect(isValidDeviceId("short")).toBe(false);
    expect(isValidDeviceId("a".repeat(65))).toBe(false);
    expect(isValidDeviceId("a".repeat(64))).toBe(true);
    expect(await constantTimeSecretEquals("abc", "abc")).toBe(true);
    expect(await constantTimeSecretEquals("abc", "abd")).toBe(false);
    expect(await constantTimeSecretEquals("abc", "abcd")).toBe(false);

    // Truncated / non-44-byte SPKI PEM rejected
    expect(parseSpkiPemToDer("-----BEGIN PUBLIC KEY-----\nAQID\n-----END PUBLIC KEY-----")).toBeNull();
  });

  it("validates command requests and capability allowlist", () => {
    expect(
      validateCommandRequest({
        deviceId: TEST_DEVICE_ID,
        action: "machine.snapshot",
        payload: {},
      }).ok
    ).toBe(true);

    expect(
      validateCommandRequest({
        deviceId: TEST_DEVICE_ID,
        action: "shell.exec",
        payload: {},
      }).ok
    ).toBe(false);
  });
});

describe("Cloudflare Worker + Durable Object Integration", () => {
  beforeEach(() => {
    fetchMock.activate();
    fetchMock.disableNetConnect();
  });

  afterEach(() => {
    fetchMock.deactivate();
  });

  it("rejects unauthorized /internal/* and malformed /ws requests at Worker edge", async () => {
    const health = await SELF.fetch("https://gateway.example/health");
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { ok: boolean; runtime: string };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.runtime).toBe("cloudflare-workers");

    const unauth = await SELF.fetch("https://gateway.example/internal/presence?deviceIds=mach_test_0001");
    expect(unauth.status).toBe(403);

    const unauthRevoke = await SELF.fetch("https://gateway.example/internal/revoke", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceId: "mach_test_0001" }),
    });
    expect(unauthRevoke.status).toBe(403);

    const noUpgrade = await SELF.fetch("https://gateway.example/ws?deviceId=mach_test_0001");
    expect(noUpgrade.status).toBe(426);

    const missingId = await SELF.fetch("https://gateway.example/ws", {
      headers: { Upgrade: "websocket" },
    });
    expect(missingId.status).toBe(400);

    const badId = await SELF.fetch("https://gateway.example/ws?deviceId=../bad", {
      headers: { Upgrade: "websocket" },
    });
    expect(badId.status).toBe(400);

    const longId = await SELF.fetch(`https://gateway.example/ws?deviceId=${"a".repeat(65)}`, {
      headers: { Upgrade: "websocket" },
    });
    expect(longId.status).toBe(400);
  });
});
