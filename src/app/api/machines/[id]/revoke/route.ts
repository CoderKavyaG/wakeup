import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { gatewayFetch } from "@/lib/gatewayClient";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const { id } = await context.params;
  const machine = await prisma.machine.findUnique({ where: { id } });

  if (!machine || machine.ownerUserId !== session.user.id) {
    return NextResponse.json({ error: "Machine not found" }, { status: 404 });
  }

  await prisma.machine.update({
    where: { id: machine.id },
    data: { revokedAt: new Date() },
  });

  // Fail closed if active Gateway disconnect cannot be confirmed
  try {
    const gw = await gatewayFetch("/internal/revoke", {
      method: "POST",
      body: { deviceId: machine.id },
      timeoutMs: 3000,
    });
    if (!gw.ok) {
      return NextResponse.json(
        {
          error: "Machine marked revoked in registry, but Gateway failed to acknowledge disconnect.",
          code: "gateway_revoke_failed",
          revoked: true,
          gatewayDisconnected: false,
        },
        { status: 502 }
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gateway revoke notification failed";
    return NextResponse.json(
      {
        error: `Machine marked revoked in registry, but Gateway disconnect failed: ${message}`,
        code: "gateway_revoke_failed",
        revoked: true,
        gatewayDisconnected: false,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({ success: true, id: machine.id, gatewayDisconnected: true });
}
