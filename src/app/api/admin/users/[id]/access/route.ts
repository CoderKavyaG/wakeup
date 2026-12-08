import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import { gatewayFetch } from "@/lib/gatewayClient";
import { revokeMachinesOnGateway } from "@/lib/gatewayRevoke";
import { FUNNEL_EVENTS, recordAnalyticsEvent } from "@/lib/analytics/funnel";

export const dynamic = "force-dynamic";

const ACTION_TO_STATUS: Record<string, "ACTIVE" | "SUSPENDED" | "REVOKED"> = {
  APPROVE: "ACTIVE",
  RESTORE: "ACTIVE",
  SUSPEND: "SUSPENDED",
  REVOKE: "REVOKED",
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action.toUpperCase() : "";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : undefined;

  const nextStatus = ACTION_TO_STATUS[action];
  if (!nextStatus) {
    return NextResponse.json({ error: "Invalid access action." }, { status: 400 });
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, accessStatus: true },
  });
  if (!target) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  if (target.id === gate.userId && nextStatus !== "ACTIVE") {
    return NextResponse.json(
      { error: "Administrators cannot suspend or revoke their own active session." },
      { status: 400 }
    );
  }

  if (target.role === "admin" && nextStatus !== "ACTIVE") {
    const otherActiveAdmins = await prisma.user.count({
      where: {
        role: "admin",
        accessStatus: "ACTIVE",
        id: { not: target.id },
      },
    });
    if (otherActiveAdmins === 0) {
      return NextResponse.json(
        { error: "Cannot suspend or revoke the last active administrator." },
        { status: 400 }
      );
    }
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: target.id },
      data: {
        accessStatus: nextStatus,
        approvedAt: nextStatus === "ACTIVE" ? now : undefined,
        approvedByUserId: nextStatus === "ACTIVE" ? gate.userId : undefined,
        revokedAt: nextStatus === "REVOKED" || nextStatus === "SUSPENDED" ? now : null,
        accessNote: note ?? `${action} by ${gate.user.email}`,
      },
      select: {
        id: true,
        email: true,
        role: true,
        accessStatus: true,
        approvedAt: true,
        revokedAt: true,
        accessNote: true,
      },
    });

    await tx.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: `USER_ACCESS_${action}`,
        targetType: "User",
        targetId: target.id,
        summary: `${action} beta access for ${target.email} (${target.accessStatus} -> ${nextStatus})`,
        metadata: { previousStatus: target.accessStatus, nextStatus, note: note || null },
      },
    });

    return user;
  });

  if (nextStatus === "ACTIVE") {
    await recordAnalyticsEvent({
      eventName: FUNNEL_EVENTS.BETA_ACCESS_APPROVED,
      dedupeKey: `beta_access_approved:${target.id}`,
      userId: target.id,
      path: "/admin",
    });
  }

  // Immediately disconnect active Machine Gateway WebSocket sessions when revoking/suspending access
  let gatewayRevocation = null;
  if (nextStatus === "SUSPENDED" || nextStatus === "REVOKED") {
    const activeMachines = await prisma.machine.findMany({
      where: { ownerUserId: target.id, revokedAt: null },
      select: { id: true },
    });
    gatewayRevocation = await revokeMachinesOnGateway(
      activeMachines.map((m) => m.id),
      gatewayFetch
    );
    if (!gatewayRevocation.complete) {
      await prisma.adminAuditLog.create({
        data: {
          actorUserId: gate.userId,
          actorEmail: gate.user.email,
          action: "GATEWAY_REVOKE_INCOMPLETE",
          targetType: "User",
          targetId: target.id,
          summary: `DB ${nextStatus} applied for ${target.email}, but Machine Gateway disconnect failed for ${gatewayRevocation.failedDeviceIds.length} device(s)`,
          metadata: {
            failedDeviceIds: gatewayRevocation.failedDeviceIds,
            errors: gatewayRevocation.errors,
          },
        },
      });
    }
  }

  return NextResponse.json({ user: updated, gatewayRevocation });
}
