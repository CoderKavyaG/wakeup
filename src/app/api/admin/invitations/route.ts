import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import {
  generateSecureToken,
  hashToken,
  isValidWaitlistEmail,
  normalizeWaitlistEmail,
} from "@/lib/waitlistTokens";
import { getPublicAppOrigin, sendAndRecordEmail } from "@/lib/email/resend";
import { renderPublishedBetaInvitationEmail } from "@/lib/email/templates";
import { FUNNEL_EVENTS, recordAnalyticsEvent } from "@/lib/analytics/funnel";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const invitations = await prisma.betaInvitation.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      email: true,
      status: true,
      expiresAt: true,
      redeemedAt: true,
      revokedAt: true,
      invitedByUserId: true,
      leadId: true,
      note: true,
      createdAt: true,
    },
  });

  return NextResponse.json(
    { invitations },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function POST(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  if (!isValidWaitlistEmail(body?.email)) {
    return NextResponse.json({ error: "Valid email is required." }, { status: 400 });
  }

  const email = normalizeWaitlistEmail(body.email);
  const expiresDays = Math.min(30, Math.max(1, Number(body?.expiresDays || 7) || 7));
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : null;
  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000);

  const lead = await prisma.waitlistLead.findUnique({
    where: { email },
    select: { id: true, status: true },
  });

  const invitation = await prisma.$transaction(async (tx) => {
    const created = await tx.betaInvitation.create({
      data: {
        email,
        tokenHash,
        status: "PENDING",
        expiresAt,
        invitedByUserId: gate.userId,
        leadId: lead?.id || null,
        note,
      },
    });

    if (lead && lead.status !== "ACTIVATED") {
      await tx.waitlistLead.update({
        where: { id: lead.id },
        data: { status: "INVITED", invitedAt: new Date() },
      });
    }

    await tx.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: "INVITATION_CREATED",
        targetType: "BetaInvitation",
        targetId: created.id,
        summary: `Created private-beta invitation for ${email}`,
      },
    });

    return created;
  });

  const origin = getPublicAppOrigin();
  const inviteUrl = `${origin}/invite/${encodeURIComponent(rawToken)}`;
  const rendered = await renderPublishedBetaInvitationEmail({
    inviteUrl,
    approvedEmail: email,
    expiresDays,
  });

  const emailResult = await sendAndRecordEmail({
    to: email,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    templateKey: "beta_invitation",
    leadId: lead?.id,
    idempotencyKey: `beta-invite:${invitation.id}`,
  });

  await recordAnalyticsEvent({
    eventName: FUNNEL_EVENTS.INVITE_CREATED,
    dedupeKey: `invite_created:${invitation.id}`,
    path: "/admin",
  });

  return NextResponse.json({
    ok: true,
    invitation: {
      id: invitation.id,
      email: invitation.email,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
    },
    emailResult,
  });
}
