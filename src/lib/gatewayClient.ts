import crypto from "crypto";

const RAW_GATEWAY_URL = process.env.MACHINE_GATEWAY_URL || "http://127.0.0.1:8080";
export const GATEWAY_URL = RAW_GATEWAY_URL
  .replace(/^wss:\/\//i, "https://")
  .replace(/^ws:\/\//i, "http://")
  .replace(/\/$/, "");

const DEV_FALLBACK_SECRET = "dev-gateway-secret-change-in-prod";
export const GATEWAY_INTERNAL_SECRET =
  process.env.GATEWAY_INTERNAL_SECRET ||
  (process.env.NODE_ENV === "production" ? "" : DEV_FALLBACK_SECRET);

export function verifyGatewayInternalSecret(provided: string | null): boolean {
  if (!GATEWAY_INTERNAL_SECRET) {
    return false;
  }
  if (!provided || provided.length !== GATEWAY_INTERNAL_SECRET.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(provided),
    Buffer.from(GATEWAY_INTERNAL_SECRET)
  );
}

export async function gatewayFetch(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
) {
  if (!GATEWAY_INTERNAL_SECRET) {
    throw new Error("GATEWAY_INTERNAL_SECRET is not configured");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);
  try {
    const res = await fetch(`${GATEWAY_URL}${path}`, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        "x-gateway-secret": GATEWAY_INTERNAL_SECRET,
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}
