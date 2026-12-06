import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

function formatTimelineContent(raw: string | null | undefined): { text: string; isWhiteboard: boolean } {
  if (!raw) return { text: "", isWhiteboard: false };
  const trimmed = raw.trim();

  if (trimmed.startsWith("data:image/")) {
    return { text: "Saved whiteboard / image snapshot", isWhiteboard: true };
  }

  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        if (
          parsed.type === "whiteboard" ||
          Array.isArray(parsed.elements) ||
          Array.isArray(parsed.strokes) ||
          Array.isArray(parsed.nodes) ||
          parsed.appState
        ) {
          const count = Array.isArray(parsed.elements) ? parsed.elements.length : 0;
          const label = parsed.title || parsed.label;
          return {
            text: label
              ? `Whiteboard: ${label}`
              : count > 0
              ? `Saved whiteboard sketch (${count} elements)`
              : "Saved whiteboard sketch",
            isWhiteboard: true,
          };
        }
        if (parsed.type === "voice") {
          return {
            text: parsed.text ? `[Voice Note] ${String(parsed.text).trim()}` : "Saved voice note",
            isWhiteboard: false,
          };
        }
        if (typeof parsed.text === "string" && parsed.text.trim()) {
          return { text: parsed.text.trim(), isWhiteboard: false };
        }
        if (typeof parsed.title === "string" && parsed.title.trim()) {
          return { text: parsed.title.trim(), isWhiteboard: false };
        }
      }
    } catch {
      // fall through to plain text handling
    }
  }

  // Guard against long unbroken serialized/random token strings
  if (trimmed.length > 100 && !trimmed.includes(" ")) {
    return { text: "Saved whiteboard / canvas data", isWhiteboard: true };
  }

  return { text: trimmed, isWhiteboard: false };
}

