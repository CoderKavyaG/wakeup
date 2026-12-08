import { prisma } from "@/lib/prisma";
import { FUNNEL_EVENTS, type FunnelEventName } from "./funnel";
import {
  fetchVercelWebAnalytics,
  resolveDateWindow,
  type VercelAnalyticsResult,
} from "./vercelAnalyticsApi";

export const FUNNEL_STAGE_DEFINITIONS: Array<{
  stage: FunnelEventName;
  label: string;
}> = [
  { stage: FUNNEL_EVENTS.LANDING_PAGE_VIEW, label: "Landing Page View" },
  { stage: FUNNEL_EVENTS.PRODUCT_INTEREST, label: "Product / Showcase Interest" },
  { stage: FUNNEL_EVENTS.WAITLIST_CTA_CLICKED, label: "Waitlist CTA Clicked" },
  { stage: FUNNEL_EVENTS.WAITLIST_SUBMITTED, label: "Waitlist Submitted" },
  { stage: FUNNEL_EVENTS.WAITLIST_VERIFIED, label: "Waitlist Verified" },
  { stage: FUNNEL_EVENTS.SIGNUP_STARTED, label: "Google Sign-In Started" },
  { stage: FUNNEL_EVENTS.SIGNUP_COMPLETED, label: "Account Created" },
  { stage: FUNNEL_EVENTS.BETA_ACCESS_APPROVED, label: "Beta Access Approved" },
  { stage: FUNNEL_EVENTS.INVITE_CREATED, label: "Invite Created" },
  { stage: FUNNEL_EVENTS.INVITE_REDEEMED, label: "Invite Redeemed" },
  { stage: FUNNEL_EVENTS.FIRST_DASHBOARD_VISIT, label: "First Dashboard Visit" },
  { stage: FUNNEL_EVENTS.FIRST_PROJECT_CREATED, label: "First Project Created" },
  { stage: FUNNEL_EVENTS.MACHINE_PAIRED, label: "Machine Paired" },
];

export const SOCIAL_PLATFORM_ORDER: Array<{
  platform: string;
  label: string;
}> = [
  { platform: "linkedin", label: "LinkedIn" },
  { platform: "x", label: "X (Twitter)" },
  { platform: "reddit", label: "Reddit" },
  { platform: "github", label: "GitHub" },
  { platform: "producthunt", label: "Product Hunt" },
  { platform: "hackernews", label: "Hacker News" },
  { platform: "youtube", label: "YouTube" },
  { platform: "instagram", label: "Instagram" },
];

export function computeDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computeRatePct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function buildFunnelStages(countsByEvent: Record<string, number>) {
  const firstCount = countsByEvent[FUNNEL_STAGE_DEFINITIONS[0].stage] ?? 0;
  return FUNNEL_STAGE_DEFINITIONS.map((def, idx) => {
    const count = countsByEvent[def.stage] ?? 0;
    const prevCount =
      idx === 0 ? count : countsByEvent[FUNNEL_STAGE_DEFINITIONS[idx - 1].stage] ?? 0;
    const conversionFromStartPct =
      firstCount > 0 ? Math.min(100, computeRatePct(count, firstCount)) : 0;
    const stepConversionPct =
      idx === 0
        ? count > 0
          ? 100
          : 0
        : prevCount > 0
        ? Math.min(100, computeRatePct(count, prevCount))
        : 0;
    const dropOffPct =
      idx === 0 || prevCount <= 0
        ? 0
        : Math.max(0, Math.round((100 - stepConversionPct) * 10) / 10);

    return {
      stage: def.stage,
      label: def.label,
      count,
      conversionFromStartPct,
      stepConversionPct,
      dropOffPct,
    };
  });
}

