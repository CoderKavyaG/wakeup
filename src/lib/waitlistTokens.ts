import crypto from "node:crypto";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeWaitlistEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function isValidWaitlistEmail(raw: unknown): raw is string {
  const email = normalizeWaitlistEmail(raw);
  return email.length >= 5 && email.length <= 254 && EMAIL_REGEX.test(email);
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function cleanOptionalString(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function sanitizeAttribution(input: Record<string, unknown>) {
  return {
    source: cleanOptionalString(input.source, 64) || "landing",
    utmSource: cleanOptionalString(input.utmSource, 128),
    utmMedium: cleanOptionalString(input.utmMedium, 128),
    utmCampaign: cleanOptionalString(input.utmCampaign, 128),
    referrer: cleanOptionalString(input.referrer, 512),
  };
}
