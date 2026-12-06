import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const ip = extractClientIp(request);
  const { allowed } = await checkDistributedRateLimit({
    key: `pair-status:${session.user.id}:${ip}`,
    limit: 20,
    windowMs: 60_000,
    failClosed: true,
  });
  if (!allowed) {
    return NextResponse.json({ error: "Too many status checks. Please wait a minute." }, { status: 429 });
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
