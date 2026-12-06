import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { gatewayFetch } from "@/lib/gatewayClient";
import { isAllowedCapability } from "@/lib/machineProtocol";
import { canExecuteMachineCapability } from "@/lib/machineAuth";

export async function POST(
  request: Request,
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
  if (machine.revokedAt) {
    return NextResponse.json(
      { error: "Machine access has been revoked", code: "machine_revoked" },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const { action, payload = {}, timeoutMs } = body;

  if (typeof action !== "string" || !isAllowedCapability(action)) {
    return NextResponse.json({ error: `Action "${action}" is not allowed` }, { status: 400 });
  }

  if (!canExecuteMachineCapability(machine.capabilities, action)) {
    return NextResponse.json({ error: `Capability "${action}" is not enabled on this machine` }, { status: 403 });
  }

  const defaultTimeout = action === "workspace.pickFolder" ? 60000 : 12000;
  const maxTimeout = action === "workspace.pickFolder" ? 60000 : 30000;
  const boundedTimeout = Math.min(Math.max(Number(timeoutMs) || defaultTimeout, 1000), maxTimeout);

  try {
    const gw = await gatewayFetch("/internal/command", {
      method: "POST",
      body: {
        deviceId: machine.id,
        action,
        payload,
        timeoutMs: boundedTimeout,
      },
      timeoutMs: boundedTimeout + 2000,
    });

    if (!gw.ok) {
      return NextResponse.json(
        {
          error: gw.data?.error?.message || gw.data?.error || "Gateway command failed",
          code: gw.data?.error?.code || gw.data?.code,
        },
        { status: gw.status }
      );
    }

    return NextResponse.json(gw.data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Machine Gateway unreachable";
    return NextResponse.json({ error: message, code: "gateway_unreachable" }, { status: 503 });
  }
}
