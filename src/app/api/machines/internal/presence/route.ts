import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyGatewayInternalSecret } from "@/lib/gatewayClient";

export async function POST(request: Request) {
  if (!verifyGatewayInternalSecret(request.headers.get("x-gateway-secret"))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json({ error: "Unsupported Media Type" }, { status: 415 });
  }

  const body = await request.json().catch(() => ({}));
  const { deviceId, agentVersion, platform, hostname } = body;
  if (typeof deviceId !== "string" || !/^[a-zA-Z0-9_-]{8,64}$/.test(deviceId.trim())) {
    return NextResponse.json({ error: "Invalid deviceId" }, { status: 400 });
  }

  await prisma.machine
    .update({
      where: { id: deviceId },
      data: {
        lastSeenAt: new Date(),
        ...(typeof agentVersion === "string" ? { agentVersion } : {}),
        ...(typeof platform === "string" ? { platform } : {}),
        ...(typeof hostname === "string" ? { hostname } : {}),
      },
    })
    .catch(() => {});

  return NextResponse.json({ ok: true });
}
