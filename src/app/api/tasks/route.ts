import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";

export async function GET() {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const tasks = await prisma.task.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(tasks);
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
    const { title, priority, dueDate, projectId } = body;

    if (!title || title.trim() === "") {
      return NextResponse.json({ error: "Task title is required" }, { status: 400 });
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

    const task = await prisma.task.create({
      data: {
        title,
        priority: priority || "medium",
        dueDate: dueDate || null,
        projectId: projectId || null,
        completed: false,
        userId,
      },
    });

    return NextResponse.json(task);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const body = await request.json();
    const { id } = body;

    if (!id) {
      return NextResponse.json({ error: "Task ID is required" }, { status: 400 });
    }

    const updateData: Record<string, any> = {};
    if (body.title !== undefined) updateData.title = String(body.title);
    if (body.completed !== undefined) updateData.completed = Boolean(body.completed);
    if (body.priority !== undefined) updateData.priority = String(body.priority);
    if (body.dueDate !== undefined) updateData.dueDate = body.dueDate;
    if (body.source !== undefined) updateData.source = String(body.source);
    if (body.projectId !== undefined) {
      if (body.projectId) {
        const ownedProject = await prisma.project.findFirst({
          where: { id: String(body.projectId), userId },
          select: { id: true },
        });
        if (!ownedProject) {
          return NextResponse.json({ error: "Project not found" }, { status: 404 });
        }
        updateData.projectId = String(body.projectId);
      } else {
        updateData.projectId = null;
      }
    }

    // Verify ownership
    const task = await prisma.task.findUnique({
      where: { id },
    });
    if (!task || task.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const updatedTask = await prisma.task.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updatedTask);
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
      return NextResponse.json({ error: "Task ID is required" }, { status: 400 });
    }

    // Verify ownership
    const task = await prisma.task.findUnique({
      where: { id },
    });
    if (!task || task.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    await prisma.task.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
