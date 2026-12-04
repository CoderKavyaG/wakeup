import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const { allowed } = await checkDistributedRateLimit({
      key: `pair-complete:${ip}`,
      limit: 60,
      windowMs: 60_000,
      failClosed: true,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Too many polling requests" }, { status: 429 });
    }

    const { pollSecret } = await request.json();
    if (typeof pollSecret !== "string" || !pollSecret.trim()) {
      return NextResponse.json({ error: "Missing pollSecret" }, { status: 400 });
    }

    const token = await prisma.machinePairingToken.findUnique({
      where: { pollSecret: pollSecret.trim() },
    });

    if (!token) {
      return NextResponse.json({ error: "Invalid pairing token" }, { status: 404 });
    }
    if (token.expiresAt < new Date()) {
      return NextResponse.json({ error: "Pairing token expired" }, { status: 410 });
    }

    if (!token.approvedAt || !token.machineId) {
      return NextResponse.json({ status: "pending" });
    }

    if (token.consumedAt) {
      return NextResponse.json({ error: "Pairing token already consumed" }, { status: 409 });
    }

    const consumed = await prisma.machinePairingToken.updateMany({
      where: { id: token.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) {
      return NextResponse.json({ error: "Pairing token already consumed" }, { status: 409 });
    }

    return NextResponse.json({
      status: "approved",
      machineId: token.machineId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to complete pairing";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
