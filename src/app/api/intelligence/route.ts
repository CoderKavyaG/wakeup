import { NextResponse } from "next/server";
import { generateText } from "ai";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import { safeQuery } from "@/lib/db-safe";
import {
  generateDailyBriefDeterministic,
  logAiOperation,
  resolveUserAi,
} from "@/lib/intelligence";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const { allowed } = await checkDistributedRateLimit({
      key: `intelligence:${userId}`,
      limit: 5,
      windowMs: 3_600_000,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    // 1. DATA PULL
    const [dbProjects, dbTasks, notes, commits] = await safeQuery(
      () => Promise.all([
        prisma.project.findMany({ where: { userId }, include: { links: true }, take: 20 }),
        prisma.task.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
        prisma.note.findMany({
          where: {
            userId,
            NOT: {
              source: {
                in: ["cockpit_helpful", "cockpit_unhelpful"]
              }
            }
          },
          orderBy: { createdAt: 'desc' },
          take: 10
        }),
        prisma.commit.findMany({
          where: { project: { userId }, date: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
          orderBy: { date: 'desc' },
          take: 50
        })
      ])
    );

    // Map DB fields to projects structure
    const projects = dbProjects.map(p => ({
      ...p,
      health: p.projectHealth,
      tasks: dbTasks.filter(t => t.projectId === p.id)
    }));

    const tasks = dbTasks.filter(t => !t.completed).slice(0, 30);

    // Compute derived signals
    const now = Date.now();
    const staleProjects = projects.filter(p => (now - new Date(p.updatedAt).getTime()) > 14 * 86400000);
    const overdue = tasks.filter(t => t.dueDate && new Date(t.dueDate) < new Date());
    const todayTasks = tasks.filter(t => {
      if (!t.dueDate) return false;
      const d = new Date(t.dueDate);
      const today = new Date();
      return d.toDateString() === today.toDateString();
    });

    const byRepo = commits.reduce((acc, c) => {
      acc[c.repoName] = acc[c.repoName] || [];
      acc[c.repoName].push(c.message);
      return acc;
    }, {} as Record<string, string[]>);

    const commitSummary = Object.entries(byRepo)
      .map(([repo, msgs]) => `  ${repo} (${msgs.length} commits): ${msgs.slice(0,3).join(' | ')}`)
      .join('\n');

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const tonight = new Date(Date.now() + 12 * 60 * 60 * 1000);

    // 2. GENERATE AND STORE INSIGHTS
    // 2.1 Stale warnings
    for (const p of staleProjects) {
      const daysStale = Math.floor((now - new Date(p.updatedAt).getTime()) / 86400000);
      const content = `${p.name} hasn't had a commit in ${daysStale}d`;
      await prisma.aIInsight.upsert({
        where: { id: `stale-${p.id}` },
        update: { content, expiresAt: tomorrow, read: false },
        create: { id: `stale-${p.id}`, type: 'stale_warning', content, expiresAt: tomorrow, userId }
      });
    }

    // 2.2 Overdue task summary
    if (overdue.length > 0) {
      const content = `${overdue.length} overdue: ${overdue.slice(0,2).map(t=>t.title).join(', ')}`;
      await prisma.aIInsight.upsert({
        where: { id: `overdue-summary-${userId}` },
        update: { content, expiresAt: tonight, read: false },
        create: { id: `overdue-summary-${userId}`, type: 'overdue', content, expiresAt: tonight, userId }
      });
    }

    // 2.3 AI daily brief (falls back deterministically in No-AI mode or provider failure)
    const userName = session.user.name?.split(" ")[0] || "Developer";
    const resolved = await resolveUserAi({
      userId,
      capability: "text",
      feature: "daily_intelligence",
    });

    const systemPrompt = `You are the AI brain of Wakeup — ${userName}'s personal developer operating system.
${userName} is a developer building multiple projects simultaneously.
You have live access to their workspace data. Be specific, direct, and actionable.
Write ONE sentence telling ${userName} what to focus on today. Name a project or task explicitly.
Keep your response short, direct, and under 25 words. No greetings or headers.`;

    let brief = generateDailyBriefDeterministic({
      staleCount: staleProjects.length,
      overdueCount: overdue.length,
      todayCount: todayTasks.length,
      topTaskTitle: todayTasks[0]?.title || overdue[0]?.title,
    });

    if (resolved.ok) {
      const startedAt = Date.now();
      try {
        const response = await generateText({
          model: resolved.model,
          system: systemPrompt,
          prompt: `Stale: ${staleProjects.map(p => p.name).join(', ') || 'none'}
Overdue tasks: ${overdue.map(t => t.title).join(', ') || 'none'}
Today's tasks: ${todayTasks.map(t => t.title).join(', ') || 'none'}
Recent commits: ${commitSummary}

Write ONE sentence telling ${userName} what to focus on today. Be specific. Name a project or task.`,
        });
        const generated = response.text.trim().replace(/^"(.*)"$/, '$1');
        if (generated) {
          brief = generated;
        }
        logAiOperation({
          feature: "daily_intelligence",
          provider: resolved.provider,
          modelId: resolved.modelId,
          capability: "text",
          ok: true,
          durationMs: Date.now() - startedAt,
        });
      } catch {
        logAiOperation({
          feature: "daily_intelligence",
          provider: resolved.provider,
          modelId: resolved.modelId,
          capability: "text",
          ok: false,
          durationMs: Date.now() - startedAt,
          code: "provider_error",
        });
      }
    }

    await prisma.aIInsight.upsert({
      where: { id: `daily-brief-${userId}` },
      update: { content: brief, read: false, expiresAt: tomorrow },
      create: { id: `daily-brief-${userId}`, type: 'daily_brief', content: brief, expiresAt: tomorrow, userId }
    });

    // Batch health update for all projects
    const { origin } = new URL(request.url);
    const headers: HeadersInit = { "Content-Type": "application/json" };
    const cookie = request.headers.get("cookie");
    if (cookie) {
      headers["cookie"] = cookie;
    }

    for (const project of projects) {
      try {
        await fetch(`${origin}/api/projects/health`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ projectId: project.id })
        });
      } catch (err) {
        console.error(`Failed to update health for project ${project.name}`, err);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Intelligence generation error";
    console.error("[/api/intelligence] POST Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET() {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const insights = await safeQuery(
      () => prisma.aIInsight.findMany({
        where: {
          userId,
          read: false,
          expiresAt: { gt: new Date() }
        },
        orderBy: {
          createdAt: 'desc'
        }
      })
    );
    return NextResponse.json(insights);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Intelligence fetch error";
    console.error("[/api/intelligence] GET Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
