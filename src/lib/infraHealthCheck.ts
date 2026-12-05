export type InfraHealthState =
  | "healthy"
  | "reachable"
  | "degraded"
  | "unreachable"
  | "unauthorized"
  | "not_configured"
  | "unverified";

export interface InfraLinkDescriptor {
  url: string;
  label?: string | null;
  type?: string | null;
  provider?: string | null;
  environment?: string | null;
  notes?: string | null;
}

export interface InfraCheckResult {
  healthState: InfraHealthState;
  httpStatus: number | null;
  label: string;
  detail: string;
  latencyMs?: number;
  checkedAt: string;
}

export interface CheckInfraOptions {
  requestOrigin?: string | null;
  githubToken?: string | null;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "ws:", "wss:"]);
const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 4500;

function isPrivateOrMetadataIPv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  return false;
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function isBlockedPrivateOrMetadataHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "metadata.google.internal" || h.endsWith(".internal")) return true;
  if (isPrivateOrMetadataIPv4(h)) return true;

  // IPv6 unique local (fc00::/7), link-local (fe80::/10), unspecified (::), IPv4-mapped (::ffff:...)
  if (h === "::" || h === "::1") return true;
  if (h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80:")) return true;
  if (h.startsWith("::ffff:")) {
    const mapped = h.slice("::ffff:".length);
    if (isPrivateOrMetadataIPv4(mapped)) return true;
    const hexParts = mapped.split(":");
    if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/i.test(p))) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      const dotted = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      if (isPrivateOrMetadataIPv4(dotted)) return true;
    }
  }
  return false;
}

function isTrustedLocalInfra(link: InfraLinkDescriptor, parsed: URL, requestOrigin?: string | null): boolean {
  if (!isLoopbackHost(parsed.hostname)) return false;

  const isMarkedLocal =
    (link.environment || "").toLowerCase() === "local" ||
    (link.environment || "").toLowerCase() === "development";

  const port = parsed.port || (parsed.protocol === "https:" || parsed.protocol === "wss:" ? "443" : "80");
  let reqPort: string | null = null;
  if (requestOrigin) {
    try {
      const reqUrl = new URL(requestOrigin);
      reqPort = reqUrl.port || (reqUrl.protocol === "https:" ? "443" : "80");
    } catch {
      reqPort = null;
    }
  }

  const isSamePortAsApp = Boolean(reqPort && port === reqPort);
  const isKnownGatewayPort = port === "8080";
  const providerLower = `${link.provider || ""} ${link.label || ""}`.toLowerCase();
  const isKnownService =
    providerLower.includes("wakeup") ||
    providerLower.includes("gateway") ||
    providerLower.includes("next.js") ||
    providerLower.includes("websocket");

  return isMarkedLocal && (isSamePortAsApp || isKnownGatewayPort || isKnownService);
}

export function validateTargetUrl(
  rawUrl: string,
  link: InfraLinkDescriptor,
  requestOrigin?: string | null
): { ok: true; url: URL } | { ok: false; reason: string; healthState: InfraHealthState } {
  if (!rawUrl || !rawUrl.trim()) {
    return { ok: false, reason: "URL is not configured", healthState: "not_configured" };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "Invalid URL format", healthState: "unverified" };
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return {
      ok: false,
      reason: `Unsafe protocol "${parsed.protocol}" rejected`,
      healthState: "unauthorized",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      reason: "Embedded URL credentials are not allowed",
      healthState: "unauthorized",
    };
  }

  if (isLoopbackHost(parsed.hostname)) {
    if (!isTrustedLocalInfra(link, parsed, requestOrigin)) {
      return {
        ok: false,
        reason: "Loopback access blocked by SSRF policy",
        healthState: "unauthorized",
      };
    }
    return { ok: true, url: parsed };
  }

  if (isBlockedPrivateOrMetadataHost(parsed.hostname)) {
    return {
      ok: false,
      reason: "Private or metadata network target blocked by SSRF policy",
      healthState: "unauthorized",
    };
  }

  return { ok: true, url: parsed };
}

