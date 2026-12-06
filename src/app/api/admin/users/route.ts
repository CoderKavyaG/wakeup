import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const accessStatus = (searchParams.get("accessStatus") || "").trim();

  const where: Record<string, any> = {};
  if (q) {
    where.OR = [
      { email: { contains: q, mode: "insensitive" } },
      { name: { contains: q, mode: "insensitive" } },
    ];
  }
  if (accessStatus) where.accessStatus = accessStatus;

  const users = await prisma.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      accessStatus: true,
      approvedAt: true,
      approvedByUserId: true,
      revokedAt: true,
      accessNote: true,
      createdAt: true,
      _count: {
        select: { projects: true, tasks: true, machines: true },
      },
    },
  });

  return NextResponse.json(
    { users },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
