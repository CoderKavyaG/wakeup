import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit?: number;
  resetAt?: number;
  source: "redis" | "memory" | "memory_fallback" | "fail_closed";
}

export interface DistributedRateLimitOptions {
  key: string;
  limit: number;
  windowMs: number;
  failClosed?: boolean;
  /** Optional injected limiter for deterministic unit tests */
  limiterOverride?: {
    limit: (identifier: string) => Promise<{
      success: boolean;
      limit: number;
      remaining: number;
      reset: number;
    }>;
  };
  /** Override Redis env presence check in tests */
  hasRedisConfig?: boolean;
  /** Override production mode check in tests */
  isProduction?: boolean;
}

const requestCounts = new Map<string, { count: number; resetAt: number }>();
const limiterCache = new Map<string, Ratelimit>();
let cachedRedis: Redis | null = null;

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  if (!cachedRedis) {
    cachedRedis = new Redis({ url, token });
  }
  return cachedRedis;
}

function getOrCreateLimiter(limit: number, windowMs: number): Ratelimit | null {
  const redis = getRedisClient();
  if (!redis) return null;
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const cacheKey = `${limit}:${windowSec}s`;
  let limiter = limiterCache.get(cacheKey);
  if (!limiter) {
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limit, `${windowSec} s`),
      analytics: false,
      prefix: "wakeup_rl",
    });
    limiterCache.set(cacheKey, limiter);
  }
  return limiter;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const entry = requestCounts.get(key);

  if (!entry || now >= entry.resetAt) {
    const resetAt = now + windowMs;
    requestCounts.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: entry.resetAt };
  }

  entry.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - entry.count),
    resetAt: entry.resetAt,
  };
}

export function clearInMemoryRateLimitsForTests() {
  requestCounts.clear();
}

/**
 * Extract client IP preferring trusted proxy headers over leftmost spoofable X-Forwarded-For.
 */
export function extractClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",").pop()?.trim();
  if (vercelIp) return vercelIp;

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return "local";
}

export async function checkDistributedRateLimit(
  options: DistributedRateLimitOptions
): Promise<RateLimitResult> {
  const {
    key,
    limit,
    windowMs,
    failClosed = false,
    limiterOverride,
    hasRedisConfig,
    isProduction = process.env.NODE_ENV === "production",
  } = options;

  const redisConfigured =
    hasRedisConfig ??
    Boolean(
      process.env.UPSTASH_REDIS_REST_URL?.trim() &&
        process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
    );

  const limiter = limiterOverride ?? (redisConfigured ? getOrCreateLimiter(limit, windowMs) : null);

  if (!limiter) {
    if (isProduction && failClosed) {
      return { allowed: false, remaining: 0, limit, source: "fail_closed" };
    }
    const local = checkRateLimit(key, limit, windowMs);
    return {
      allowed: local.allowed,
      remaining: local.remaining,
      limit,
      resetAt: local.resetAt,
      source: "memory",
    };
  }

  try {
    const res = await limiter.limit(key);
    return {
      allowed: res.success,
      remaining: res.remaining,
      limit: res.limit,
      resetAt: res.reset,
      source: "redis",
    };
  } catch (err) {
    console.warn("[ratelimit] shared limiter error", {
      code: err instanceof Error ? err.name : "unknown_error",
      failClosed,
    });
    if (failClosed) {
      return { allowed: false, remaining: 0, limit, source: "fail_closed" };
    }
    const local = checkRateLimit(key, limit, windowMs);
    return {
      allowed: local.allowed,
      remaining: local.remaining,
      limit,
      resetAt: local.resetAt,
      source: "memory_fallback",
    };
  }
}
