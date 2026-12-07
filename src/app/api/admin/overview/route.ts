import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

function formatDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatDayLabel(dayKey: string): string {
  const [, month, day] = dayKey.split("-");
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const mIdx = Math.max(0, Math.min(11, Number(month) - 1));
  return `${months[mIdx]} ${Number(day)}`;
}

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const now = new Date();
  const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const since14d = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
  since14d.setUTCHours(0, 0, 0, 0);
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    waitlistTotal,
    waitlistPending,
    waitlistConfirmed,
    waitlistInvited,
    waitlistActivated,
    waitlistSuppressed,
    usersTotal,
    usersActive,
    usersSuspendedOrRevoked,
    invitesPending,
    invitesExpired,
    emailsSent,
    emailsDelivered,
    emailsBouncedOrFailed,
    launchConfig,
    recentAudit,
    recentLeads,
  ] = await Promise.all([
    prisma.waitlistLead.count(),
    prisma.waitlistLead.count({ where: { status: "PENDING_VERIFICATION" } }),
    prisma.waitlistLead.count({ where: { status: "CONFIRMED" } }),
    prisma.waitlistLead.count({ where: { status: "INVITED" } }),
    prisma.waitlistLead.count({ where: { status: "ACTIVATED" } }),
    prisma.waitlistLead.count({
      where: { status: { in: ["UNSUBSCRIBED", "BOUNCED", "COMPLAINED"] } },
    }),
    prisma.user.count(),
    prisma.user.count({ where: { accessStatus: "ACTIVE" } }),
    prisma.user.count({ where: { accessStatus: { in: ["SUSPENDED", "REVOKED"] } } }),
    prisma.betaInvitation.count({
      where: { status: "PENDING", revokedAt: null, expiresAt: { gt: now } },
    }),
    prisma.betaInvitation.count({
      where: { status: "PENDING", revokedAt: null, expiresAt: { lte: now } },
    }),
    prisma.emailRecipient.count({ where: { status: { in: ["SENT", "DELIVERED"] } } }),
    prisma.emailRecipient.count({ where: { status: "DELIVERED" } }),
    prisma.emailRecipient.count({
      where: { status: { in: ["BOUNCED", "COMPLAINED", "FAILED"] } },
    }),
    prisma.launchConfig.findUnique({ where: { id: "global" } }),
    prisma.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
    prisma.waitlistLead.findMany({
      where: { createdAt: { gte: since14d } },
      select: { createdAt: true, confirmedAt: true },
    }),
  ]);

  // Build 14-day bucket map
  const dayBuckets = new Map<
    string,
    {
      date: string;
      label: string;
      views: number;
      uniqueSet: Set<string>;
      waitlistSignups: number;
      confirmedSignups: number;
    }
  >();

  for (let i = 0; i < 14; i++) {
    const d = new Date(since14d.getTime() + i * 24 * 60 * 60 * 1000);
    const key = formatDayKey(d);
    dayBuckets.set(key, {
      date: key,
      label: formatDayLabel(key),
      views: 0,
      uniqueSet: new Set<string>(),
      waitlistSignups: 0,
      confirmedSignups: 0,
    });
  }

  for (const lead of recentLeads) {
    const createdKey = formatDayKey(lead.createdAt);
    const b1 = dayBuckets.get(createdKey);
    if (b1) b1.waitlistSignups += 1;

    if (lead.confirmedAt) {
      const confirmedKey = formatDayKey(lead.confirmedAt);
      const b2 = dayBuckets.get(confirmedKey);
      if (b2) b2.confirmedSignups += 1;
    }
  }

  // First-party visitor analytics (degrades gracefully if SitePageView table is not migrated yet)
  let visitorTableReady = true;
  let views24h = 0;
  let uniqueVisitors24h = 0;
  let views7d = 0;
  let uniqueVisitors7d = 0;
  let views30d = 0;
  let uniqueVisitors30d = 0;
  let topPages: Array<{ path: string; views: number; uniqueVisitors: number }> = [];
  let topReferrers: Array<{ host: string; views: number }> = [];
  const deviceBreakdown = { desktop: 0, mobile: 0, tablet: 0 };

  try {
    const pageViews = await prisma.sitePageView.findMany({
      where: { createdAt: { gte: since30d } },
      select: {
        path: true,
        referrerHost: true,
        deviceType: true,
        visitorHash: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 25000,
    });

    const unique24h = new Set<string>();
    const unique7d = new Set<string>();
    const unique30d = new Set<string>();
    const pageMap = new Map<string, { views: number; visitors: Set<string> }>();
    const refMap = new Map<string, number>();

    for (const pv of pageViews) {
      views30d += 1;
      unique30d.add(pv.visitorHash);

      if (pv.createdAt >= since7d) {
        views7d += 1;
        unique7d.add(pv.visitorHash);
      }
      if (pv.createdAt >= since24h) {
        views24h += 1;
        unique24h.add(pv.visitorHash);
      }

      const dayKey = formatDayKey(pv.createdAt);
      const bucket = dayBuckets.get(dayKey);
      if (bucket) {
        bucket.views += 1;
        bucket.uniqueSet.add(pv.visitorHash);
      }

      const pEntry = pageMap.get(pv.path) || { views: 0, visitors: new Set<string>() };
      pEntry.views += 1;
      pEntry.visitors.add(pv.visitorHash);
      pageMap.set(pv.path, pEntry);

      const refKey = pv.referrerHost || "Direct / None";
      refMap.set(refKey, (refMap.get(refKey) || 0) + 1);

      if (pv.deviceType === "mobile") deviceBreakdown.mobile += 1;
      else if (pv.deviceType === "tablet") deviceBreakdown.tablet += 1;
      else deviceBreakdown.desktop += 1;
    }

    uniqueVisitors24h = unique24h.size;
    uniqueVisitors7d = unique7d.size;
    uniqueVisitors30d = unique30d.size;

    topPages = Array.from(pageMap.entries())
      .map(([path, info]) => ({
        path,
        views: info.views,
        uniqueVisitors: info.visitors.size,
      }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 6);

    topReferrers = Array.from(refMap.entries())
      .map(([host, views]) => ({ host, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 6);
  } catch {
    visitorTableReady = false;
  }

  const dailySeries = Array.from(dayBuckets.values()).map((b) => ({
    date: b.date,
    label: b.label,
    views: b.views,
    uniqueVisitors: b.uniqueSet.size,
    waitlistSignups: b.waitlistSignups,
    confirmedSignups: b.confirmedSignups,
  }));

  const deliveryDenominator = emailsSent + emailsBouncedOrFailed;
  const deliveryRate =
    deliveryDenominator > 0 ? Math.round((emailsDelivered / deliveryDenominator) * 100) : 100;

  return NextResponse.json(
    {
      metrics: {
        waitlistTotal,
        waitlistPending,
        waitlistConfirmed,
        waitlistInvited,
        waitlistActivated,
        waitlistSuppressed,
        usersTotal,
        usersActive,
        usersSuspendedOrRevoked,
        invitesPending,
        invitesExpired,
        emailsSent,
        emailsDelivered,
        emailsBouncedOrFailed,
      },
      visitorAnalytics: {
        tableReady: visitorTableReady,
        views24h,
        uniqueVisitors24h,
        views7d,
        uniqueVisitors7d,
        views30d,
        uniqueVisitors30d,
        topPages,
        topReferrers,
        deviceBreakdown,
      },
      dailySeries,
      emailDeliverability: {
        sent: emailsSent,
        delivered: emailsDelivered,
        bouncedOrFailed: emailsBouncedOrFailed,
        deliveryRate,
      },
      launchConfig: launchConfig || {
        id: "global",
        mode: "PRIVATE_BETA",
        emergencyPaused: false,
      },
      recentAudit,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
