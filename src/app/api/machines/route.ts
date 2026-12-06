import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { gatewayFetch } from "@/lib/gatewayClient";

export const dynamic = "force-dynamic";

export async function GET() {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const machines = await prisma.machine.findMany({
    where: {
      ownerUserId: session.user.id,
      revokedAt: null,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      displayName: true,
      platform: true,
      hostname: true,
      agentVersion: true,
      protocolVersion: true,
      capabilities: true,
      lastSeenAt: true,
      createdAt: true,
    },
  });

  let presenceMap: Record<string, any> = {};
  if (machines.length > 0) {
    try {
      const ids = machines.map((m) => m.id).join(",");
      const gw = await gatewayFetch(`/internal/presence?deviceIds=${encodeURIComponent(ids)}`, {
        timeoutMs: 2500,
      });
      if (gw.ok && gw.data?.presence) {
        presenceMap = gw.data.presence;
      }
    } catch {
      // Gateway may be offline in local-only mode; return machines with offline presence
    }
  }

  const enriched = machines.map((m) => {
    const p = presenceMap[m.id];
    return {
      ...m,
      online: Boolean(p?.online),
      presenceState: p?.online ? "online" : "offline",
      telemetry: p?.telemetry || null,
    };
  });

  return NextResponse.json({ machines: enriched });
}