function topCounts(items: Array<string | null | undefined>, limit = 10) {
  const map = new Map<string, number>();
  for (const item of items) {
    const key = item?.trim() || "Unknown";
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export async function getAdminAnalyticsOverview(params: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  source?: string | null;
  campaign?: string | null;
  includeVercel?: boolean;
}) {
  const window = resolveDateWindow({
    range: params.range,
    from: params.from,
    to: params.to,
  });

  const sourceFilter = params.source?.trim().toLowerCase() || null;
  const campaignFilter = params.campaign?.trim() || null;

  const pageViewWhereCurrent = {
    createdAt: { gte: window.since, lte: window.until },
    ...(sourceFilter ? { normalizedSource: sourceFilter } : {}),
    ...(campaignFilter ? { utmCampaign: campaignFilter } : {}),
  };

  const pageViewWherePrev = {
    createdAt: { gte: window.prevSince, lte: window.prevUntil },
    ...(sourceFilter ? { normalizedSource: sourceFilter } : {}),
    ...(campaignFilter ? { utmCampaign: campaignFilter } : {}),
  };

  const eventWhereCurrent = {
    createdAt: { gte: window.since, lte: window.until },
    ...(sourceFilter ? { source: sourceFilter } : {}),
    ...(campaignFilter ? { campaign: campaignFilter } : {}),
  };

  const eventWherePrev = {
    createdAt: { gte: window.prevSince, lte: window.prevUntil },
    ...(sourceFilter ? { source: sourceFilter } : {}),
    ...(campaignFilter ? { campaign: campaignFilter } : {}),
  };

  const [
    currentViews,
    prevViews,
    currentEvents,
    prevEvents,
    visitorsInWindow,
    filterOptionsRows,
    waitlistStatusGroups,
    topReferrerLeads,
    vercelResult,
  ] = await Promise.all([
    prisma.sitePageView.findMany({
      where: pageViewWhereCurrent,
      orderBy: { createdAt: "asc" },
      select: {
        path: true,
        referrerHost: true,
        deviceType: true,
        browser: true,
        os: true,
        visitorHash: true,
        visitorId: true,
        country: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
        utmContent: true,
        normalizedSource: true,
        channel: true,
        isEntry: true,
        createdAt: true,
      },
    }),
    prisma.sitePageView.findMany({
      where: pageViewWherePrev,
      select: {
        visitorHash: true,
        visitorId: true,
      },
    }),
    prisma.analyticsEvent.findMany({
      where: eventWhereCurrent,
      select: {
        id: true,
        eventName: true,
        visitorId: true,
        userId: true,
        channel: true,
        source: true,
        medium: true,
        campaign: true,
        content: true,
        createdAt: true,
      },
    }),
    prisma.analyticsEvent.findMany({
      where: eventWherePrev,
      select: {
        eventName: true,
        visitorId: true,
        userId: true,
        id: true,
      },
    }),
    prisma.analyticsVisitor.findMany({
      where: {
        lastSeenAt: { gte: window.since, lte: window.until },
        ...(sourceFilter ? { lastTouchSource: sourceFilter } : {}),
        ...(campaignFilter ? { lastTouchCampaign: campaignFilter } : {}),
      },
      select: {
        id: true,
        firstSeenAt: true,
        lastSeenAt: true,
        visitCount: true,
      },
    }),
    prisma.sitePageView.findMany({
      where: { createdAt: { gte: window.since, lte: window.until } },
      select: { normalizedSource: true, utmCampaign: true },
      distinct: ["normalizedSource", "utmCampaign"],
      take: 200,
    }),
    prisma.waitlistLead.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
    prisma.waitlistLead.findMany({
      where: { referralCount: { gt: 0 } },
      orderBy: { referralCount: "desc" },
      take: 10,
      select: {
        email: true,
        referralCode: true,
        referralCount: true,
        status: true,
      },
    }),
    params.includeVercel === false
      ? Promise.resolve<VercelAnalyticsResult>({
          configured: false,
          source: "vercel_web_analytics_api",
          requiredEnvVars: ["VERCEL_ACCESS_TOKEN", "VERCEL_PROJECT_ID"],
          error: "Vercel query skipped.",
        })
      : fetchVercelWebAnalytics({ since: window.since, until: window.until }),
  ]);

  const currentVisitorKeys = new Set(
    currentViews.map((v) => v.visitorId || v.visitorHash)
  );
  const prevVisitorKeys = new Set(
    prevViews.map((v) => v.visitorId || v.visitorHash)
  );

  let newVisitorsCount = 0;
  let returningVisitorsCount = 0;
  for (const vis of visitorsInWindow) {
    if (vis.firstSeenAt >= window.since && vis.visitCount <= 1) {
      newVisitorsCount += 1;
    } else {
      returningVisitorsCount += 1;
    }
  }
  if (visitorsInWindow.length === 0 && currentVisitorKeys.size > 0) {
    newVisitorsCount = currentVisitorKeys.size;
  }

  const countDistinctEvents = (
    rows: Array<{
      id: string;
      eventName: string;
      visitorId: string | null;
      userId: string | null;
    }>
  ) => {
    const sets = new Map<string, Set<string>>();
    for (const row of rows) {
      const key = row.userId || row.visitorId || row.id;
      let set = sets.get(row.eventName);
      if (!set) {
        set = new Set();
        sets.set(row.eventName, set);
      }
      set.add(key);
    }
    const out: Record<string, number> = {};
    for (const [k, s] of sets.entries()) {
      out[k] = s.size;
    }
    return out;
  };

  const currEventCounts = countDistinctEvents(currentEvents);
  const prevEventCounts = countDistinctEvents(prevEvents);

  const visitorsCount = currentVisitorKeys.size;
  const prevVisitorsCount = prevVisitorKeys.size;
  const pageviewsCount = currentViews.length;
  const prevPageviewsCount = prevViews.length;

  const waitlistSubmissions = currEventCounts[FUNNEL_EVENTS.WAITLIST_SUBMITTED] || 0;
  const prevWaitlistSubmissions =
    prevEventCounts[FUNNEL_EVENTS.WAITLIST_SUBMITTED] || 0;
  const waitlistVerified = currEventCounts[FUNNEL_EVENTS.WAITLIST_VERIFIED] || 0;
  const prevWaitlistVerified =
    prevEventCounts[FUNNEL_EVENTS.WAITLIST_VERIFIED] || 0;
  const signupsCompleted = currEventCounts[FUNNEL_EVENTS.SIGNUP_COMPLETED] || 0;
  const prevSignupsCompleted =
    prevEventCounts[FUNNEL_EVENTS.SIGNUP_COMPLETED] || 0;
  const betaApproved = currEventCounts[FUNNEL_EVENTS.BETA_ACCESS_APPROVED] || 0;
  const prevBetaApproved =
    prevEventCounts[FUNNEL_EVENTS.BETA_ACCESS_APPROVED] || 0;
  const activatedUsers = Math.max(
    currEventCounts[FUNNEL_EVENTS.FIRST_DASHBOARD_VISIT] || 0,
    currEventCounts[FUNNEL_EVENTS.FIRST_PROJECT_CREATED] || 0
  );
  const prevActivatedUsers = Math.max(
    prevEventCounts[FUNNEL_EVENTS.FIRST_DASHBOARD_VISIT] || 0,
    prevEventCounts[FUNNEL_EVENTS.FIRST_PROJECT_CREATED] || 0
  );

  // Acquisition aggregations
  const aggregateDimension = (
    dimFn: (v: (typeof currentViews)[number]) => string,
    evtDimFn: (e: (typeof currentEvents)[number]) => string
  ) => {
    const map = new Map<
      string,
      {
        visitors: Set<string>;
        pageviews: number;
        waitlist: Set<string>;
        signups: Set<string>;
        approved: Set<string>;
        activated: Set<string>;
      }
    >();

    const ensure = (key: string) => {
      let entry = map.get(key);
      if (!entry) {
        entry = {
          visitors: new Set(),
          pageviews: 0,
          waitlist: new Set(),
          signups: new Set(),
          approved: new Set(),
          activated: new Set(),
        };
        map.set(key, entry);
      }
      return entry;
    };

    for (const v of currentViews) {
      const e = ensure(dimFn(v));
      e.pageviews += 1;
      e.visitors.add(v.visitorId || v.visitorHash);
    }

    for (const ev of currentEvents) {
      const e = ensure(evtDimFn(ev));
      const actor = ev.userId || ev.visitorId || ev.id;
      if (ev.eventName === FUNNEL_EVENTS.WAITLIST_SUBMITTED) e.waitlist.add(actor);
      if (ev.eventName === FUNNEL_EVENTS.SIGNUP_COMPLETED) e.signups.add(actor);
      if (ev.eventName === FUNNEL_EVENTS.BETA_ACCESS_APPROVED) e.approved.add(actor);
      if (
        ev.eventName === FUNNEL_EVENTS.FIRST_DASHBOARD_VISIT ||
        ev.eventName === FUNNEL_EVENTS.FIRST_PROJECT_CREATED
      ) {
        e.activated.add(actor);
      }
    }

    return Array.from(map.entries())
      .map(([key, bucket]) => ({
        key,
        visitors: bucket.visitors.size,
        pageviews: bucket.pageviews,
        waitlist: bucket.waitlist.size,
        signups: bucket.signups.size,
        approved: bucket.approved.size,
        activated: bucket.activated.size,
        conversionRate: computeRatePct(
          bucket.waitlist.size + bucket.signups.size,
          Math.max(1, bucket.visitors.size)
        ),
      }))
      .sort((a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews);
  };

  const channels = aggregateDimension(
    (v) => v.channel || "direct",
    (e) => e.channel || "direct"
  );
  const sources = aggregateDimension(
    (v) => v.normalizedSource || "direct",
    (e) => e.source || "direct"
  );

  const mediumMap = new Map<string, { visitors: Set<string>; pageviews: number }>();
  const referrerMap = new Map<string, { visitors: Set<string>; pageviews: number }>();
  for (const v of currentViews) {
    const med = v.utmMedium || "(none)";
    const mb = mediumMap.get(med) || { visitors: new Set(), pageviews: 0 };
    mb.pageviews += 1;
    mb.visitors.add(v.visitorId || v.visitorHash);
    mediumMap.set(med, mb);

    const ref = v.referrerHost || "(direct / none)";
    const rb = referrerMap.get(ref) || { visitors: new Set(), pageviews: 0 };
    rb.pageviews += 1;
    rb.visitors.add(v.visitorId || v.visitorHash);
    referrerMap.set(ref, rb);
  }

  // Social platform matrix + campaign/content drill-down
  const socialPlatforms = SOCIAL_PLATFORM_ORDER.map(({ platform, label }) => {
    const platViews = currentViews.filter(
      (v) => (v.normalizedSource || "").toLowerCase() === platform
    );
    const platEvents = currentEvents.filter(
      (e) => (e.source || "").toLowerCase() === platform
    );
    const visitors = new Set(platViews.map((v) => v.visitorId || v.visitorHash));
    const waitlist = new Set(
      platEvents
        .filter((e) => e.eventName === FUNNEL_EVENTS.WAITLIST_SUBMITTED)
        .map((e) => e.userId || e.visitorId || e.id)
    );
    const signups = new Set(
      platEvents
        .filter((e) => e.eventName === FUNNEL_EVENTS.SIGNUP_COMPLETED)
        .map((e) => e.userId || e.visitorId || e.id)
    );
    const approved = new Set(
      platEvents
        .filter((e) => e.eventName === FUNNEL_EVENTS.BETA_ACCESS_APPROVED)
        .map((e) => e.userId || e.visitorId || e.id)
    );
    const activated = new Set(
      platEvents
        .filter(
          (e) =>
            e.eventName === FUNNEL_EVENTS.FIRST_DASHBOARD_VISIT ||
            e.eventName === FUNNEL_EVENTS.FIRST_PROJECT_CREATED
        )
        .map((e) => e.userId || e.visitorId || e.id)
    );

    const drillMap = new Map<
      string,
      {
        campaign: string;
        content: string | null;
        visitors: Set<string>;
        waitlist: Set<string>;
        signups: Set<string>;
      }
    >();
    for (const v of platViews) {
      const cName = v.utmCampaign || "(untagged)";
      const key = `${cName}||${v.utmContent || ""}`;
      const d = drillMap.get(key) || {
        campaign: cName,
        content: v.utmContent || null,
        visitors: new Set(),
        waitlist: new Set(),
        signups: new Set(),
      };
      d.visitors.add(v.visitorId || v.visitorHash);
      drillMap.set(key, d);
    }
    for (const e of platEvents) {
      const cName = e.campaign || "(untagged)";
      const key = `${cName}||${e.content || ""}`;
      const d = drillMap.get(key) || {
        campaign: cName,
        content: e.content || null,
        visitors: new Set(),
        waitlist: new Set(),
        signups: new Set(),
      };
      const actor = e.userId || e.visitorId || e.id;
      if (e.eventName === FUNNEL_EVENTS.WAITLIST_SUBMITTED) d.waitlist.add(actor);
      if (e.eventName === FUNNEL_EVENTS.SIGNUP_COMPLETED) d.signups.add(actor);
      drillMap.set(key, d);
    }

    return {
      platform,
      label,
      visitors: visitors.size,
      pageviews: platViews.length,
      waitlist: waitlist.size,
      signups: signups.size,
      approved: approved.size,
      activated: activated.size,
      conversionRate: computeRatePct(waitlist.size + signups.size, visitors.size),
      campaigns: Array.from(drillMap.values())
        .map((d) => ({
          campaign: d.campaign,
          content: d.content,
          visitors: d.visitors.size,
          waitlist: d.waitlist.size,
          signups: d.signups.size,
        }))
        .sort((a, b) => b.visitors - a.visitors)
        .slice(0, 8),
    };
  });

  // Campaign Performance table
  const campaignBuckets = new Map<
    string,
    {
      campaign: string;
      source: string;
      medium: string;
      content: string | null;
      visitors: Set<string>;
      pageviews: number;
      waitlist: Set<string>;
      verified: Set<string>;
      signups: Set<string>;
      approved: Set<string>;
      activated: Set<string>;
    }
  >();

  for (const v of currentViews) {
    if (!v.utmCampaign) continue;
    const key = `${v.utmCampaign}||${v.normalizedSource || "other"}||${v.utmMedium || "(none)"}||${v.utmContent || ""}`;
    const b = campaignBuckets.get(key) || {
      campaign: v.utmCampaign,
      source: v.normalizedSource || "other",
      medium: v.utmMedium || "(none)",
      content: v.utmContent || null,
      visitors: new Set(),
      pageviews: 0,
      waitlist: new Set(),
      verified: new Set(),
      signups: new Set(),
      approved: new Set(),
      activated: new Set(),
    };
    b.pageviews += 1;
    b.visitors.add(v.visitorId || v.visitorHash);
    campaignBuckets.set(key, b);
  }
  for (const ev of currentEvents) {
    if (!ev.campaign) continue;
    const key = `${ev.campaign}||${ev.source || "other"}||${ev.medium || "(none)"}||${ev.content || ""}`;
    const b = campaignBuckets.get(key) || {
      campaign: ev.campaign,
      source: ev.source || "other",
      medium: ev.medium || "(none)",
      content: ev.content || null,
      visitors: new Set(),
      pageviews: 0,
      waitlist: new Set(),
      verified: new Set(),
      signups: new Set(),
      approved: new Set(),
      activated: new Set(),
    };
    const actor = ev.userId || ev.visitorId || ev.id;
    if (ev.eventName === FUNNEL_EVENTS.WAITLIST_SUBMITTED) b.waitlist.add(actor);
    if (ev.eventName === FUNNEL_EVENTS.WAITLIST_VERIFIED) b.verified.add(actor);
    if (ev.eventName === FUNNEL_EVENTS.SIGNUP_COMPLETED) b.signups.add(actor);
    if (ev.eventName === FUNNEL_EVENTS.BETA_ACCESS_APPROVED) b.approved.add(actor);
    if (
      ev.eventName === FUNNEL_EVENTS.FIRST_DASHBOARD_VISIT ||
      ev.eventName === FUNNEL_EVENTS.FIRST_PROJECT_CREATED
    ) {
      b.activated.add(actor);
    }
    campaignBuckets.set(key, b);
  }

  const campaigns = Array.from(campaignBuckets.values())
    .map((b) => {
      const conversions = b.waitlist.size + b.signups.size;
      return {
        campaign: b.campaign,
        source: b.source,
        medium: b.medium,
        content: b.content,
        visitors: b.visitors.size,
        pageviews: b.pageviews,
        waitlist: b.waitlist.size,
        verified: b.verified.size,
        signups: b.signups.size,
        approved: b.approved.size,
        activated: b.activated.size,
        conversionRate: computeRatePct(conversions, Math.max(1, b.visitors.size)),
        trafficOnly: b.visitors.size >= 5 && conversions === 0,
      };
    })
    .sort((a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews);

  // Pages (top, entry, exit)
  const pageMap = new Map<string, { pageviews: number; visitors: Set<string> }>();
  const entryMap = new Map<string, number>();
  const lastPathByVisitor = new Map<string, string>();
  const firstPathByVisitor = new Map<string, string>();

  for (const v of currentViews) {
    const vid = v.visitorId || v.visitorHash;
    const pb = pageMap.get(v.path) || { pageviews: 0, visitors: new Set() };
    pb.pageviews += 1;
    pb.visitors.add(vid);
    pageMap.set(v.path, pb);

    if (v.isEntry) {
      entryMap.set(v.path, (entryMap.get(v.path) || 0) + 1);
    }
    if (!firstPathByVisitor.has(vid)) {
      firstPathByVisitor.set(vid, v.path);
    }
    lastPathByVisitor.set(vid, v.path);
  }
  if (entryMap.size === 0) {
    for (const path of firstPathByVisitor.values()) {
      entryMap.set(path, (entryMap.get(path) || 0) + 1);
    }
  }
  const exitMap = new Map<string, number>();
  for (const path of lastPathByVisitor.values()) {
    exitMap.set(path, (exitMap.get(path) || 0) + 1);
  }

  // Daily time series
  const dailyMap = new Map<
    string,
    {
      visitors: Set<string>;
      pageviews: number;
      waitlist: Set<string>;
      signups: Set<string>;
      approved: Set<string>;
    }
  >();
  for (const v of currentViews) {
    const day = v.createdAt.toISOString().slice(0, 10);
    const d = dailyMap.get(day) || {
      visitors: new Set(),
      pageviews: 0,
      waitlist: new Set(),
      signups: new Set(),
      approved: new Set(),
    };
    d.pageviews += 1;
    d.visitors.add(v.visitorId || v.visitorHash);
    dailyMap.set(day, d);
  }
  for (const ev of currentEvents) {
    const day = ev.createdAt.toISOString().slice(0, 10);
    const d = dailyMap.get(day) || {
      visitors: new Set(),
      pageviews: 0,
      waitlist: new Set(),
      signups: new Set(),
      approved: new Set(),
    };
    const actor = ev.userId || ev.visitorId || ev.id;
    if (ev.eventName === FUNNEL_EVENTS.WAITLIST_SUBMITTED) d.waitlist.add(actor);
    if (ev.eventName === FUNNEL_EVENTS.SIGNUP_COMPLETED) d.signups.add(actor);
    if (ev.eventName === FUNNEL_EVENTS.BETA_ACCESS_APPROVED) d.approved.add(actor);
    dailyMap.set(day, d);
  }

  const timeSeries = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]) => ({
      date,
      visitors: d.visitors.size,
      pageviews: d.pageviews,
      waitlist: d.waitlist.size,
      signups: d.signups.size,
      approved: d.approved.size,
    }));

  const availableSources = Array.from(
    new Set(
      filterOptionsRows
        .map((r) => r.normalizedSource)
        .filter((s): s is string => Boolean(s))
    )
  ).sort();
  const availableCampaigns = Array.from(
    new Set(
      filterOptionsRows
        .map((r) => r.utmCampaign)
        .filter((c): c is string => Boolean(c))
    )
  ).sort();

  const statusCountMap = new Map<string, number>();
  for (const g of waitlistStatusGroups) {
    statusCountMap.set(g.status, g._count._all);
  }
  const referralVisits = currEventCounts[FUNNEL_EVENTS.REFERRAL_LINK_VISITED] || 0;
  const referralSubmissions = currEventCounts[FUNNEL_EVENTS.REFERRAL_SUBMITTED] || 0;
  const referralVerified = currEventCounts[FUNNEL_EVENTS.REFERRAL_VERIFIED] || 0;
  const referralCopies = currEventCounts[FUNNEL_EVENTS.REFERRAL_LINK_COPIED] || 0;
  const xShareInitiated = new Set(
    currentEvents
      .filter((e) => e.eventName === FUNNEL_EVENTS.SOCIAL_SHARE_CLICKED && e.source === "x")
      .map((e) => e.userId || e.visitorId || e.id)
  ).size;
  const linkedinShareInitiated = new Set(
    currentEvents
      .filter((e) => e.eventName === FUNNEL_EVENTS.SOCIAL_SHARE_CLICKED && e.source === "linkedin")
      .map((e) => e.userId || e.visitorId || e.id)
  ).size;

  return {
    window: {
      range: window.preset,
      since: window.since.toISOString(),
      until: window.until.toISOString(),
      previousSince: window.prevSince.toISOString(),
      previousUntil: window.prevUntil.toISOString(),
      label: `${window.preset} (${window.dayCount}d)`,
    },
    filters: {
      source: sourceFilter,
      campaign: campaignFilter,
    },
    kpis: {
      visitors: {
        current: visitorsCount,
        previous: prevVisitorsCount,
        deltaPct: computeDeltaPct(visitorsCount, prevVisitorsCount),
      },
      pageviews: {
        current: pageviewsCount,
        previous: prevPageviewsCount,
        deltaPct: computeDeltaPct(pageviewsCount, prevPageviewsCount),
      },
      newVisitors: {
        current: newVisitorsCount,
        previous: 0,
        deltaPct: null,
      },
      returningVisitors: {
        current: returningVisitorsCount,
        previous: 0,
        deltaPct: null,
      },
      waitlistSubmissions: {
        current: waitlistSubmissions,
        previous: prevWaitlistSubmissions,
        deltaPct: computeDeltaPct(waitlistSubmissions, prevWaitlistSubmissions),
      },
      waitlistVerified: {
        current: waitlistVerified,
        previous: prevWaitlistVerified,
        deltaPct: computeDeltaPct(waitlistVerified, prevWaitlistVerified),
      },
      signupsCompleted: {
        current: signupsCompleted,
        previous: prevSignupsCompleted,
        deltaPct: computeDeltaPct(signupsCompleted, prevSignupsCompleted),
      },
      betaApproved: {
        current: betaApproved,
        previous: prevBetaApproved,
        deltaPct: computeDeltaPct(betaApproved, prevBetaApproved),
      },
      activatedUsers: {
        current: activatedUsers,
        previous: prevActivatedUsers,
        deltaPct: computeDeltaPct(activatedUsers, prevActivatedUsers),
      },
      visitorToWaitlistRate: computeRatePct(waitlistSubmissions, visitorsCount),
      waitlistVerifyRate: computeRatePct(waitlistVerified, waitlistSubmissions),
      signupToApprovalRate: computeRatePct(betaApproved, signupsCompleted),
      approvalToActivationRate: computeRatePct(activatedUsers, betaApproved),
    },
    acquisition: {
      channels,
      sources,
      mediums: Array.from(mediumMap.entries())
        .map(([key, b]) => ({ key, visitors: b.visitors.size, pageviews: b.pageviews }))
        .sort((a, b) => b.visitors - a.visitors),
      referrers: Array.from(referrerMap.entries())
        .map(([key, b]) => ({ key, visitors: b.visitors.size, pageviews: b.pageviews }))
        .sort((a, b) => b.visitors - a.visitors)
        .slice(0, 15),
    },
    socialPlatforms,
    campaigns,
    pages: {
      topPages: Array.from(pageMap.entries())
        .map(([path, b]) => ({
          path,
          pageviews: b.pageviews,
          uniqueVisitors: b.visitors.size,
        }))
        .sort((a, b) => b.pageviews - a.pageviews)
        .slice(0, 20),
      entryPages: Array.from(entryMap.entries())
        .map(([path, entries]) => ({ path, entries }))
        .sort((a, b) => b.entries - a.entries)
        .slice(0, 15),
      exitPages: Array.from(exitMap.entries())
        .map(([path, exits]) => ({ path, exits }))
        .sort((a, b) => b.exits - a.exits)
        .slice(0, 15),
    },
    geographyAndTech: {
      countries: topCounts(currentViews.map((v) => v.country), 12),
      devices: topCounts(currentViews.map((v) => v.deviceType), 6),
      browsers: topCounts(currentViews.map((v) => v.browser), 8),
      oses: topCounts(currentViews.map((v) => v.os), 8),
    },
    funnel: buildFunnelStages(currEventCounts),
    timeSeries,
    vercel: vercelResult,
    availableFilters: {
      sources: availableSources,
      campaigns: availableCampaigns,
    },
    waitlistBreakdown: {
      pendingVerification: statusCountMap.get("PENDING_VERIFICATION") || 0,
      confirmedAwaitingReview: statusCountMap.get("CONFIRMED") || 0,
      approved: (statusCountMap.get("APPROVED") || 0) + (statusCountMap.get("INVITED") || 0),
      rejected: statusCountMap.get("REJECTED") || 0,
      activated: statusCountMap.get("ACTIVATED") || 0,
    },
    referrals: {
      referralVisits,
      referralSubmissions,
      referralVerified,
      referralCopies,
      xShareInitiated,
      linkedinShareInitiated,
      uniqueReferrers: topReferrerLeads.length,
      referralConversionRate: computeRatePct(referralVerified, referralVisits),
      topReferrers: topReferrerLeads,
    },
  };
}
