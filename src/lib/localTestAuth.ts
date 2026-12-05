import crypto from "crypto";

export interface LocalTestAuthConfig {
  email: string;
  password: string;
  label: string;
}

/**
 * Strict environment gate for local-only test authentication.
 * - Requires NODE_ENV === "development"
 * - Explicitly disabled on Vercel (VERCEL === "1" or VERCEL_ENV === "production" | "preview")
 * - Requires WAKEUP_ENABLE_LOCAL_TEST_AUTH === "true"
 * - Requires non-empty WAKEUP_TEST_USER_EMAIL and WAKEUP_TEST_USER_PASSWORD (no hardcoded fallback)
 */
export function isLocalTestAuthEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (env.NODE_ENV !== "development") {
    return false;
  }
  if (env.VERCEL === "1" || env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview") {
    return false;
  }
  if (env.WAKEUP_ENABLE_LOCAL_TEST_AUTH !== "true") {
    return false;
  }
  const email = env.WAKEUP_TEST_USER_EMAIL?.trim();
  const password = env.WAKEUP_TEST_USER_PASSWORD;
  if (!email || !password || password.length < 16) {
    return false;
  }
  return true;
}

export function getLocalTestAuthConfig(
  env: Record<string, string | undefined> = process.env
): LocalTestAuthConfig | null {
  if (!isLocalTestAuthEnabled(env)) {
    return null;
  }
  return {
    email: env.WAKEUP_TEST_USER_EMAIL!.trim().toLowerCase(),
    password: env.WAKEUP_TEST_USER_PASSWORD!,
    label: env.WAKEUP_TEST_USER_LABEL?.trim() || "coderkavyag",
  };
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function verifyLocalTestCredentials(
  providedEmail: unknown,
  providedPassword: unknown,
  env: Record<string, string | undefined> = process.env
): LocalTestAuthConfig | null {
  const config = getLocalTestAuthConfig(env);
  if (!config) return null;
  if (typeof providedEmail !== "string" || typeof providedPassword !== "string") {
    return null;
  }

  const normalizedInputEmail = providedEmail.trim().toLowerCase();
  const emailMatch = crypto.timingSafeEqual(
    sha256Digest(normalizedInputEmail),
    sha256Digest(config.email)
  );
  const passwordMatch = crypto.timingSafeEqual(
    sha256Digest(providedPassword),
    sha256Digest(config.password)
  );

  if (!emailMatch || !passwordMatch) {
    return null;
  }
  return config;
}
