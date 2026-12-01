import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { MACHINE_CAPABILITIES } from "@/lib/machineProtocol";
import { checkRateLimit } from "@/lib/ratelimit";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { allowed } = checkRateLimit(`pair-approve:${session.user.id}`, 10, 60_000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many approval attempts. Please wait." }, { status: 429 });
  }

  try {
    const { code, displayName } = await request.json();
    if (typeof code !== "string" || !code.trim()) {
      return NextResponse.json({ error: "Pairing code is required" }, { status: 400 });
    }

    const token = await prisma.machinePairingToken.findUnique({
      where: { code: code.trim().toUpperCase() },
    });

    if (!token) {
      return NextResponse.json({ error: "Invalid pairing code" }, { status: 404 });
    }
    if (token.expiresAt < new Date()) {
      return NextResponse.json({ error: "Pairing code expired", code: "expired" }, { status: 410 });
    }
    if (token.approvedAt || token.consumedAt) {
      return NextResponse.json({ error: "Pairing code already used", code: "already_used" }, { status: 409 });
    }

    const claimed = await prisma.machinePairingToken.updateMany({
      where: {
        id: token.id,
        approvedAt: null,
        consumedAt: null,
      },
      data: {
        ownerUserId: session.user.id,
        approvedAt: new Date(),
      },
    });
    if (claimed.count !== 1) {
      return NextResponse.json({ error: "Pairing code already used", code: "already_used" }, { status: 409 });
    }

    const desiredName =
      (typeof displayName === "string" && displayName.trim()) || token.displayName;

    // Re-pair cleanly if the same user already has a non-revoked machine with this publicKey
    const existing = await prisma.machine.findFirst({
      where: {
        ownerUserId: session.user.id,
        publicKey: token.publicKey,
        revokedAt: null,
      },
    });

    const machine = existing
      ? await prisma.machine.update({
          where: { id: existing.id },
          data: {
            displayName: desiredName,
            hostname: token.hostname,
            platform: token.platform,
            lastSeenAt: new Date(),
          },
        })
      : await prisma.machine.create({
          data: {
            ownerUserId: session.user.id,
            displayName: desiredName,
            platform: token.platform,
            hostname: token.hostname,
            publicKey: token.publicKey,
            capabilities: [...MACHINE_CAPABILITIES],
            lastSeenAt: new Date(),
          },
        });

    await prisma.machinePairingToken.update({
      where: { id: token.id },
      data: {
        machineId: machine.id,
      },
    });

    return NextResponse.json({
      success: true,
      machine: {
        id: machine.id,
        displayName: machine.displayName,
        hostname: machine.hostname,
        platform: machine.platform,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to approve pairing";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
