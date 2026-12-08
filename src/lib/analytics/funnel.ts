import { prisma } from "@/lib/prisma";
import type { ParsedAttribution } from "./attribution";

export const FUNNEL_EVENTS = {
  LANDING_PAGE_VIEW: "landing_page_view",
  PRODUCT_INTEREST: "pricing_or_product_interest",
  WAITLIST_CTA_CLICKED: "waitlist_cta_clicked",
  WAITLIST_SUBMITTED: "waitlist_submitted",
  WAITLIST_VERIFIED: "waitlist_verified",
  SIGNUP_STARTED: "signup_started",
  SIGNUP_COMPLETED: "signup_completed",
  BETA_ACCESS_APPROVED: "beta_access_approved",
  INVITE_CREATED: "invite_created",
  INVITE_REDEEMED: "invite_redeemed",
  FIRST_DASHBOARD_VISIT: "first_dashboard_visit",
  FIRST_PROJECT_CREATED: "first_project_created",
  MACHINE_PAIRED: "machine_paired",
  REFERRAL_LINK_VISITED: "referral_link_visited",
  REFERRAL_LINK_COPIED: "referral_link_copied",
  SOCIAL_SHARE_CLICKED: "social_share_clicked",
  REFERRAL_SUBMITTED: "referral_submitted",
  REFERRAL_VERIFIED: "referral_verified",
} as const;

export type FunnelEventName = (typeof FUNNEL_EVENTS)[keyof typeof FUNNEL_EVENTS];

export const ALLOWED_CLIENT_EVENTS = new Set<string>([
  FUNNEL_EVENTS.LANDING_PAGE_VIEW,
  FUNNEL_EVENTS.PRODUCT_INTEREST,
  FUNNEL_EVENTS.WAITLIST_CTA_CLICKED,
  FUNNEL_EVENTS.SIGNUP_STARTED,
  FUNNEL_EVENTS.REFERRAL_LINK_COPIED,
  FUNNEL_EVENTS.SOCIAL_SHARE_CLICKED,
]);

export function sanitizeVisitorId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{12,64}$/.test(trimmed)) return null;
  return trimmed;
}

const ANALYTICS_WRITE_TIMEOUT_MS = 1500;

async function withFailOpenTimeout(work: Promise<unknown>, timeoutMs = ANALYTICS_WRITE_TIMEOUT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      work,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    // Analytics failures or timeouts must never break product flows
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function recordAnalyticsEvent(input: {
  eventName: FunnelEventName;
  dedupeKey?: string | null;
  visitorId?: string | null;
  userId?: string | null;
  path?: string | null;
  attribution?: Partial<ParsedAttribution>;
}): Promise<void> {
  await withFailOpenTimeout((async () => {
    let resolvedAttr: {
      channel: string | null;
      source: string | null;
      medium: string | null;
      campaign: string | null;
      content: string | null;
      term: string | null;
      referrerHost: string | null;
      landingPath: string | null;
    } = {
      channel: input.attribution?.channel || null,
      source: input.attribution?.normalizedSource || input.attribution?.utmSource || null,
      medium: input.attribution?.utmMedium || null,
      campaign: input.attribution?.utmCampaign || null,
      content: input.attribution?.utmContent || null,
      term: input.attribution?.utmTerm || null,
      referrerHost: input.attribution?.referrerHost || null,
      landingPath: input.attribution?.landingPath || null,
    };

    const vid = sanitizeVisitorId(input.visitorId);

    // Enrich missing attribution from stored first-party visitor record (first-touch/last-touch)
    if (!resolvedAttr.source && (vid || input.userId)) {
      const visitor = await prisma.analyticsVisitor.findFirst({
        where: vid ? { id: vid } : { userId: input.userId! },
        orderBy: { lastSeenAt: "desc" },
        select: {
          lastTouchChannel: true,
          lastTouchSource: true,
          lastTouchMedium: true,
          lastTouchCampaign: true,
          lastTouchContent: true,
          lastTouchTerm: true,
          lastReferrerHost: true,
          firstLandingPath: true,
        },
      });
      if (visitor) {
        resolvedAttr = {
          channel: visitor.lastTouchChannel,
          source: visitor.lastTouchSource,
          medium: visitor.lastTouchMedium,
          campaign: visitor.lastTouchCampaign,
          content: visitor.lastTouchContent,
          term: visitor.lastTouchTerm,
          referrerHost: visitor.lastReferrerHost,
          landingPath: visitor.firstLandingPath,
        };
      }
    }

    const cleanPath = input.path
      ? input.path.trim().split("?")[0].split("#")[0].slice(0, 200)
      : null;

    if (input.dedupeKey) {
      await prisma.analyticsEvent.upsert({
        where: { dedupeKey: input.dedupeKey },
        create: {
          eventName: input.eventName,
          dedupeKey: input.dedupeKey,
          visitorId: vid,
          userId: input.userId || null,
          path: cleanPath,
          channel: resolvedAttr.channel,
          source: resolvedAttr.source,
          medium: resolvedAttr.medium,
          campaign: resolvedAttr.campaign,
          content: resolvedAttr.content,
          term: resolvedAttr.term,
          referrerHost: resolvedAttr.referrerHost,
          landingPath: resolvedAttr.landingPath,
        },
        update: {},
      });
    } else {
      await prisma.analyticsEvent.create({
        data: {
          eventName: input.eventName,
          visitorId: vid,
          userId: input.userId || null,
          path: cleanPath,
          channel: resolvedAttr.channel,
          source: resolvedAttr.source,
          medium: resolvedAttr.medium,
          campaign: resolvedAttr.campaign,
          content: resolvedAttr.content,
          term: resolvedAttr.term,
          referrerHost: resolvedAttr.referrerHost,
          landingPath: resolvedAttr.landingPath,
        },
      });
    }
  })());
}

export async function reconcileVisitorWithUser(
  visitorId: string | null | undefined,
  userId: string
): Promise<void> {
  await withFailOpenTimeout((async () => {
    const vid = sanitizeVisitorId(visitorId);
    if (!vid || !userId) return;
    await prisma.analyticsVisitor.updateMany({
      where: { id: vid, userId: null },
      data: { userId },
    });
  })());
}