function isSelfOrigin(target: URL, requestOrigin?: string | null): boolean {
  if (!requestOrigin) return false;
  try {
    const reqUrl = new URL(requestOrigin);
    const targetPort = target.port || (target.protocol === "https:" ? "443" : "80");
    const reqPort = reqUrl.port || (reqUrl.protocol === "https:" ? "443" : "80");
    if (targetPort !== reqPort) return false;
    if (target.hostname.toLowerCase() === reqUrl.hostname.toLowerCase()) return true;
    return isLoopbackHost(target.hostname) && isLoopbackHost(reqUrl.hostname);
  } catch {
    return false;
  }
}

function isWebSocketOrGateway(link: InfraLinkDescriptor, parsed: URL): boolean {
  if (parsed.protocol === "ws:" || parsed.protocol === "wss:") return true;
  const hay = `${link.provider || ""} ${link.label || ""} ${link.notes || ""}`.toLowerCase();
  return (
    hay.includes("websocket") ||
    hay.includes("gateway") ||
    hay.includes("relay")
  );
}

function parseGitHubRepoSlug(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return null;
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (!owner || !repo) return null;
  return `${owner}/${repo}`;
}

function classifyNetworkError(err: unknown): { label: string; detail: string } {
  const msg = err instanceof Error ? err.message : String(err || "");
  const code = (err as any)?.cause?.code || (err as any)?.code || "";
  if (err instanceof Error && err.name === "AbortError") {
    return { label: "Unreachable", detail: "Request timed out" };
  }
  if (code === "ECONNREFUSED" || msg.includes("ECONNREFUSED")) {
    return { label: "Unreachable", detail: "Connection refused" };
  }
  if (code === "ENOTFOUND" || msg.includes("ENOTFOUND")) {
    return { label: "Unreachable", detail: "Host not found (DNS)" };
  }
  return { label: "Unreachable", detail: "Network request failed" };
}

async function boundedFetchWithSafeRedirects(
  initialUrl: URL,
  link: InfraLinkDescriptor,
  options: CheckInfraOptions,
  method: "HEAD" | "GET",
  extraHeaders?: Record<string, string>
): Promise<
  | { ok: true; response: Response; latencyMs: number }
  | { ok: false; result: InfraCheckResult }
> {
  const fetchFn = options.fetchFn || fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let currentUrl = initialUrl;
  const start = Date.now();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(currentUrl.toString(), {
        method,
        headers: {
          "User-Agent": "Wakeup-HealthCheck/2.0",
          ...(extraHeaders || {}),
        },
        redirect: "manual",
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => {});
        const location = response.headers.get("location");
        if (!location) {
          return {
            ok: true,
            response,
            latencyMs: Date.now() - start,
          };
        }
        if (hop === MAX_REDIRECTS) {
          return {
            ok: false,
            result: {
              healthState: "degraded",
              httpStatus: response.status,
              label: "Degraded",
              detail: `Too many redirects (${response.status})`,
              latencyMs: Date.now() - start,
              checkedAt: new Date().toISOString(),
            },
          };
        }
        let nextParsed: URL;
        try {
          nextParsed = new URL(location, currentUrl);
        } catch {
          return {
            ok: false,
            result: {
              healthState: "degraded",
              httpStatus: response.status,
              label: "Degraded",
              detail: "Invalid redirect target",
              latencyMs: Date.now() - start,
              checkedAt: new Date().toISOString(),
            },
          };
        }
        const validated = validateTargetUrl(nextParsed.toString(), link, options.requestOrigin);
        if (!validated.ok) {
          return {
            ok: false,
            result: {
              healthState: validated.healthState,
              httpStatus: null,
              label: "Blocked",
              detail: `Redirect blocked: ${validated.reason}`,
              latencyMs: Date.now() - start,
              checkedAt: new Date().toISOString(),
            },
          };
        }
        currentUrl = validated.url;
        continue;
      }

      return { ok: true, response, latencyMs: Date.now() - start };
    } catch (err) {
      clearTimeout(timer);
      const { label, detail } = classifyNetworkError(err);
      return {
        ok: false,
        result: {
          healthState: "unreachable",
          httpStatus: null,
          label,
          detail,
          latencyMs: Date.now() - start,
          checkedAt: new Date().toISOString(),
        },
      };
    }
  }

  return {
    ok: false,
    result: {
      healthState: "degraded",
      httpStatus: null,
      label: "Degraded",
      detail: "Redirect loop detected",
      latencyMs: Date.now() - start,
      checkedAt: new Date().toISOString(),
    },
  };
}

