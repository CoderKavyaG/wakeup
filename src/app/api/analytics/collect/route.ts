import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { filterAnalyticsEvent } from "@/lib/analyticsPrivacy";

export const dynamic = "force-dynamic";

function detectDeviceType(userAgent: string): "desktop" | "mobile" | "tablet" {
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/.test(ua)) {
    return "tablet";
  }
  if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/.test(ua)) {
    return "mobile";
  }
  return "desktop";
}

function normalizeReferrerHost(rawReferrer: unknown, requestHost: string | null): string | null {
  if (typeof rawReferrer !== "string" || !rawReferrer.trim()) return null;
  try {
    const url = new URL(rawReferrer.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (!host) return null;
    if (requestHost && host === requestHost.toLowerCase().replace(/^www\./, "").split(":")[0]) {
      return null;
    }
    if (host === "localhost" || host === "127.0.0.1") return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      path?: unknown;
      referrer?: unknown;
    } | null;

    if (!body || typeof body.path !== "string") {
      return new NextResponse(null, { status: 204 });
    }

    const rawPath = body.path.trim().split("?")[0].split("#")[0] || "/";
    const normalizedPath = rawPath.startsWith("/") ? rawPath.slice(0, 200) : `/${rawPath.slice(0, 199)}`;

    // Enforce exact same privacy boundary as Vercel Analytics
    const filtered = filterAnalyticsEvent({
      type: "pageview",
      url: `https://wakeup.local${normalizedPath}`,
    });
    if (!filtered) {
      return new NextResponse(null, { status: 204 });
    }

    const ua = req.headers.get("user-agent") || "";
    if (/bot|crawler|spider|slurp|headlesschrome|lighthouse/i.test(ua)) {
      return new NextResponse(null, { status: 204 });
    }

    const forwardedFor = req.headers.get("x-forwarded-for") || "";
    const ip = forwardedFor.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
    const dayKey = new Date().toISOString().slice(0, 10);
    const salt = process.env.AUTH_SECRET || "wakeup-visitor-salt";
    const visitorHash = crypto
      .createHash("sha256")
      .update(`${ip}|${ua}|${dayKey}|${salt}`)
      .digest("hex")
      .slice(0, 24);

    const referrerHost = normalizeReferrerHost(body.referrer, req.headers.get("host"));
    const deviceType = detectDeviceType(ua);
    const country = req.headers.get("x-vercel-ip-country")?.slice(0, 8) || null;

    await prisma.sitePageView.create({
      data: {
        path: normalizedPath,
        referrerHost,
        deviceType,
        visitorHash,
        country,
      },
    });
  } catch {
    // Degrade silently if migration hasn't run yet or client aborted
  }

  return new NextResponse(null, { status: 204 });
}
