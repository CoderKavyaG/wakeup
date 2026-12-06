import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const { id } = await params;

    // Verify ownership
    const insight = await prisma.aIInsight.findUnique({
      where: { id },
    });
    if (!insight || insight.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const updated = await prisma.aIInsight.update({
      where: { id },
      data: { read: true }
    });
    return NextResponse.json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to mark insight as read";
    console.error(`[/api/intelligence/[id]] PATCH Error:`, message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