export async function checkInfrastructureLink(
  link: InfraLinkDescriptor,
  options: CheckInfraOptions = {}
): Promise<InfraCheckResult> {
  const checkedAt = new Date().toISOString();
  const validation = validateTargetUrl(link.url, link, options.requestOrigin);
  if (!validation.ok) {
    return {
      healthState: validation.healthState,
      httpStatus: null,
      label: validation.healthState === "not_configured" ? "Not configured" : "Blocked",
      detail: validation.reason,
      checkedAt,
    };
  }

  const parsed = validation.url;

  // 1. Self-origin check (prevents Next.js dev server from deadlocking on itself)
  if (isSelfOrigin(parsed, options.requestOrigin)) {
    return {
      healthState: "healthy",
      httpStatus: 200,
      label: "Healthy",
      detail: "Current Wakeup server is online (self-origin)",
      latencyMs: 0,
      checkedAt,
    };
  }

  // 2. GitHub Repository check
  const ghSlug = parseGitHubRepoSlug(parsed);
  if (ghSlug) {
    const apiUrl = new URL(`https://api.github.com/repos/${ghSlug}`);
    const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
    if (options.githubToken) {
      headers.Authorization = `Bearer ${options.githubToken}`;
    }
    const res = await boundedFetchWithSafeRedirects(apiUrl, link, options, "GET", headers);
    if (!res.ok) return res.result;

    await res.response.body?.cancel().catch(() => {});
    const st = res.response.status;
    if (st >= 200 && st < 300) {
      return {
        healthState: "healthy",
        httpStatus: st,
        label: "Healthy",
        detail: `GitHub repository accessible (${st})`,
        latencyMs: res.latencyMs,
        checkedAt,
      };
    }
    if (st === 401 || st === 403) {
      return {
        healthState: "unauthorized",
        httpStatus: st,
        label: "Unauthorized",
        detail: `GitHub access denied or rate-limited (${st})`,
        latencyMs: res.latencyMs,
        checkedAt,
      };
    }
    if (st === 404) {
      return {
        healthState: "degraded",
        httpStatus: 404,
        label: "Not found",
        detail: "Repository not found or private (404)",
        latencyMs: res.latencyMs,
        checkedAt,
      };
    }
    return {
      healthState: "degraded",
      httpStatus: st,
      label: `Degraded (${st})`,
      detail: `GitHub API returned HTTP ${st}`,
      latencyMs: res.latencyMs,
      checkedAt,
    };
  }

  // 3. WebSocket / Gateway infrastructure check
  if (isWebSocketOrGateway(link, parsed)) {
    const httpBase = new URL(parsed.toString());
    if (httpBase.protocol === "ws:") httpBase.protocol = "http:";
    if (httpBase.protocol === "wss:") httpBase.protocol = "https:";

    const healthUrl = new URL("/health", httpBase.origin);
    const healthRes = await boundedFetchWithSafeRedirects(healthUrl, link, options, "GET");
    if (!healthRes.ok) {
      return healthRes.result;
    }

    await healthRes.response.body?.cancel().catch(() => {});
    const hStatus = healthRes.response.status;
    if (hStatus >= 200 && hStatus < 300) {
      return {
        healthState: "healthy",
        httpStatus: hStatus,
        label: "Healthy",
        detail: `Gateway /health responded ${hStatus}`,
        latencyMs: healthRes.latencyMs,
        checkedAt,
      };
    }

    // Gateway is listening on HTTP/WS, even if /health returns 404
    if (hStatus === 404 || hStatus === 426 || hStatus === 400) {
      return {
        healthState: "reachable",
        httpStatus: hStatus,
        label: "Reachable",
        detail: `Gateway listening (no /health endpoint, HTTP ${hStatus})`,
        latencyMs: healthRes.latencyMs,
        checkedAt,
      };
    }

    if (hStatus === 401 || hStatus === 403) {
      return {
        healthState: "unauthorized",
        httpStatus: hStatus,
        label: "Unauthorized",
        detail: `Gateway auth required (${hStatus})`,
        latencyMs: healthRes.latencyMs,
        checkedAt,
      };
    }

    return {
      healthState: "degraded",
      httpStatus: hStatus,
      label: `Degraded (${hStatus})`,
      detail: `Gateway returned HTTP ${hStatus}`,
      latencyMs: healthRes.latencyMs,
      checkedAt,
    };
  }

  // 4. Standard HTTP / HTTPS endpoint check
  const headRes = await boundedFetchWithSafeRedirects(parsed, link, options, "HEAD");
  if (!headRes.ok) return headRes.result;

  let finalResp = headRes.response;
  let latencyMs = headRes.latencyMs;

  if (finalResp.status === 405 || finalResp.status === 403 || finalResp.status === 501) {
    await finalResp.body?.cancel().catch(() => {});
    const getRes = await boundedFetchWithSafeRedirects(parsed, link, options, "GET");
    if (!getRes.ok) return getRes.result;
    finalResp = getRes.response;
    latencyMs = getRes.latencyMs;
  }

  await finalResp.body?.cancel().catch(() => {});
  const status = finalResp.status;

  if (status >= 200 && status < 300) {
    return {
      healthState: "healthy",
      httpStatus: status,
      label: "Healthy",
      detail: `HTTP ${status} OK`,
      latencyMs,
      checkedAt,
    };
  }
  if (status >= 300 && status < 400) {
    return {
      healthState: "reachable",
      httpStatus: status,
      label: `Redirect (${status})`,
      detail: `HTTP ${status} redirect`,
      latencyMs,
      checkedAt,
    };
  }
  if (status === 401 || status === 403) {
    return {
      healthState: "unauthorized",
      httpStatus: status,
      label: "Unauthorized",
      detail: `Access denied (${status})`,
      latencyMs,
      checkedAt,
    };
  }
  if (status === 404) {
    return {
      healthState: "degraded",
      httpStatus: 404,
      label: "Not found (404)",
      detail: "Endpoint returned 404 Not Found",
      latencyMs,
      checkedAt,
    };
  }
  return {
    healthState: "degraded",
    httpStatus: status,
    label: `Degraded (${status})`,
    detail: `Endpoint returned HTTP ${status}`,
    latencyMs,
    checkedAt,
  };
}

