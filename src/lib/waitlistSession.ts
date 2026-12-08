import crypto from "node:crypto";

export const WK_NOTICE_COOKIE = "wk_wl_notice";
export const WK_WAITLIST_LEAD_COOKIE = "wk_wl_lead";
export const WK_REF_COOKIE = "wk_ref";

export type WaitlistNoticeKind =
  | "verified"
  | "approved"
  | "rejected"
  | "verify_error";

export interface WaitlistNoticePayload {
  kind: WaitlistNoticeKind;
  message?: string;
  exp: number;
}

function getSigningSecret(): string {
  const secret =
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    "wakeup-dev-fallback-secret";
  return secret;
}

function signData(data: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(data)
    .digest("base64url");
}

function encodeSignedToken(payload: object): string {
  const json = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signData(json);
  return `${json}.${sig}`;
}

function decodeSignedToken<T extends { exp?: number }>(token: string | null | undefined): T | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [json, sig] = parts;
  if (!json || !sig) return null;
  const expected = signData(json);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(json, "base64url").toString("utf8")) as T;
    if (typeof parsed.exp === "number" && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createNoticeCookieValue(
  kind: WaitlistNoticeKind,
  message?: string,
  ttlMs = 15 * 60 * 1000
): string {
  return encodeSignedToken({
    kind,
    ...(message ? { message: message.slice(0, 240) } : {}),
    exp: Date.now() + ttlMs,
  });
}

export function verifyNoticeCookieValue(
  raw: string | null | undefined
): WaitlistNoticePayload | null {
  const parsed = decodeSignedToken<WaitlistNoticePayload>(raw);
  if (!parsed) return null;
  if (
    parsed.kind !== "verified" &&
    parsed.kind !== "approved" &&
    parsed.kind !== "rejected" &&
    parsed.kind !== "verify_error"
  ) {
    return null;
  }
  return parsed;
}

export function createLeadSessionCookieValue(
  leadId: string,
  ttlMs = 90 * 24 * 60 * 60 * 1000
): string {
  return encodeSignedToken({ leadId, exp: Date.now() + ttlMs });
}

export function verifyLeadSessionCookieValue(
  raw: string | null | undefined
): string | null {
  const parsed = decodeSignedToken<{ leadId?: string; exp?: number }>(raw);
  if (!parsed || typeof parsed.leadId !== "string" || !parsed.leadId) return null;
  return parsed.leadId;
}

export function generateReferralCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function sanitizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!/^[a-z0-9_-]{4,24}$/.test(trimmed)) return null;
  return trimmed;
}

export function buildXShareUrl(referralUrl: string): string {
  const text = `I just joined the Wakeup waitlist.\n\nOne calm developer OS for projects, focus, and your local machine.\n\nJoin here: ${referralUrl}`;
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
}

export function buildLinkedInShareUrl(referralUrl: string): string {
  const text = `I just joined the waitlist for Wakeup — a developer OS bringing projects, daily focus, and local machine control into one place.\n\nJoin with my link: ${referralUrl}`;
  return `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`;
}
