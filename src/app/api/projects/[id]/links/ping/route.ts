import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { decrypt } from "@/lib/encryption";
import { checkInfrastructureLink } from "@/lib/infraHealthCheck";

export const dynamic = "force-dynamic";

function resolveRequestOrigin(request: Request): string | null {
  try {
    const u = new URL(request.url);
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
    const proto = request.headers.get("x-forwarded-proto") || u.protocol.replace(":", "");
    if (host) return `${proto}://${host}`;
    return u.origin;
  } catch {
    return null;
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;
    const { id } = await params;

    const [project, user] = await Promise.all([
      prisma.project.findUnique({ where: { id } }),
      prisma.user.findUnique({ where: { id: userId }, select: { githubToken: true } }),
    ]);
    if (!project || project.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const linkId = searchParams.get("linkId");

    const links = await prisma.projectLink.findMany({
      where: {
        projectId: id,
        ...(linkId ? { id: linkId } : {}),
      },
      orderBy: { createdAt: "asc" },
    });

    const requestOrigin = resolveRequestOrigin(request);
    const githubToken = user?.githubToken ? decrypt(user.githubToken) : null;

    const pingResults = await Promise.all(
      links.map(async (link) => {
        const result = await checkInfrastructureLink(link, {
          requestOrigin,
          githubToken,
        });

        const persistedStatus =
          result.httpStatus !== null
            ? result.httpStatus
            : result.healthState === "unreachable"
            ? 0
            : result.healthState === "unauthorized"
            ? 403
            : null;

        const updatedLink = await prisma.projectLink.update({
          where: { id: link.id },
          data: {
            lastStatus: persistedStatus,
            lastPinged: new Date(result.checkedAt),
          },
        });

        return {
          ...updatedLink,
          healthState: result.healthState,
          healthLabel: result.label,
          healthDetail: result.detail,
          latencyMs: result.latencyMs,
        };
      })
    );

    return NextResponse.json(pingResults);
  } catch (error) {
    console.error("Failed to ping links:", error);
    return NextResponse.json({ error: "Failed to ping links" }, { status: 500 });
  }
}
