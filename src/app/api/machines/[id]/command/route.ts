import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { gatewayFetch } from "@/lib/gatewayClient";
import { isAllowedCapability } from "@/lib/machineProtocol";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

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

  if (!machine.capabilities.includes(action)) {
    return NextResponse.json({ error: `Capability "${action}" is not enabled on this machine` }, { status: 403 });
  }

  try {
    const gw = await gatewayFetch("/internal/command", {
      method: "POST",
      body: {
        deviceId: machine.id,
        action,
        payload,
        timeoutMs,
      },
      timeoutMs: (Number(timeoutMs) || 12000) + 2000,
    });

    if (!gw.ok) {
      return NextResponse.json(
        { error: gw.data?.error || "Gateway command failed", code: gw.data?.code },
        { status: gw.status }
      );
    }

    return NextResponse.json(gw.data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Machine Gateway unreachable";
    return NextResponse.json({ error: message, code: "gateway_unreachable" }, { status: 503 });
  }
}
