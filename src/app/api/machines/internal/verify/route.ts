import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyGatewayInternalSecret } from "@/lib/gatewayClient";
import { filterAuthorizedCapabilities } from "@/lib/machineAuth";
import { assertUserHasBetaAccess } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyGatewayInternalSecret(request.headers.get("x-gateway-secret"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = searchParams.get("deviceId")?.trim() || "";
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(deviceId)) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  const machine = await prisma.machine.findUnique({
    where: { id: deviceId },
    select: {
      id: true,
      ownerUserId: true,
      publicKey: true,
      revokedAt: true,
      capabilities: true,
    },
  });

  if (!machine) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const access = await assertUserHasBetaAccess(machine.ownerUserId);
  if (!access.allowed) {
    return NextResponse.json({ error: access.reason }, { status: 403 });
  }

  return NextResponse.json({
    ...machine,
    capabilities: filterAuthorizedCapabilities(machine.capabilities),
  });
}
