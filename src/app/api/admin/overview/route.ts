import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const now = new Date();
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
  ]);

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
