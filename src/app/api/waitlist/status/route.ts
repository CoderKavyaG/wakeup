import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getPublicAppOrigin } from "@/lib/email/resend";
import {
  WK_NOTICE_COOKIE,
  WK_WAITLIST_LEAD_COOKIE,
  buildLinkedInShareUrl,
  buildXShareUrl,
  generateReferralCode,
  verifyLeadSessionCookieValue,
  verifyNoticeCookieValue,
} from "@/lib/waitlistSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const notice = verifyNoticeCookieValue(req.cookies.get(WK_NOTICE_COOKIE)?.value);
  const cookieLeadId = verifyLeadSessionCookieValue(
    req.cookies.get(WK_WAITLIST_LEAD_COOKIE)?.value
  );

  let lead = cookieLeadId
    ? await prisma.waitlistLead.findUnique({
        where: { id: cookieLeadId },
        select: {
          id: true,
          status: true,
          referralCode: true,
          referralCount: true,
          confirmedAt: true,
          createdAt: true,
        },
      })
    : null;

  if (!lead) {
    const session = await auth().catch(() => null);
    const email = session?.user?.email?.trim().toLowerCase();
    if (email) {
      lead = await prisma.waitlistLead.findUnique({
        where: { email },
        select: {
          id: true,
          status: true,
          referralCode: true,
          referralCount: true,
          confirmedAt: true,
          createdAt: true,
        },
      });
    }
  }

  let waitlistMember: {
    verified: boolean;
    status: string;
    referralCode: string | null;
    referralUrl: string | null;
    referralCount: number;
    queuePosition: number | null;
    shareUrls: { x: string; linkedin: string } | null;
  } | null = null;

  if (
    lead &&
    (lead.status === "CONFIRMED" ||
      lead.status === "APPROVED" ||
      lead.status === "INVITED" ||
      lead.status === "ACTIVATED" ||
      lead.status === "REJECTED")
  ) {
    let code = lead.referralCode;
    if (!code && lead.status !== "REJECTED") {
      code = generateReferralCode();
      await prisma.waitlistLead
        .update({
          where: { id: lead.id },
          data: { referralCode: code },
        })
        .catch(() => {});
    }

    const origin = getPublicAppOrigin();
    const referralUrl = code ? `${origin}/?ref=${encodeURIComponent(code)}` : null;

    let queuePosition: number | null = null;
    if (lead.status === "CONFIRMED") {
      const ahead = await prisma.waitlistLead.count({
        where: {
          status: { in: ["CONFIRMED", "APPROVED", "INVITED", "ACTIVATED"] },
          createdAt: { lt: lead.createdAt },
        },
      });
      queuePosition = Math.max(1, ahead - lead.referralCount * 3 + 1);
    }

    waitlistMember = {
      verified: lead.status !== "REJECTED",
      status: lead.status,
      referralCode: code,
      referralUrl,
      referralCount: lead.referralCount,
      queuePosition,
      shareUrls: referralUrl
        ? {
            x: buildXShareUrl(referralUrl),
            linkedin: buildLinkedInShareUrl(referralUrl),
          }
        : null,
    };
  }

  const waitlistCount = await prisma.waitlistLead
    .count({
      where: {
        status: { not: "REJECTED" },
      },
    })
    .catch(() => 0);

  return NextResponse.json(
    {
      notice: notice ? { kind: notice.kind, message: notice.message || null } : null,
      waitlistMember,
      waitlistCount,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function DELETE() {
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store, private" } }
  );
  res.cookies.set(WK_NOTICE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
