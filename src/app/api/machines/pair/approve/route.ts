import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { MACHINE_CAPABILITIES } from "@/lib/machineProtocol";
import { checkDistributedRateLimit } from "@/lib/ratelimit";

export async function POST(request: Request) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const userId = session.user.id;
  const { allowed } = await checkDistributedRateLimit({
    key: `pair-approve:${userId}`,
    limit: 10,
    windowMs: 60_000,
    failClosed: true,
  });
  if (!allowed) {
    return NextResponse.json({ error: "Too many approval attempts. Please wait." }, { status: 429 });
  }

  try {
    const { code, displayName } = await request.json();
    if (typeof code !== "string" || !code.trim()) {
      return NextResponse.json({ error: "Pairing code is required" }, { status: 400 });
    }

    const normalizedCode = code.trim().toUpperCase();
    const result = await prisma.$transaction(async (tx) => {
      const token = await tx.machinePairingToken.findUnique({
        where: { code: normalizedCode },
      });

      if (!token) {
        return { status: 404 as const, body: { error: "Invalid pairing code" } };
      }
      if (token.expiresAt < new Date()) {
        return { status: 410 as const, body: { error: "Pairing code expired", code: "expired" } };
      }
      if (token.approvedAt || token.consumedAt) {
        return { status: 409 as const, body: { error: "Pairing code already used", code: "already_used" } };
      }

      const claimed = await tx.machinePairingToken.updateMany({
        where: {
          id: token.id,
          approvedAt: null,
          consumedAt: null,
        },
        data: {
          ownerUserId: userId,
          approvedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        return { status: 409 as const, body: { error: "Pairing code already used", code: "already_used" } };
      }

      const desiredName =
        (typeof displayName === "string" && displayName.trim()) || token.displayName;

      // Re-pair cleanly if the same user already has a non-revoked machine with this publicKey
      const existing = await tx.machine.findFirst({
        where: {
          ownerUserId: userId,
          publicKey: token.publicKey,
          revokedAt: null,
        },
      });

      const machine = existing
        ? await tx.machine.update({
            where: { id: existing.id },
            data: {
              displayName: desiredName,
              hostname: token.hostname,
              platform: token.platform,
              lastSeenAt: new Date(),
            },
          })
        : await tx.machine.create({
            data: {
              ownerUserId: userId,
              displayName: desiredName,
              platform: token.platform,
              hostname: token.hostname,
              publicKey: token.publicKey,
              capabilities: [...MACHINE_CAPABILITIES],
              lastSeenAt: new Date(),
            },
          });

      await tx.machinePairingToken.update({
        where: { id: token.id },
        data: {
          machineId: machine.id,
        },
      });

      return {
        status: 200 as const,
        body: {
          success: true,
          machine: {
            id: machine.id,
            displayName: machine.displayName,
            hostname: machine.hostname,
            platform: machine.platform,
          },
        },
      };
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to approve pairing";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
