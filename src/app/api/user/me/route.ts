import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        githubToken: true,
        githubUsername: true,
      },
    });

    return NextResponse.json({
      hasGithubToken: !!user?.githubToken,
      githubUsername: user?.githubUsername || null,
    }, { headers: { "Cache-Control": "no-store, private" } });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
