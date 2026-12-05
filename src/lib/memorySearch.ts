export interface MemorySearchItem {
  id: string;
  content: string;
  sourceType: string;
  projectId: string | null;
  metadata: unknown;
}

export interface MemorySearchDeps {
  findMany: (args: {
    where: Record<string, unknown>;
    take: number;
    orderBy: { createdAt: "desc" };
  }) => Promise<MemorySearchItem[]>;
}

/**
 * Deterministic SQL-backed memory search.
 * Never invokes external embedding providers or reads server-level OPENAI_API_KEY.
 */
export async function searchMemoriesDeterministic(
  params: {
    userId: string;
    query: string;
    projectId?: string;
    limit?: number;
  },
  deps: MemorySearchDeps
) {
  const trimmed = params.query.trim();
  if (!trimmed) {
    return { results: [], query: params.query, source: "deterministic" as const };
  }

  const scopeWhere = params.projectId
    ? { projectId: params.projectId, project: { userId: params.userId } }
    : { project: { userId: params.userId } };

  const matched = await deps.findMany({
    where: {
      ...scopeWhere,
      content: { contains: trimmed, mode: "insensitive" },
    },
    take: params.limit ?? 5,
    orderBy: { createdAt: "desc" },
  });

  return {
    results: matched.map((m) => ({
      id: m.id,
      content: m.content,
      score: 100,
      sourceType: m.sourceType,
      projectId: m.projectId,
      metadata: m.metadata,
    })),
    query: params.query,
    source: "deterministic" as const,
  };
}
