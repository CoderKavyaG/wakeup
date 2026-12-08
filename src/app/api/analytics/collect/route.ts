import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { filterAnalyticsEvent } from "@/lib/analyticsPrivacy";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import {
  detectDeviceBrowserOs,
  mergeVisitorTouch,
  parseAttributionFromInput,
} from "@/lib/analytics/attribution";
import {
  ALLOWED_CLIENT_EVENTS,
  FUNNEL_EVENTS,
  recordAnalyticsEvent,
  sanitizeVisitorId,
  type FunnelEventName,
} from "@/lib/analytics/funnel";
import { WK_REF_COOKIE, sanitizeReferralCode } from "@/lib/waitlistSession";

export const dynamic = "force-dynamic";

export const WK_VISITOR_COOKIE = "wk_vid";

export async function POST(req: NextRequest) {
  const response = new NextResponse(null, { status: 204 });

  try {
    const forwardedFor = req.headers.get("x-forwarded-for") || "";
    const ip =
      forwardedFor.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";

    const rl = await checkDistributedRateLimit({
      key: `analytics_collect:${ip}`,
      limit: 60,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return new NextResponse(null, { status: 429 });
    }

    const body = (await req.json().catch(() => null)) as {
      path?: unknown;
      search?: unknown;
      referrer?: unknown;
      visitorId?: unknown;
      eventName?: unknown;
      dedupeKey?: unknown;
      isEntry?: unknown;
      sharePlatform?: unknown;
    } | null;

    if (!body || typeof body.path !== "string") {
      return response;
    }

    const rawPath = body.path.trim().split("?")[0].split("#")[0] || "/";
    const normalizedPath = rawPath.startsWith("/")
      ? rawPath.slice(0, 200)
      : `/${rawPath.slice(0, 199)}`;

    // Enforce exact same privacy boundary as Vercel Analytics
    const filtered = filterAnalyticsEvent({
      type: "pageview",
      url: `https://wakeup.local${normalizedPath}`,
    });
    if (!filtered) {
      return response;
    }

    const ua = req.headers.get("user-agent") || "";
    if (/bot|crawler|spider|slurp|headlesschrome|lighthouse/i.test(ua)) {
      return response;
    }

    const dayKey = new Date().toISOString().slice(0, 10);
    const salt = process.env.AUTH_SECRET || "wakeup-visitor-salt";
    const visitorHash = crypto
      .createHash("sha256")
      .update(`${ip}|${ua}|${dayKey}|${salt}`)
      .digest("hex")
      .slice(0, 24);

    const existingCookieVid = sanitizeVisitorId(
      req.cookies.get(WK_VISITOR_COOKIE)?.value
    );
    const clientVid = sanitizeVisitorId(body.visitorId);
    const visitorId =
      existingCookieVid || clientVid || crypto.randomBytes(16).toString("hex");

    const rawSearch =
      typeof body.search === "string"
        ? body.search.replace(/^\?/, "")
        : "";
    const parsedSearch = rawSearch
      ? Object.fromEntries(new URLSearchParams(rawSearch).entries())
      : undefined;

    const parsed = parseAttributionFromInput({
      path: body.path,
      searchParams: parsedSearch,
      referrer: typeof body.referrer === "string" ? body.referrer : undefined,
      currentOriginHost: req.headers.get("host"),
    });

    const { deviceType, browser, os } = detectDeviceBrowserOs(ua);
    const country = req.headers.get("x-vercel-ip-country")?.slice(0, 8) || null;
    const isEventOnly =
      typeof body.eventName === "string" &&
      body.eventName !== FUNNEL_EVENTS.LANDING_PAGE_VIEW;
    const isEntry = Boolean(body.isEntry);

    const existingVisitor = await prisma.analyticsVisitor.findUnique({
      where: { id: visitorId },
      select: {
        firstTouchSource: true,
        firstTouchMedium: true,
        firstTouchCampaign: true,
        firstTouchContent: true,
        firstTouchTerm: true,
        firstTouchRef: true,
        firstTouchChannel: true,
        firstReferrerHost: true,
        firstLandingPath: true,
        lastTouchSource: true,
        lastTouchMedium: true,
        lastTouchCampaign: true,
        lastTouchContent: true,
        lastTouchTerm: true,
        lastTouchRef: true,
        lastTouchChannel: true,
        lastReferrerHost: true,
        lastLandingPath: true,
      },
    });

    const mergedTouch = mergeVisitorTouch(existingVisitor, parsed);

    await prisma.analyticsVisitor.upsert({
      where: { id: visitorId },
      create: {
        id: visitorId,
        ...mergedTouch,
        visitCount: 1,
      },
      update: {
        ...mergedTouch,
        lastSeenAt: new Date(),
        ...(isEntry ? { visitCount: { increment: 1 } } : {}),
      },
    });

    if (!isEventOnly) {
      await prisma.sitePageView.create({
        data: {
          path: normalizedPath,
          referrerHost: parsed.referrerHost,
          deviceType,
          browser,
          os,
          visitorHash,
          visitorId,
          country,
          utmSource: parsed.utmSource,
          utmMedium: parsed.utmMedium,
          utmCampaign: parsed.utmCampaign,
          utmContent: parsed.utmContent,
          utmTerm: parsed.utmTerm,
          refCode: parsed.refCode,
          normalizedSource: parsed.normalizedSource,
          channel: parsed.channel,
          isEntry,
        },
      });
    }

    const dedupeKey =
      typeof body.dedupeKey === "string" && body.dedupeKey.trim()
        ? body.dedupeKey.trim().slice(0, 120)
        : undefined;

    if (
      typeof body.eventName === "string" &&
      ALLOWED_CLIENT_EVENTS.has(body.eventName)
    ) {
      const sharePlat =
        body.eventName === FUNNEL_EVENTS.SOCIAL_SHARE_CLICKED &&
        (body.sharePlatform === "x" || body.sharePlatform === "linkedin")
          ? body.sharePlatform
          : undefined;
      await recordAnalyticsEvent({
        eventName: body.eventName as FunnelEventName,
        dedupeKey,
        visitorId,
        path: normalizedPath,
        attribution: sharePlat
          ? { ...parsed, normalizedSource: sharePlat }
          : parsed,
      });
    } else if (!isEventOnly && (normalizedPath === "/" || isEntry)) {
      await recordAnalyticsEvent({
        eventName: FUNNEL_EVENTS.LANDING_PAGE_VIEW,
        dedupeKey: dedupeKey || `landing:${visitorId}:${dayKey}`,
        visitorId,
        path: normalizedPath,
        attribution: parsed,
      });
    }

    const cleanRef = sanitizeReferralCode(parsed.refCode);
    if (!isEventOnly && cleanRef) {
      await recordAnalyticsEvent({
        eventName: FUNNEL_EVENTS.REFERRAL_LINK_VISITED,
        dedupeKey: `ref_visit:${visitorId}:${cleanRef}:${dayKey}`,
        visitorId,
        path: normalizedPath,
        attribution: parsed,
      });
      response.cookies.set(WK_REF_COOKIE, cleanRef, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
        secure: process.env.NODE_ENV === "production",
      });
    }

    if (!existingCookieVid) {
      response.cookies.set(WK_VISITOR_COOKIE, visitorId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 180,
        secure: process.env.NODE_ENV === "production",
      });
    }
  } catch {
    // Degrade silently if migration hasn't run yet or client aborted
  }

  return response;
}
