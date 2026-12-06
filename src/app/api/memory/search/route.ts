import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import { searchMemoriesDeterministic } from "@/lib/memorySearch";

interface SearchRequest {
  query: string;
  projectId?: string;
  limit?: number;
}

export async function POST(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const { allowed } = await checkDistributedRateLimit({
      key: `memory-search:${userId}`,
      limit: 30,
      windowMs: 60_000,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const { query, projectId, limit = 5 }: SearchRequest = await request.json();

    const payload = await searchMemoriesDeterministic(
      { userId, query, projectId, limit },
      {
        findMany: (args) =>
          prisma.memory.findMany({
            where: args.where as any,
            take: args.take,
            orderBy: args.orderBy,
          }),
      }
    );

    return NextResponse.json(payload);
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Search error";
    console.error("Memory search error:", errorMessage);
    return NextResponse.json(
      { error: errorMessage, results: [] },
      { status: 500 }
    );
  }
}
