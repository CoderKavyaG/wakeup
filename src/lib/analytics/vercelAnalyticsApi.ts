export type AnalyticsRangePreset = "today" | "yesterday" | "7d" | "14d" | "30d" | "90d" | "custom";

export interface ResolvedDateWindow {
  preset: AnalyticsRangePreset;
  since: Date;
  until: Date;
  prevSince: Date;
  prevUntil: Date;
  dayCount: number;
}

export function resolveDateWindow(input: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  now?: Date;
}): ResolvedDateWindow {
  const now = input.now ? new Date(input.now) : new Date();
  const presetRaw = (input.range || "14d").toLowerCase();
  const allowed = new Set<AnalyticsRangePreset>([
    "today",
    "yesterday",
    "7d",
    "14d",
    "30d",
    "90d",
    "custom",
  ]);
  const preset: AnalyticsRangePreset = allowed.has(presetRaw as AnalyticsRangePreset)
    ? (presetRaw as AnalyticsRangePreset)
    : "14d";

  const startOfUtcDay = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
  const endOfUtcDay = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));

  let since: Date;
  let until: Date = endOfUtcDay(now);

  if (preset === "today") {
    since = startOfUtcDay(now);
  } else if (preset === "yesterday") {
    const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    since = startOfUtcDay(y);
    until = endOfUtcDay(y);
  } else if (preset === "custom" && input.from && input.to) {
    const parsedFrom = new Date(input.from);
    const parsedTo = new Date(input.to);
    if (!Number.isNaN(parsedFrom.getTime()) && !Number.isNaN(parsedTo.getTime()) && parsedFrom <= parsedTo) {
      since = startOfUtcDay(parsedFrom);
      until = endOfUtcDay(parsedTo);
      const maxSpanMs = 180 * 24 * 60 * 60 * 1000;
      if (until.getTime() - since.getTime() > maxSpanMs) {
        since = new Date(until.getTime() - maxSpanMs);
      }
    } else {
      since = startOfUtcDay(new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000));
    }
  } else {
    const days = preset === "7d" ? 7 : preset === "30d" ? 30 : preset === "90d" ? 90 : 14;
    since = startOfUtcDay(new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000));
  }

  const spanMs = Math.max(24 * 60 * 60 * 1000, until.getTime() - since.getTime() + 1);
  const dayCount = Math.max(1, Math.round(spanMs / (24 * 60 * 60 * 1000)));
  const prevUntil = new Date(since.getTime() - 1);
  const prevSince = new Date(prevUntil.getTime() - spanMs + 1);

  return { preset, since, until, prevSince, prevUntil, dayCount };
}