export function classifyStoredLinkStatus(link: {
  url: string;
  provider?: string | null;
  label?: string | null;
  notes?: string | null;
  lastStatus?: number | null;
}): { healthState: InfraHealthState; label: string } {
  const status = link.lastStatus;
  if (status == null) {
    return { healthState: "unverified", label: "Unchecked" };
  }
  if (status >= 200 && status < 300) {
    return { healthState: "healthy", label: "Healthy" };
  }
  if (status >= 300 && status < 400) {
    return { healthState: "reachable", label: `Redirect (${status})` };
  }
  const hay = `${link.url} ${link.provider || ""} ${link.label || ""} ${link.notes || ""}`.toLowerCase();
  if ((hay.includes("ws:") || hay.includes("wss:") || hay.includes("websocket") || hay.includes("gateway") || hay.includes("relay")) && (status === 404 || status === 426 || status === 400)) {
    return { healthState: "reachable", label: "Reachable" };
  }
  if (status === 401 || status === 403) {
    return { healthState: "unauthorized", label: "Unauthorized" };
  }
  if (status === 504 || status === 0) {
    return { healthState: "unreachable", label: "Unreachable" };
  }
  if (status === 404) {
    return { healthState: "degraded", label: "Not found (404)" };
  }
  return { healthState: "degraded", label: `Degraded (${status})` };
}
