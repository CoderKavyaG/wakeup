import { DurableObject } from "cloudflare:workers";

export class RateLimiterDO extends DurableObject {
  private windowCount = 0;
  private resetAt = 0;

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get("limit") || "30")));
    const windowMs = Math.max(1000, Math.min(3600_000, Number(url.searchParams.get("windowMs") || "60000")));
    const now = Date.now();

    if (now >= this.resetAt) {
      this.windowCount = 1;
      this.resetAt = now + windowMs;
      return Response.json({ allowed: true, remaining: limit - 1 });
    }

    if (this.windowCount >= limit) {
      return Response.json({ allowed: false, remaining: 0, resetAt: this.resetAt }, { status: 429 });
    }

    this.windowCount += 1;
    return Response.json({ allowed: true, remaining: limit - this.windowCount });
  }
}
