import { NextResponse } from "next/server";
import { generateText } from "ai";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { checkRateLimit } from "@/lib/ratelimit";
import {
  classifyNoteDeterministic,
  logAiOperation,
  resolveUserAi,
} from "@/lib/intelligence";

export async function POST(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const { allowed } = checkRateLimit(`classify-note:${userId}`, 30, 60_000);
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const { noteId, content, projectName } = await request.json();

    if (noteId) {
      const note = await prisma.note.findUnique({
        where: { id: noteId }
      });
      if (!note || note.userId !== userId) {
        return NextResponse.json({ error: "unauthorized" }, { status: 401 });
      }
    }

    if (!content) {
      return NextResponse.json({ error: "Content is required" }, { status: 400 });
    }

    const resolved = await resolveUserAi({
      userId,
      capability: "structured",
      feature: "classify_note",
    });

    let category: string;
    let source: "ai" | "deterministic" = "deterministic";

    if (!resolved.ok) {
      category = classifyNoteDeterministic(content);
    } else {
      const startedAt = Date.now();
      try {
        const { text: result } = await generateText({
          model: resolved.model,
          prompt: `Classify this developer note for the project '${projectName || "General"}': '${content}'. Reply with ONLY one word: feedback, bug, idea, or note`,
        });
        const normalized = result.trim().toLowerCase();
        category = ["feedback", "bug", "idea", "note"].includes(normalized)
          ? normalized
          : classifyNoteDeterministic(content);
        source = "ai";
        logAiOperation({
          feature: "classify_note",
          provider: resolved.provider,
          modelId: resolved.modelId,
          capability: "structured",
          ok: true,
          durationMs: Date.now() - startedAt,
        });
      } catch {
        logAiOperation({
          feature: "classify_note",
          provider: resolved.provider,
          modelId: resolved.modelId,
          capability: "structured",
          ok: false,
          durationMs: Date.now() - startedAt,
          code: "provider_error",
        });
        category = classifyNoteDeterministic(content);
      }
    }

    if (noteId) {
      await prisma.note.update({
        where: { id: noteId },
        data: { category }
      });
    }

    return NextResponse.json({ category, source });
  } catch (error) {
    console.error("Classification error:", error);
    const errorMessage = error instanceof Error ? error.message : "An error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
