import crypto from "node:crypto";

export const TELEGRAM_LINK_PREFIX = "WAKEUP-LK-";
export const TELEGRAM_LINK_TTL_MS = 10 * 60 * 1000; // 10 minutes
const TOKEN_FORMAT_RE = /^WAKEUP-LK-([A-Za-z0-9_-]{20,64})$/;

export interface TelegramLinkStore {
  invalidateUserTokens(userId: string, now: Date): Promise<void>;
  insertToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  consumeTokenAtomically(input: {
    tokenHash: string;
    now: Date;
  }): Promise<{ userId: string } | null>;
  upsertTelegramLink(input: { userId: string; chatId: string }): Promise<void>;
}

export function hashRawToken(rawSecret: string): string {
  return crypto.createHash("sha256").update(rawSecret, "utf8").digest("hex");
}

export function parseTelegramLinkCode(input: string): {
  rawSecret: string;
  tokenHash: string;
} | null {
  const trimmed = input.trim();
  const match = TOKEN_FORMAT_RE.exec(trimmed);
  if (!match) return null;
  const rawSecret = match[1];
  return {
    rawSecret,
    tokenHash: hashRawToken(rawSecret),
  };
}

export function generateTelegramLinkCode(): {
  code: string;
  tokenHash: string;
} {
  const rawSecret = crypto.randomBytes(18).toString("base64url");
  return {
    code: `${TELEGRAM_LINK_PREFIX}${rawSecret}`,
    tokenHash: hashRawToken(rawSecret),
  };
}

export async function issueTelegramLinkToken(
  store: TelegramLinkStore,
  userId: string,
  options?: { now?: Date; ttlMs?: number }
): Promise<{ code: string; expiresAt: Date }> {
  const now = options?.now ?? new Date();
  const ttlMs = options?.ttlMs ?? TELEGRAM_LINK_TTL_MS;
  const expiresAt = new Date(now.getTime() + ttlMs);
  const { code, tokenHash } = generateTelegramLinkCode();

  await store.invalidateUserTokens(userId, now);
  await store.insertToken({ userId, tokenHash, expiresAt });

  return { code, expiresAt };
}

export async function redeemTelegramLinkCode(
  store: TelegramLinkStore,
  rawInput: string,
  chatId: string,
  options?: { now?: Date }
): Promise<{ ok: true; userId: string } | { ok: false; reason: "invalid_or_expired" }> {
  const parsed = parseTelegramLinkCode(rawInput);
  if (!parsed) {
    return { ok: false, reason: "invalid_or_expired" };
  }

  const now = options?.now ?? new Date();
  const consumed = await store.consumeTokenAtomically({
    tokenHash: parsed.tokenHash,
    now,
  });

  if (!consumed) {
    return { ok: false, reason: "invalid_or_expired" };
  }

  await store.upsertTelegramLink({
    userId: consumed.userId,
    chatId,
  });

  return { ok: true, userId: consumed.userId };
}
