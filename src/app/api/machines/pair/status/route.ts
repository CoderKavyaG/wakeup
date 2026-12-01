import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const code = (searchParams.get("code") || "").trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ error: "Missing code" }, { status: 400 });
  }

  const token = await prisma.machinePairingToken.findUnique({
    where: { code },
    select: {
      code: true,
      hostname: true,
      platform: true,
      displayName: true,
      expiresAt: true,
      approvedAt: true,
      consumedAt: true,
      machineId: true,
    },
  });

  if (!token) {
    return NextResponse.json({ error: "Invalid pairing code" }, { status: 404 });
  }

  return NextResponse.json({
    code: token.code,
    hostname: token.hostname,
    platform: token.platform,
    displayName: token.displayName,
    expiresAt: token.expiresAt.toISOString(),
    expired: token.expiresAt < new Date(),
    approved: Boolean(token.approvedAt),
    machineId: token.machineId,
  });
}
