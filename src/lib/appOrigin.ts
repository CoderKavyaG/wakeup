function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isCanonicalOriginConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(
    (env.NEXT_PUBLIC_APP_URL && normalizeOrigin(env.NEXT_PUBLIC_APP_URL)) ||
      env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
      env.VERCEL_URL?.trim()
  );
}

/**
 * Resolves the canonical origin without assuming an unverified external domain.
 * Development respects PORT so local multi-port testing never hardcodes port 3000.
 */
export function resolveCanonicalOrigin(
  env: Record<string, string | undefined> = process.env
): string {
  if (env.NEXT_PUBLIC_APP_URL) {
    const explicit = normalizeOrigin(env.NEXT_PUBLIC_APP_URL);
    if (explicit) return explicit;
  }

  const prodHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (prodHost) {
    const normalized = normalizeOrigin(`https://${prodHost.replace(/^https?:\/\//i, "")}`);
    if (normalized) return normalized;
  }

  const previewHost = env.VERCEL_URL?.trim();
  if (previewHost) {
    const normalized = normalizeOrigin(`https://${previewHost.replace(/^https?:\/\//i, "")}`);
    if (normalized) return normalized;
  }

  const port = env.PORT?.trim() || "3000";
  return `http://localhost:${port}`;
}
