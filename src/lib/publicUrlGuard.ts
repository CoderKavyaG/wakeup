import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";

const ALLOWED_PUBLIC_PROTOCOLS = new Set(["http:", "https:"]);

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true; // multicast (224-239) and reserved (240-255)
  return false;
}

export function isBlockedIpOrHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h === "metadata.google.internal" ||
    h.endsWith(".internal") ||
    h.endsWith(".local")
  ) {
    return true;
  }
  if (isPrivateOrReservedIPv4(h)) return true;
  if (h === "::" || h === "::1") return true;
  if (
    h.startsWith("fc") ||
    h.startsWith("fd") ||
    /^fe[89ab][0-9a-f]:/i.test(h) ||
    h.startsWith("ff") ||
    h.startsWith("2001:db8:")
  ) {
    return true;
  }

  if (h.startsWith("::ffff:")) {
    const mapped = h.slice("::ffff:".length);
    if (isPrivateOrReservedIPv4(mapped)) return true;
    const hexParts = mapped.split(":");
    if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/i.test(p))) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      const dotted = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      if (isPrivateOrReservedIPv4(dotted)) return true;
    }
  }
  return false;
}

export interface ResolvedPublicTarget {
  url: URL;
  addresses: Array<{ address: string; family: 4 | 6 }>;
}

/**
 * Resolve and verify an external HTTP(S) URL and return its validated public IP addresses
 * so callers can pin socket connections and prevent DNS rebinding TOCTOU.
 */
export async function resolvePublicHttpTarget(rawUrl: string): Promise<ResolvedPublicTarget | null> {
  if (!rawUrl || !rawUrl.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (!ALLOWED_PUBLIC_PROTOCOLS.has(parsed.protocol)) return null;
  if (parsed.username || parsed.password) return null;
  if (isBlockedIpOrHostname(parsed.hostname)) return null;

  try {
    const records = await dns.lookup(parsed.hostname.replace(/^\[|\]$/g, ""), { all: true });
    if (!records || records.length === 0) return null;
    const addresses: Array<{ address: string; family: 4 | 6 }> = [];
    for (const rec of records) {
      if (isBlockedIpOrHostname(rec.address)) {
        return null;
      }
      addresses.push({
        address: rec.address,
        family: rec.family === 6 ? 6 : 4,
      });
    }
    return { url: parsed, addresses };
  } catch {
    return null;
  }
}

export async function resolvePublicHttpUrl(rawUrl: string): Promise<URL | null> {
  const target = await resolvePublicHttpTarget(rawUrl);
  return target ? target.url : null;
}

/**
 * Perform a bounded, non-redirecting HTTP(S) GET using a pinned DNS lookup callback
 * returning only pre-validated public IPs (eliminates DNS rebinding & redirect SSRF).
 */
export async function safePublicFetchText(
  rawUrl: string,
  options?: { timeoutMs?: number; maxBytes?: number; userAgent?: string }
): Promise<{ status: number; body: string } | null> {
  const target = await resolvePublicHttpTarget(rawUrl);
  if (!target || target.addresses.length === 0) return null;

  const timeoutMs = options?.timeoutMs ?? 8000;
  const maxBytes = options?.maxBytes ?? 512 * 1024;
  const pinned = target.addresses[0];
  const client = target.url.protocol === "https:" ? https : http;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: { status: number; body: string } | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const req = client.request(
      {
        protocol: target.url.protocol,
        hostname: target.url.hostname,
        port: target.url.port || undefined,
        path: `${target.url.pathname}${target.url.search}`,
        method: "GET",
        headers: {
          "User-Agent": options?.userAgent ?? "Wakeup/1.0",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        lookup: (_host, _opts, cb) => {
          cb(null, pinned.address, pinned.family);
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        // Reject redirects (3xx) and error statuses cleanly without following
        if (status < 200 || status >= 300) {
          res.resume();
          finish(null);
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy();
            finish(null);
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          finish({ status, body: Buffer.concat(chunks).toString("utf8") });
        });
        res.on("error", () => finish(null));
      }
    );

    req.on("timeout", () => {
      req.destroy();
      finish(null);
    });
    req.on("error", () => finish(null));
    req.end();
  });
}
