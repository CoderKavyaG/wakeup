import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { gatewayFetch } from "@/lib/gatewayClient";

export async function POST(
  _request: Request,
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

  await prisma.machine.update({
    where: { id: machine.id },
    data: { revokedAt: new Date() },
  });

  // Immediately kick active session from Gateway
  await gatewayFetch("/internal/revoke", {
    method: "POST",
    body: { deviceId: machine.id },
    timeoutMs: 3000,
  }).catch(() => {});

  return NextResponse.json({ success: true, id: machine.id });
}
