import crypto from "node:crypto";

/**
 * Verifies Resend / Svix webhook signatures using HMAC-SHA256 and timingSafeEqual.
 * Supports `whsec_` base64-encoded secrets as issued by Resend.
 */
export function verifyResendWebhookSignature(input: {
  payload: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  secret: string | undefined;
  nowMs?: number;
}): boolean {
  const { payload, svixId, svixTimestamp, svixSignature, secret, nowMs = Date.now() } = input;
  if (!secret || !svixId || !svixTimestamp || !svixSignature) {
    return false;
  }

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowMs / 1000 - tsNum) > 300) {
    return false;
  }

  const rawKey = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const keyBytes = Buffer.from(rawKey, "base64");
  if (keyBytes.length === 0) {
    return false;
  }

  const signedContent = `${svixId}.${svixTimestamp}.${payload}`;
  const expected = crypto
    .createHmac("sha256", keyBytes)
    .update(signedContent, "utf8")
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");

  const candidates = svixSignature.split(" ").map((part) => {
    const idx = part.indexOf(",");
    return idx >= 0 ? part.slice(idx + 1) : part;
  });

  for (const sig of candidates) {
    const sigBuf = Buffer.from(sig, "utf8");
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return true;
    }
  }

  return false;
}
