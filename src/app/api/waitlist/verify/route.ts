import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import { generateSecureToken, hashToken } from "@/lib/waitlistTokens";
import { getPublicAppOrigin, sendAndRecordEmail } from "@/lib/email/resend";
import { renderPublishedWaitlistWelcomeEmail } from "@/lib/email/templates";
import { parseAttributionFromInput } from "@/lib/analytics/attribution";
import { FUNNEL_EVENTS, recordAnalyticsEvent } from "@/lib/analytics/funnel";
import {
  WK_NOTICE_COOKIE,
  WK_WAITLIST_LEAD_COOKIE,
  createLeadSessionCookieValue,
  createNoticeCookieValue,
  generateReferralCode,
} from "@/lib/waitlistSession";

export const dynamic = "force-dynamic";

async function redeemVerificationToken(rawToken: string | null) {
  if (!rawToken || rawToken.trim().length < 16) {
    return { ok: false as const, status: 400, error: "Invalid verification link." };
  }

  const tokenHash = hashToken(rawToken.trim());
  const now = new Date();

  const tokenRecord = await prisma.waitlistVerificationToken.findUnique({
    where: { tokenHash },
    include: {
      lead: {
        select: {
          id: true,
          email: true,
          status: true,
          confirmedAt: true,
          bouncedAt: true,
          complainedAt: true,
          utmSource: true,
          utmMedium: true,
          utmCampaign: true,
          referrer: true,
          referralCode: true,
          referredByLeadId: true,
        },
      },
    },
  });

  if (!tokenRecord || tokenRecord.consumedAt || tokenRecord.expiresAt <= now) {
    return {
      ok: false as const,
      status: 400,
      error: "This verification link is invalid or has expired.",
    };
  }

  const rawUnsubToken = generateSecureToken();
  const unsubTokenHash = hashToken(rawUnsubToken);
  const referralCode = tokenRecord.lead.referralCode || generateReferralCode();

  const txResult = await prisma.$transaction(async (tx) => {
    const consumed = await tx.waitlistVerificationToken.updateMany({
      where: { id: tokenRecord.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });

    if (consumed.count !== 1) {
      return { won: false as const, firstConfirmation: false };
    }

    const wasConfirmed = Boolean(tokenRecord.lead.confirmedAt);
    await tx.waitlistLead.update({
      where: { id: tokenRecord.lead.id },
      data: {
        status:
          tokenRecord.lead.status === "APPROVED" ||
          tokenRecord.lead.status === "INVITED" ||
          tokenRecord.lead.status === "ACTIVATED"
            ? tokenRecord.lead.status
            : "CONFIRMED",
        confirmedAt: tokenRecord.lead.confirmedAt || now,
        unsubscribeTokenHash: unsubTokenHash,
        referralCode,
      },
    });

    if (!wasConfirmed && tokenRecord.lead.referredByLeadId) {
      await tx.waitlistLead.updateMany({
        where: { id: tokenRecord.lead.referredByLeadId },
        data: { referralCount: { increment: 1 } },
      });
    }

    return { won: true as const, firstConfirmation: !wasConfirmed };
  });

  if (!txResult.won) {
    return {
      ok: false as const,
      status: 400,
      error: "This verification link has already been used.",
    };
  }

  if (
    txResult.firstConfirmation &&
    !tokenRecord.lead.bouncedAt &&
    !tokenRecord.lead.complainedAt
  ) {
    const origin = getPublicAppOrigin();
    const unsubscribeUrl = `${origin}/waitlist/unsubscribe?token=${encodeURIComponent(rawUnsubToken)}`;
    const referralUrl = `${origin}/?ref=${encodeURIComponent(referralCode)}`;
    const welcome = await renderPublishedWaitlistWelcomeEmail({ unsubscribeUrl, referralUrl });

    await sendAndRecordEmail({
      to: tokenRecord.lead.email,
      subject: welcome.subject,
      html: welcome.html,
      text: welcome.text,
      templateKey: "waitlist_welcome",
      leadId: tokenRecord.lead.id,
      idempotencyKey: `waitlist-welcome:${tokenRecord.lead.id}`,
      unsubscribeUrl,
    });

    const parsedAttr = parseAttributionFromInput({
      path: "/waitlist/verify",
      searchParams: {
        utm_source: tokenRecord.lead.utmSource || undefined,
        utm_medium: tokenRecord.lead.utmMedium || undefined,
        utm_campaign: tokenRecord.lead.utmCampaign || undefined,
      },
      referrer: tokenRecord.lead.referrer || undefined,
    });

    await recordAnalyticsEvent({
      eventName: FUNNEL_EVENTS.WAITLIST_VERIFIED,
      dedupeKey: `waitlist_verified:${tokenRecord.lead.id}`,
      path: "/waitlist/verify",
      attribution: parsedAttr.utmSource || parsedAttr.referrerHost ? parsedAttr : undefined,
    });

    if (tokenRecord.lead.referredByLeadId) {
      await recordAnalyticsEvent({
        eventName: FUNNEL_EVENTS.REFERRAL_VERIFIED,
        dedupeKey: `referral_verified:${tokenRecord.lead.id}`,
        path: "/waitlist/verify",
        attribution: parsedAttr.utmSource || parsedAttr.referrerHost ? parsedAttr : undefined,
      });
    }
  }

  return { ok: true as const, status: 200, leadId: tokenRecord.lead.id };
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rl = await checkDistributedRateLimit({
    key: `waitlist-verify:${ip}`,
    limit: 20,
    windowMs: 10 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many verification requests." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const res = await redeemVerificationToken(
    typeof body?.token === "string" ? body.token : null
  );
  if (!res.ok) {
    const errResponse = NextResponse.json(
      { error: res.error, redirectUrl: "/" },
      { status: res.status }
    );
    errResponse.cookies.set(
      WK_NOTICE_COOKIE,
      createNoticeCookieValue("verify_error", res.error),
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 10,
        secure: process.env.NODE_ENV === "production",
      }
    );
    return errResponse;
  }

  const okResponse = NextResponse.json({ ok: true, redirectUrl: "/" });
  okResponse.cookies.set(WK_NOTICE_COOKIE, createNoticeCookieValue("verified"), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 10,
    secure: process.env.NODE_ENV === "production",
  });
  okResponse.cookies.set(
    WK_WAITLIST_LEAD_COOKIE,
    createLeadSessionCookieValue(res.leadId),
    {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
      secure: process.env.NODE_ENV === "production",
    }
  );
  return okResponse;
}