export async function GET() {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const [projects, tasks, projectTasks, notes, caches, user, telegramLink, ideas] = await Promise.all([
      prisma.project.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" }
      }),
      prisma.task.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" }
      }),
      prisma.projectTask.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" }
      }),
      prisma.note.findMany({
        where: {
          userId,
          NOT: {
            source: {
              in: ["cockpit_helpful", "cockpit_unhelpful"]
            }
          }
        },
        orderBy: { createdAt: "desc" }
      }),
      prisma.githubCache.findMany({
        where: { userId }
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { githubToken: true, vercelToken: true }
      }),
      prisma.telegramLink.findUnique({
        where: { userId }
      }),
      prisma.idea.findMany({
        where: { userId },
        include: { project: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" }
      })
    ]);

    const projectMap = new Map(projects.map((p) => [p.id, p.name]));
    const timelineEvents: any[] = [];

    // Group bulk auto-synced GitHub projects by day so they don't flood Daily Logs
    const githubSyncByDay = new Map<string, typeof projects>();
    projects.forEach((p) => {
      if (p.githubUrl && !p.folderPath) {
        const dayKey = p.createdAt.toISOString().split("T")[0];
        const list = githubSyncByDay.get(dayKey) || [];
        list.push(p);
        githubSyncByDay.set(dayKey, list);
      } else {
        timelineEvents.push({
          id: `event-proj-${p.id}`,
          type: "project",
          title: `Project Registered: ${p.name}`,
          description: p.description || "Added to registered portfolio",
          date: p.createdAt.toISOString(),
          metadata: { status: p.status, techStack: p.techStack, projectName: p.name }
        });
      }
    });

    githubSyncByDay.forEach((dayProjects, dayKey) => {
      if (dayProjects.length >= 3) {
        const latest = dayProjects[0];
        const preview = dayProjects.slice(0, 4).map((p) => p.name).join(", ");
        const extra = dayProjects.length > 4 ? ` +${dayProjects.length - 4} more` : "";
        timelineEvents.push({
          id: `event-proj-sync-${dayKey}`,
          type: "project",
          title: `Synced ${dayProjects.length} GitHub Repositories`,
          description: `${preview}${extra}`,
          date: latest.createdAt.toISOString(),
          metadata: { count: dayProjects.length, bulkSync: true }
        });
      } else {
        dayProjects.forEach((p) => {
          timelineEvents.push({
            id: `event-proj-${p.id}`,
            type: "project",
            title: `Project Registered: ${p.name}`,
            description: p.description || "Added to registered portfolio",
            date: p.createdAt.toISOString(),
            metadata: { status: p.status, techStack: p.techStack, projectName: p.name }
          });
        });
      }
    });

    tasks.forEach((t) => {
      const projectName = t.projectId ? projectMap.get(t.projectId) : null;
      const dueStr = t.dueDate
        ? `Scheduled ${new Date(t.dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
        : null;
      timelineEvents.push({
        id: `event-task-create-${t.id}`,
        type: "task-created",
        title: `Task Drafted: ${t.title}`,
        description: [projectName ? `Project: ${projectName}` : null, `Priority: ${t.priority}`, dueStr].filter(Boolean).join(" · "),
        date: t.createdAt.toISOString(),
        metadata: { priority: t.priority, source: t.source, dueDate: t.dueDate, projectId: t.projectId, projectName }
      });

      if (t.completed) {
        timelineEvents.push({
          id: `event-task-complete-${t.id}`,
          type: "task-completed",
          title: `Task Completed: ${t.title}`,
          description: projectName ? `Project: ${projectName} · Completed` : "Completed successfully",
          date: t.updatedAt.toISOString(),
          metadata: { priority: t.priority, source: t.source, dueDate: t.dueDate, projectId: t.projectId, projectName }
        });
      }
    });

    projectTasks.forEach((pt) => {
      const projectName = projectMap.get(pt.projectId) || null;
      const dueStr = pt.dueDate
        ? `Scheduled ${new Date(pt.dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
        : null;
      if (pt.completed) {
        timelineEvents.push({
          id: `event-ptask-complete-${pt.id}`,
          type: "task-completed",
          title: `Task Completed: ${pt.title}`,
          description: projectName ? `Project: ${projectName}` : "Project OS task completed",
          date: pt.createdAt.toISOString(),
          metadata: { priority: pt.priority, dueDate: pt.dueDate ? pt.dueDate.toISOString() : null, projectId: pt.projectId, projectName }
        });
      } else {
        timelineEvents.push({
          id: `event-ptask-create-${pt.id}`,
          type: "task-created",
          title: `Project Task: ${pt.title}`,
          description: [projectName ? `Project: ${projectName}` : null, `Priority: ${pt.priority}`, dueStr].filter(Boolean).join(" · "),
          date: pt.createdAt.toISOString(),
          metadata: { priority: pt.priority, dueDate: pt.dueDate ? pt.dueDate.toISOString() : null, projectId: pt.projectId, projectName }
        });
      }
    });

    notes.forEach((n) => {
      const projectName = n.projectId ? projectMap.get(n.projectId) : null;
      const formatted = formatTimelineContent(n.content);
      timelineEvents.push({
        id: `event-note-${n.id}`,
        type: formatted.isWhiteboard ? "whiteboard" : "note",
        title: formatted.isWhiteboard
          ? projectName
            ? `Whiteboard Saved: ${projectName}`
            : "Whiteboard Saved"
          : n.source === "telegram"
          ? projectName
            ? `Telegram Note: ${projectName}`
            : "Telegram Note"
          : projectName
          ? `Note Added: ${projectName}`
          : "Brain Dump Logged",
        description: formatted.text,
        date: n.createdAt.toISOString(),
        metadata: { source: n.source, category: n.category, projectId: n.projectId, projectName }
      });
    });

    ideas.forEach((idea) => {
      const projectName = idea.project?.name ?? (idea.projectId ? projectMap.get(idea.projectId) : null);
      const formatted = formatTimelineContent(idea.content);
      timelineEvents.push({
        id: `event-idea-${idea.id}`,
        type: formatted.isWhiteboard ? "whiteboard" : "idea",
        title: formatted.isWhiteboard
          ? projectName
            ? `Whiteboard Sketch: ${projectName}`
            : "Whiteboard Sketch"
          : projectName
          ? `Idea for ${projectName}`
          : "Global Idea Captured",
        description: formatted.text,
        date: idea.createdAt.toISOString(),
        metadata: { source: idea.source, status: idea.status, projectId: idea.projectId, projectName }
      });
    });

    const allCommits: any[] = [];
    const seenCommitShas = new Set<string>();
    caches.forEach((cache: any) => {
      const data = cache.data as any;
      if (data && Array.isArray(data.commits)) {
        data.commits.forEach((c: any) => {
          if (seenCommitShas.has(c.sha)) return;
          seenCommitShas.add(c.sha);
          allCommits.push(c);
          timelineEvents.push({
            id: `event-commit-${c.sha}`,
            type: "commit",
            title: `Commit: [${c.repoName}] ${c.message.split("\n")[0]}`,
            description: `SHA: ${c.sha.slice(0, 7)}`,
            date: c.date || new Date().toISOString(),
            metadata: { url: c.url, repoName: c.repoName }
          });
        });
      }
    });

    timelineEvents.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const commitsLast7Days = allCommits.filter((c: any) => new Date(c.date) >= sevenDaysAgo);
    const completedTasksLast7Days = [
      ...tasks.filter((t) => t.completed && t.updatedAt >= sevenDaysAgo),
      ...projectTasks.filter((pt) => pt.completed && pt.createdAt >= sevenDaysAgo),
    ];
    const notesLast7Days = notes.filter((n) => n.createdAt >= sevenDaysAgo);
    const ideasLast7Days = ideas.filter((i) => i.createdAt >= sevenDaysAgo);
    const telegramCapturesLast7Days = [
      ...notesLast7Days.filter((n) => n.source === "telegram"),
      ...tasks.filter((t) => t.source === "telegram" && t.createdAt >= sevenDaysAgo),
      ...ideasLast7Days.filter((i) => i.source === "telegram"),
    ].length;

    const activeProjectsCount = projects.filter((p) => p.status === "active").length;
    const staleProjectsCount = projects.filter((p) => p.status === "stale").length;

    // Weekly per-project breakdown
    const breakdownMap = new Map<string, { name: string; commits: number; tasks: number; notes: number }>();
    const bumpProject = (name: string | null | undefined, field: "commits" | "tasks" | "notes") => {
      if (!name) return;
      const entry = breakdownMap.get(name) || { name, commits: 0, tasks: 0, notes: 0 };
      entry[field] += 1;
      breakdownMap.set(name, entry);
    };

    commitsLast7Days.forEach((c: any) => bumpProject(c.repoName, "commits"));
    completedTasksLast7Days.forEach((t: any) => bumpProject(t.projectId ? projectMap.get(t.projectId) : null, "tasks"));
    notesLast7Days.forEach((n) => bumpProject(n.projectId ? projectMap.get(n.projectId) : null, "notes"));
    ideasLast7Days.forEach((i) => bumpProject(i.project?.name ?? (i.projectId ? projectMap.get(i.projectId) : null), "notes"));

    const projectBreakdown = Array.from(breakdownMap.values())
      .sort((a, b) => b.commits + b.tasks + b.notes - (a.commits + a.tasks + a.notes))
      .slice(0, 6);

    const weeklyHighlights = timelineEvents
      .filter((e) => new Date(e.date) >= sevenDaysAgo && !e.metadata?.bulkSync)
      .filter((e) => e.type === "task-completed" || e.type === "idea" || e.type === "whiteboard" || e.type === "note")
      .slice(0, 8);

    let totalMomentum = 0;
    projects.forEach((p) => {
      totalMomentum += p.momentumScore || 0;
    });

    const averageProjectHealth = projects.length > 0
      ? Math.round(projects.reduce((acc, p) => acc + (p.projectHealth || 100), 0) / projects.length)
      : 100;

    let feedbackSummary = "";
    if (commitsLast7Days.length > 5 || completedTasksLast7Days.length > 3) {
      feedbackSummary = "Strong shipping week — consistent commit velocity and task completion across your workspace.";
    } else if (commitsLast7Days.length > 0 || completedTasksLast7Days.length > 0 || notesLast7Days.length > 0) {
      feedbackSummary = "Steady progress this week. Keep closing open tasks and logging progress.";
    } else {
      feedbackSummary = "Quiet week so far — block out a focus sprint to ship your next milestone.";
    }

    const diagnostics: any[] = [];
    if (!user?.githubToken) {
      diagnostics.push({
        id: "github",
        message: "GitHub Integration: Token missing. Local commit monitoring is inactive."
      });
    }
    if (!user?.vercelToken) {
      diagnostics.push({
        id: "vercel",
        message: "Vercel Integration: Token missing. Deployment tracking is disabled."
      });
    }
    if (!telegramLink) {
      diagnostics.push({
        id: "telegram",
        message: "Telegram Bot: Unlinked. Generate a one-time link code in Projects Settings to connect @AssistmeOs_Bot."
      });
    }

    return NextResponse.json({
      weeklyReview: {
        commitsPushed: commitsLast7Days.length,
        tasksCompleted: completedTasksLast7Days.length,
        notesCaptured: notesLast7Days.length + ideasLast7Days.length,
        telegramCaptures: telegramCapturesLast7Days,
        activeProjects: activeProjectsCount,
        staleProjects: staleProjectsCount,
        totalMomentum,
        averageProjectHealth,
        feedbackSummary,
        projectBreakdown,
        highlights: weeklyHighlights,
        calculatedAt: new Date().toISOString()
      },
      timeline: timelineEvents.slice(0, 60),
      diagnostics
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "An error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
