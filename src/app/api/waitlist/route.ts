import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import {
  generateSecureToken,
  hashToken,
  isValidWaitlistEmail,
  normalizeWaitlistEmail,
  sanitizeAttribution,
} from "@/lib/waitlistTokens";
import { getPublicAppOrigin, sendAndRecordEmail } from "@/lib/email/resend";
import { renderPublishedWaitlistVerificationEmail } from "@/lib/email/templates";
import { parseAttributionFromInput } from "@/lib/analytics/attribution";
import { FUNNEL_EVENTS, recordAnalyticsEvent, sanitizeVisitorId } from "@/lib/analytics/funnel";
import {
  WK_REF_COOKIE,
  buildLinkedInShareUrl,
  buildXShareUrl,
  generateReferralCode,
  sanitizeReferralCode,
} from "@/lib/waitlistSession";

export const dynamic = "force-dynamic";

const GENERIC_SUCCESS_MESSAGE =
  "Check your inbox for a confirmation link to complete your waitlist signup.";

function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = await checkDistributedRateLimit({
      key: `waitlist-signup-ip:${ip}`,
      limit: 10,
      windowMs: 10 * 60_000,
    });
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    // Honeypot bot trap
    if (typeof body.website === "string" && body.website.trim().length > 0) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    if (!isValidWaitlistEmail(body.email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const email = normalizeWaitlistEmail(body.email);
    const emailLimit = await checkDistributedRateLimit({
      key: `waitlist-signup-email:${email}`,
      limit: 5,
      windowMs: 60 * 60_000,
    });
    if (!emailLimit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts for this email. Please check your inbox or wait." },
        { status: 429 }
      );
    }

    const attribution = sanitizeAttribution(body as Record<string, unknown>);
    const marketingConsent = body.marketingConsent !== false;
    const rawVerifyToken = generateSecureToken();
    const verifyTokenHash = hashToken(rawVerifyToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const existing = await prisma.waitlistLead.findUnique({
      where: { email },
      select: {
        id: true,
        status: true,
        confirmedAt: true,
        bouncedAt: true,
        complainedAt: true,
        referralCode: true,
        referralCount: true,
        referredByLeadId: true,
        createdAt: true,
      },
    });

    // Never reveal subscriber existence or send to suppressed/already-confirmed leads
    if (existing && (existing.bouncedAt || existing.complainedAt)) {
      return NextResponse.json({
        ok: true,
        verificationRequired: true,
        message: GENERIC_SUCCESS_MESSAGE,
      });
    }

    if (
      existing &&
      (existing.status === "CONFIRMED" ||
        existing.status === "APPROVED" ||
        existing.status === "INVITED" ||
        existing.status === "ACTIVATED")
    ) {
      let code = existing.referralCode;
      if (!code) {
        code = generateReferralCode();
        await prisma.waitlistLead
          .update({
            where: { id: existing.id },
            data: { referralCode: code },
          })
          .catch(() => {});
      }

      const origin = getPublicAppOrigin();
      const referralUrl = code ? `${origin}/?ref=${encodeURIComponent(code)}` : null;

      let queuePosition: number | null = null;
      if (existing.status === "CONFIRMED") {
        const ahead = await prisma.waitlistLead.count({
          where: {
            status: { in: ["CONFIRMED", "APPROVED", "INVITED", "ACTIVATED"] },
            createdAt: { lt: existing.createdAt },
          },
        });
        queuePosition = Math.max(1, ahead - existing.referralCount * 3 + 1);
      }

      return NextResponse.json({
        ok: true,
        alreadyConfirmed: true,
        verificationRequired: false,
        message: "You're already part of the Wakeup waitlist.",
        waitlistMember: {
          verified: true,
          status: existing.status,
          referralCode: code,
          referralUrl,
          referralCount: existing.referralCount,
          queuePosition,
          shareUrls: referralUrl
            ? {
                x: buildXShareUrl(referralUrl),
                linkedin: buildLinkedInShareUrl(referralUrl),
              }
            : null,
        },
      });
    }

    const cookieHeader = request.headers.get("cookie") || "";
    const refCookieMatch = cookieHeader.match(new RegExp(`(?:^|;\\s*)${WK_REF_COOKIE}=([^;]+)`));
    const incomingRefCode =
      sanitizeReferralCode((body as Record<string, unknown>).refCode) ||
      sanitizeReferralCode(refCookieMatch?.[1] ? decodeURIComponent(refCookieMatch[1]) : null);

    let resolvedReferrerLeadId: string | null = existing?.referredByLeadId || null;
    if (!resolvedReferrerLeadId && incomingRefCode) {
      const referrerLead = await prisma.waitlistLead.findFirst({
        where: {
          referralCode: incomingRefCode,
          status: { in: ["CONFIRMED", "APPROVED", "INVITED", "ACTIVATED"] },
        },
        select: { id: true, email: true },
      });
      if (referrerLead && referrerLead.email !== email && referrerLead.id !== existing?.id) {
        resolvedReferrerLeadId = referrerLead.id;
      }
    }

    const rawUnsubToken = generateSecureToken();
    const unsubTokenHash = hashToken(rawUnsubToken);
    const nextReferralCode = existing?.referralCode || generateReferralCode();

    const lead = await prisma.$transaction(async (tx) => {
      const targetLead = existing
        ? await tx.waitlistLead.update({
            where: { id: existing.id },
            data: {
              status: "PENDING_VERIFICATION",
              marketingConsent,
              unsubscribedAt: null,
              unsubscribeTokenHash: unsubTokenHash,
              referralCode: nextReferralCode,
              ...(resolvedReferrerLeadId && !existing.referredByLeadId
                ? { referredByLeadId: resolvedReferrerLeadId }
                : {}),
              ...attribution,
            },
          })
        : await tx.waitlistLead.create({
            data: {
              email,
              status: "PENDING_VERIFICATION",
              marketingConsent,
              unsubscribeTokenHash: unsubTokenHash,
              referralCode: nextReferralCode,
              referredByLeadId: resolvedReferrerLeadId,
              ...attribution,
            },
          });

      await tx.waitlistVerificationToken.create({
        data: {
          leadId: targetLead.id,
          tokenHash: verifyTokenHash,
          expiresAt,
        },
      });

      return targetLead;
    });

    const origin = getPublicAppOrigin();
    const verifyUrl = `${origin}/waitlist/verify?token=${encodeURIComponent(rawVerifyToken)}`;
    const unsubscribeUrl = `${origin}/waitlist/unsubscribe?token=${encodeURIComponent(rawUnsubToken)}`;
    const rendered = await renderPublishedWaitlistVerificationEmail({ verifyUrl });

    await sendAndRecordEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "waitlist_verification",
      leadId: lead.id,
      idempotencyKey: `waitlist-verify:${lead.id}:${verifyTokenHash.slice(0, 16)}`,
      unsubscribeUrl,
    });

    const vidCookieMatch = cookieHeader.match(/(?:^|;\s*)wk_vid=([^;]+)/);
    const visitorId =
      sanitizeVisitorId((body as Record<string, unknown>).visitorId) ||
      sanitizeVisitorId(vidCookieMatch?.[1] ? decodeURIComponent(vidCookieMatch[1]) : null);

    const parsedAttr = parseAttributionFromInput({
      path: "/",
      searchParams: {
        utm_source: attribution.utmSource || undefined,
        utm_medium: attribution.utmMedium || undefined,
        utm_campaign: attribution.utmCampaign || undefined,
        utm_content: typeof (body as Record<string, unknown>).utmContent === "string" ? String((body as Record<string, unknown>).utmContent) : undefined,
        utm_term: typeof (body as Record<string, unknown>).utmTerm === "string" ? String((body as Record<string, unknown>).utmTerm) : undefined,
        ref: incomingRefCode || undefined,
      },
      referrer: attribution.referrer || undefined,
      currentOriginHost: request.headers.get("host"),
    });

    await recordAnalyticsEvent({
      eventName: FUNNEL_EVENTS.WAITLIST_SUBMITTED,
      dedupeKey: `waitlist_submitted:${lead.id}`,
      visitorId,
      path: "/waitlist",
      attribution: parsedAttr.utmSource || parsedAttr.referrerHost || parsedAttr.refCode ? parsedAttr : undefined,
    });

    if (resolvedReferrerLeadId) {
      await recordAnalyticsEvent({
        eventName: FUNNEL_EVENTS.REFERRAL_SUBMITTED,
        dedupeKey: `referral_submitted:${lead.id}`,
        visitorId,
        path: "/waitlist",
        attribution: parsedAttr,
      });
    }

    return NextResponse.json({
      ok: true,
      verificationRequired: true,
      message: GENERIC_SUCCESS_MESSAGE,
    });
  } catch (err) {
    console.error("[/api/waitlist] error:", err);
    return NextResponse.json(
      { error: "Unable to process waitlist signup right now." },
      { status: 500 }
    );
  }
}
