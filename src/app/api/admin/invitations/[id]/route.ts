import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action.toUpperCase() : "";

  if (action !== "REVOKE") {
    return NextResponse.json({ error: "Unsupported invitation action." }, { status: 400 });
  }

  const invite = await prisma.betaInvitation.findUnique({ where: { id } });
  if (!invite) {
    return NextResponse.json({ error: "Invitation not found." }, { status: 404 });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.betaInvitation.update({
      where: { id },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
    await tx.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: "INVITATION_REVOKED",
        targetType: "BetaInvitation",
        targetId: id,
        summary: `Revoked beta invitation for ${invite.email}`,
      },
    });
    return row;
  });

  return NextResponse.json({ invitation: updated });
}