export interface VercelAnalyticsResult {
  configured: boolean;
  source: "vercel_web_analytics_api";
  requiredEnvVars: string[];
  error?: string;
  rateLimited?: boolean;
  cached?: boolean;
  summary?: {
    visitors: number;
    pageviews: number;
  };
  topPages?: Array<{ key: string; visitors: number; pageviews: number }>;
  referrers?: Array<{ key: string; visitors: number; pageviews: number }>;
  countries?: Array<{ key: string; visitors: number; pageviews: number }>;
  devices?: Array<{ key: string; visitors: number; pageviews: number }>;
  browsers?: Array<{ key: string; visitors: number; pageviews: number }>;
  os?: Array<{ key: string; visitors: number; pageviews: number }>;
  daily?: Array<{ date: string; visitors: number; pageviews: number }>;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const vercelCache = new Map<string, { expiresAt: number; data: VercelAnalyticsResult }>();

export function clearVercelAnalyticsCacheForTests(): void {
  vercelCache.clear();
}

export async function fetchVercelWebAnalytics(input: {
  since: Date;
  until: Date;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
}): Promise<VercelAnalyticsResult> {
  const env = input.env || process.env;
  const token = (env.VERCEL_ACCESS_TOKEN || env.VERCEL_ANALYTICS_TOKEN || "").trim();
  const projectId = (env.VERCEL_PROJECT_ID || "").trim();
  const teamId = (env.VERCEL_TEAM_ID || "").trim();

  if (!token || !projectId) {
    return {
      configured: false,
      source: "vercel_web_analytics_api",
      requiredEnvVars: ["VERCEL_ACCESS_TOKEN", "VERCEL_PROJECT_ID", "VERCEL_TEAM_ID (optional)"],
    };
  }

  const sinceDate = input.since.toISOString().slice(0, 10);
  const untilDate = input.until.toISOString().slice(0, 10);
  const cacheKey = `${projectId}:${teamId}:${sinceDate}:${untilDate}`;
  const cached = vercelCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, cached: true };
  }

  const fetchFn = input.fetchImpl || fetch;

  async function queryEndpoint(path: string, extra: Record<string, string> = {}) {
    const url = new URL(`https://api.vercel.com${path}`);
    url.searchParams.set("projectId", projectId);
    if (teamId) url.searchParams.set("teamId", teamId);
    url.searchParams.set("since", sinceDate);
    url.searchParams.set("until", untilDate);
    for (const [k, v] of Object.entries(extra)) {
      url.searchParams.set(k, v);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetchFn(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (res.status === 429) {
        return { ok: false as const, rateLimited: true, status: 429 };
      }
      if (!res.ok) {
        return { ok: false as const, rateLimited: false, status: res.status };
      }
      const json = (await res.json()) as Record<string, unknown>;
      return { ok: true as const, json };
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const [countRes, pagesRes, refRes, countryRes, deviceRes, browserRes, osRes, dayRes] =
      await Promise.all([
        queryEndpoint("/v1/query/web-analytics/visits/count"),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "requestPath" }),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "referrer" }),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "country" }),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "device" }),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "browser" }),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "os" }),
        queryEndpoint("/v1/query/web-analytics/visits/aggregate", { by: "day" }),
      ]);

    const allRes = [countRes, pagesRes, refRes, countryRes, deviceRes, browserRes, osRes, dayRes];
    if (allRes.some((r) => !r.ok && r.rateLimited)) {
      return {
        configured: true,
        source: "vercel_web_analytics_api",
        requiredEnvVars: [],
        rateLimited: true,
        error: "Vercel Web Analytics API rate limit reached. Try again shortly.",
      };
    }

    if (!countRes.ok) {
      return {
        configured: true,
        source: "vercel_web_analytics_api",
        requiredEnvVars: [],
        error: `Vercel Web Analytics API returned HTTP ${countRes.status}.`,
      };
    }

    const extractRows = (r: Awaited<ReturnType<typeof queryEndpoint>>) => {
      if (!r.ok) return [];
      const rows = (r.json.data || r.json.rows || []) as Array<Record<string, unknown>>;
      if (!Array.isArray(rows)) return [];
      return rows.slice(0, 20).map((row) => ({
        key: String(row.key ?? row.value ?? row.requestPath ?? row.referrer ?? row.day ?? "unknown"),
        visitors: Number(row.devices ?? row.visitors ?? row.uniqueVisitors ?? 0),
        pageviews: Number(row.total ?? row.pageviews ?? row.views ?? 0),
      }));
    };

    const countJson = countRes.json;
    const result: VercelAnalyticsResult = {
      configured: true,
      source: "vercel_web_analytics_api",
      requiredEnvVars: [],
      summary: {
        visitors: Number(countJson.devices ?? countJson.visitors ?? 0),
        pageviews: Number(countJson.total ?? countJson.pageviews ?? 0),
      },
      topPages: extractRows(pagesRes),
      referrers: extractRows(refRes),
      countries: extractRows(countryRes),
      devices: extractRows(deviceRes),
      browsers: extractRows(browserRes),
      os: extractRows(osRes),
      daily: extractRows(dayRes).map((r) => ({
        date: r.key,
        visitors: r.visitors,
        pageviews: r.pageviews,
      })),
    };

    vercelCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
    return result;
  } catch (err) {
    return {
      configured: true,
      source: "vercel_web_analytics_api",
      requiredEnvVars: [],
      error: err instanceof Error && err.name === "AbortError"
        ? "Vercel Web Analytics API request timed out."
        : "Failed to query Vercel Web Analytics API.",
    };
  }
}
