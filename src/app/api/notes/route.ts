import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";

export async function GET(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const url = new URL(request.url);
    const projectId = url.searchParams.get('projectId');
    
    const whereClause: any = {
      userId,
      NOT: {
        source: {
          in: ["cockpit_helpful", "cockpit_unhelpful"]
        }
      }
    };
    if (projectId) {
      whereClause.projectId = projectId;
    }

    const notes = await prisma.note.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' }
    });
    return NextResponse.json(notes);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const body = await request.json();
    const { content, projectId, category } = body;
    const input = (content || "").trim();

    if (!input) {
      return NextResponse.json({ error: "Content is required" }, { status: 400 });
    }
    if (input.length > 2000) {
      return NextResponse.json({ error: "Input too long (max 2000 chars)" }, { status: 400 });
    }

    if (projectId) {
      const ownedProject = await prisma.project.findFirst({
        where: { id: projectId, userId },
        select: { id: true },
      });
      if (!ownedProject) {
        return NextResponse.json({ error: "Project not found" }, { status: 404 });
      }
    }

    const note = await prisma.note.create({
      data: { content: input, projectId: projectId || null, category, userId },
    });

    return NextResponse.json(note);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Note ID is required" }, { status: 400 });
    }

    // Verify ownership
    const note = await prisma.note.findUnique({
      where: { id },
    });
    if (!note || note.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    await prisma.note.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
