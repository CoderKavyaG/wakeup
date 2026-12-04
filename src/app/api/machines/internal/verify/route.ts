import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyGatewayInternalSecret } from "@/lib/gatewayClient";
import { filterAuthorizedCapabilities } from "@/lib/machineAuth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyGatewayInternalSecret(request.headers.get("x-gateway-secret"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = searchParams.get("deviceId");
  if (!deviceId) {
    return NextResponse.json({ error: "Missing deviceId" }, { status: 400 });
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

  return NextResponse.json({
    ...machine,
    capabilities: filterAuthorizedCapabilities(machine.capabilities),
  });
}
