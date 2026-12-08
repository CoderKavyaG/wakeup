import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import { generateSecureToken, hashToken } from "@/lib/waitlistTokens";
import { getPublicAppOrigin, sendAndRecordEmail } from "@/lib/email/resend";
import {
  renderPublishedBetaInvitationEmail,
  renderPublishedWaitlistRejectionEmail,
} from "@/lib/email/templates";
import { createNoticeCookieValue } from "@/lib/waitlistSession";
import { FUNNEL_EVENTS, recordAnalyticsEvent } from "@/lib/analytics/funnel";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const action =
    typeof body?.action === "string" ? body.action.trim().toUpperCase() : "";

  if (action !== "APPROVE" && action !== "REJECT" && action !== "RETRY_EMAIL") {
    return NextResponse.json(
      { error: "Action must be APPROVE, REJECT, or RETRY_EMAIL." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const lead = await prisma.waitlistLead.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      status: true,
      bouncedAt: true,
      complainedAt: true,
      unsubscribedAt: true,
      lastEmailError: true,
    },
  });

  if (!lead) {
    return NextResponse.json(
      { error: "Waitlist lead not found." },
      { status: 404, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const now = new Date();
  const origin = getPublicAppOrigin();

  if (action === "APPROVE") {
    if (
      lead.status === "APPROVED" ||
      lead.status === "INVITED" ||
      lead.status === "ACTIVATED"
    ) {
      return NextResponse.json(
        { error: "This waitlist request is already approved or activated." },
        { status: 409, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const expiresDays = 7;
    const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000);

    const invitation = await prisma.$transaction(async (tx) => {
      await tx.waitlistLead.update({
        where: { id: lead.id },
        data: {
          status: "APPROVED",
          approvedAt: now,
          invitedAt: now,
          rejectedAt: null,
          lastEmailError: null,
        },
      });

      const inv = await tx.betaInvitation.create({
        data: {
          email: lead.email,
          tokenHash,
          status: "PENDING",
          expiresAt,
          invitedByUserId: gate.userId,
          leadId: lead.id,
          note: "Approved from waitlist",
        },
      });

      // If user already signed in as PENDING, promote immediately
      await tx.user.updateMany({
        where: { email: lead.email, accessStatus: "PENDING" },
        data: {
          accessStatus: "ACTIVE",
          approvedAt: now,
          approvedByUserId: gate.userId,
          accessNote: "Approved from waitlist",
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: gate.userId,
          actorEmail: gate.user.email,
          action: "WAITLIST_APPROVED",
          targetType: "WaitlistLead",
          targetId: lead.id,
          summary: `Approved waitlist request for ${lead.email}`,
        },
      });

      return inv;
    });

    const inviteUrl = `${origin}/invite/${encodeURIComponent(rawToken)}`;
    const rendered = await renderPublishedBetaInvitationEmail({
      inviteUrl,
      approvedEmail: lead.email,
      expiresDays,
    });

    const emailResult = await sendAndRecordEmail({
      to: lead.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "beta_invitation",
      leadId: lead.id,
      idempotencyKey: `beta-invite:${invitation.id}`,
    });

    if (!emailResult.ok) {
      const errMsg = emailResult.error || "Email delivery failed";
      await prisma.waitlistLead.update({
        where: { id: lead.id },
        data: { lastEmailError: errMsg.slice(0, 300) },
      });
    }

    await recordAnalyticsEvent({
      eventName: FUNNEL_EVENTS.INVITE_CREATED,
      dedupeKey: `invite_created:${invitation.id}`,
      path: "/admin",
    });

    return NextResponse.json(
      {
        ok: true,
        status: "APPROVED",
        emailDelivered: emailResult.ok,
        emailError: emailResult.ok ? null : emailResult.error || "Email failed",
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  if (action === "REJECT") {
    if (
      lead.status === "APPROVED" ||
      lead.status === "INVITED" ||
      lead.status === "ACTIVATED"
    ) {
      return NextResponse.json(
        { error: "Cannot reject an already approved or activated user." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }
    if (lead.status === "REJECTED") {
      return NextResponse.json(
        { error: "This waitlist request is already rejected." },
        { status: 409, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const rawUnsub = generateSecureToken();
    const unsubHash = hashToken(rawUnsub);

    await prisma.$transaction(async (tx) => {
      await tx.waitlistLead.update({
        where: { id: lead.id },
        data: {
          status: "REJECTED",
          rejectedAt: now,
          lastEmailError: null,
          unsubscribeTokenHash: unsubHash,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: gate.userId,
          actorEmail: gate.user.email,
          action: "WAITLIST_REJECTED",
          targetType: "WaitlistLead",
          targetId: lead.id,
          summary: `Reviewed and rejected waitlist request for ${lead.email}`,
        },
      });
    });

    const noticeToken = createNoticeCookieValue(
      "rejected",
      undefined,
      30 * 24 * 60 * 60 * 1000
    );
    const homeUrl = `${origin}/api/waitlist/notice?t=${encodeURIComponent(noticeToken)}`;
    const unsubscribeUrl = `${origin}/waitlist/unsubscribe?token=${encodeURIComponent(rawUnsub)}`;
    const rendered = await renderPublishedWaitlistRejectionEmail({ homeUrl, unsubscribeUrl });

    const emailResult = await sendAndRecordEmail({
      to: lead.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "waitlist_rejection",
      leadId: lead.id,
      idempotencyKey: `waitlist-rejection:${lead.id}`,
      unsubscribeUrl,
    });

    if (!emailResult.ok) {
      const errMsg = emailResult.error || "Rejection email delivery failed";
      await prisma.waitlistLead.update({
        where: { id: lead.id },
        data: { lastEmailError: errMsg.slice(0, 300) },
      });
    }

    return NextResponse.json(
      {
        ok: true,
        status: "REJECTED",
        emailDelivered: emailResult.ok,
        emailError: emailResult.ok ? null : emailResult.error || "Email failed",
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  // RETRY_EMAIL
  if (lead.status === "APPROVED" || lead.status === "INVITED") {
    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const expiresDays = 7;
    const expiresAt = new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000);

    const invitation = await prisma.betaInvitation.create({
      data: {
        email: lead.email,
        tokenHash,
        status: "PENDING",
        expiresAt,
        invitedByUserId: gate.userId,
        leadId: lead.id,
        note: "Retried approval email from admin",
      },
    });
    const inviteUrl = `${origin}/invite/${encodeURIComponent(rawToken)}`;
    const rendered = await renderPublishedBetaInvitationEmail({
      inviteUrl,
      approvedEmail: lead.email,
      expiresDays,
    });
    const emailResult = await sendAndRecordEmail({
      to: lead.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "beta_invitation",
      leadId: lead.id,
      idempotencyKey: `beta-invite:${invitation.id}`,
    });

    await prisma.waitlistLead.update({
      where: { id: lead.id },
      data: {
        lastEmailError: emailResult.ok
          ? null
          : (emailResult.error || "Retry failed").slice(0, 300),
      },
    });

    return NextResponse.json(
      {
        ok: emailResult.ok,
        emailDelivered: emailResult.ok,
        emailError: emailResult.ok ? null : emailResult.error || "Retry failed",
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  if (lead.status === "REJECTED") {
    const rawUnsub = generateSecureToken();
    const unsubHash = hashToken(rawUnsub);
    await prisma.waitlistLead.update({
      where: { id: lead.id },
      data: { unsubscribeTokenHash: unsubHash },
    });
    const noticeToken = createNoticeCookieValue(
      "rejected",
      undefined,
      30 * 24 * 60 * 60 * 1000
    );
    const homeUrl = `${origin}/api/waitlist/notice?t=${encodeURIComponent(noticeToken)}`;
    const unsubscribeUrl = `${origin}/waitlist/unsubscribe?token=${encodeURIComponent(rawUnsub)}`;
    const rendered = await renderPublishedWaitlistRejectionEmail({ homeUrl, unsubscribeUrl });
    const emailResult = await sendAndRecordEmail({
      to: lead.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "waitlist_rejection",
      leadId: lead.id,
      idempotencyKey: `waitlist-rejection:${lead.id}:retry:${Date.now()}`,
      unsubscribeUrl,
    });
    await prisma.waitlistLead.update({
      where: { id: lead.id },
      data: {
        lastEmailError: emailResult.ok
          ? null
          : (emailResult.error || "Retry failed").slice(0, 300),
      },
    });
    return NextResponse.json(
      {
        ok: emailResult.ok,
        emailDelivered: emailResult.ok,
        emailError: emailResult.ok ? null : emailResult.error || "Retry failed",
      },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  return NextResponse.json(
    { error: "Retry is only available for approved or rejected waitlist leads." },
    { status: 400, headers: { "Cache-Control": "no-store, private" } }
  );
}
