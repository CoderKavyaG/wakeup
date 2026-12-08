import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/waitlistTokens";
import { normalizeEmail } from "@/lib/betaPolicy";
import { FUNNEL_EVENTS, recordAnalyticsEvent } from "@/lib/analytics/funnel";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const rawToken = typeof body?.token === "string" ? body.token.trim() : "";
  if (rawToken.length < 16) {
    return NextResponse.json({ error: "Invalid invitation token." }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, accessStatus: true },
  });
  if (!user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (user.accessStatus === "SUSPENDED" || user.accessStatus === "REVOKED") {
    return NextResponse.json(
      { error: "This account is not eligible to redeem invitations." },
      { status: 403 }
    );
  }

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const userEmail = normalizeEmail(user.email);

  const invite = await prisma.betaInvitation.findUnique({
    where: { tokenHash },
  });

  if (
    !invite ||
    invite.status !== "PENDING" ||
    invite.revokedAt ||
    invite.expiresAt <= now
  ) {
    return NextResponse.json(
      { error: "This invitation is invalid, revoked, or expired." },
      { status: 400 }
    );
  }

  if (normalizeEmail(invite.email) !== userEmail) {
    return NextResponse.json(
      {
        error:
          "This invitation was issued for a different Google email address. Sign in with the invited Google account.",
      },
      { status: 403 }
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.betaInvitation.updateMany({
      where: {
        id: invite.id,
        status: "PENDING",
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        status: "REDEEMED",
        redeemedAt: now,
        redeemedByUserId: user.id,
      },
    });
    if (updated.count !== 1) return { won: false };

    await tx.user.update({
      where: { id: user.id },
      data: {
        accessStatus: "ACTIVE",
        approvedAt: now,
        approvedByUserId: invite.invitedByUserId,
        revokedAt: null,
        accessNote: "Redeemed private-beta invitation",
      },
    });

    if (invite.leadId) {
      await tx.waitlistLead.updateMany({
        where: { id: invite.leadId },
        data: { status: "ACTIVATED", activatedUserId: user.id },
      });
    }

    await tx.adminAuditLog.create({
      data: {
        actorUserId: user.id,
        actorEmail: userEmail,
        action: "INVITATION_REDEEMED",
        targetType: "BetaInvitation",
        targetId: invite.id,
        summary: `${userEmail} redeemed private-beta invitation`,
      },
    });

    return { won: true };
  });

  if (!result.won) {
    return NextResponse.json(
      { error: "This invitation has already been redeemed." },
      { status: 409 }
    );
  }

  await recordAnalyticsEvent({
    eventName: FUNNEL_EVENTS.INVITE_REDEEMED,
    dedupeKey: `invite_redeemed:${invite.id}`,
    userId: user.id,
    path: "/invite",
  });
  await recordAnalyticsEvent({
    eventName: FUNNEL_EVENTS.BETA_ACCESS_APPROVED,
    dedupeKey: `beta_access_approved:${user.id}`,
    userId: user.id,
    path: "/invite",
  });

  return NextResponse.json({ ok: true });
}
