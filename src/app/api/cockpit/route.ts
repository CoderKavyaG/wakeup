import { streamText } from "ai";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { gatewayFetch } from "@/lib/gatewayClient";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import {
  createSafeCockpitStreamResponse,
  logAiOperation,
  resolveUserAi,
} from "@/lib/intelligence";

export const dynamic = "force-dynamic";

interface CockpitRequest {
  query: string;
  screenshot?: string;
}

function formatIdeaOrNoteContent(content: string): string {
  try {
    if (content.trim().startsWith("{") && content.trim().endsWith("}")) {
      const parsed = JSON.parse(content);
      if (parsed.type === "text") {
        return parsed.text || "";
      }
      if (parsed.type === "voice") {
        return parsed.text ? `[Voice Note] ${parsed.text}` : "[Voice Note]";
      }
      if (parsed.type === "image") {
        return parsed.text ? `[Image] ${parsed.text}` : "[Image]";
      }
      if (parsed.type) {
        return `[Canvas ${parsed.type}]`;
      }
    }
  } catch (e) {}
  return content;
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
      key: `cockpit:${userId}`,
      limit: 20,
      windowMs: 60_000,
    });
    if (!allowed) {
      return Response.json({ error: "Too many requests" }, { status: 429 });
    }

    const userName = session.user.name || "Developer";

    const body: CockpitRequest = await request.json();
    const { query, screenshot } = body;

    if (!query?.trim()) {
      return Response.json({ error: "Query is required" }, { status: 400 });
    }

    const q = query.toLowerCase().trim();

    if (q.startsWith("review design")) {
      if (!screenshot) {
        return Response.json({
          response: "Design review requires an Electron screen capture. Please run Wakeup as a desktop app."
        });
      }

      const resolved = await resolveUserAi({
        userId,
        capability: "vision",
        feature: "cockpit_review_design",
      });
      if (!resolved.ok) {
        return Response.json(
          { error: resolved.error, code: resolved.code },
          { status: resolved.status }
        );
      }

      const imgUrl = screenshot.startsWith("data:") ? screenshot : `data:image/jpeg;base64,${screenshot}`;
      const startedAt = Date.now();
      let capturedError: unknown = null;
      const result = streamText({
        model: resolved.model,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: `You are the Wakeup Design Review Assistant. Critique this design layout carefully. Analyze margins, color harmony, typography sizes, alignments, and visual hierarchy. List up to 3 dense, concrete, actionable visual styling recommendations for ${userName}. Keep the response concise, constructive, and under 400 tokens.` },
              { type: "image", image: imgUrl }
            ]
          }
        ],
        maxOutputTokens: 400,
        onError: ({ error }) => {
          capturedError = error;
        },
        onFinish: () => {
          logAiOperation({
            feature: "cockpit_review_design",
            provider: resolved.provider,
            modelId: resolved.modelId,
            capability: "vision",
            ok: !capturedError,
            durationMs: Date.now() - startedAt,
          });
        },
      });

      return createSafeCockpitStreamResponse({
        textStream: result.textStream,
        getCapturedError: () => capturedError,
        provider: resolved.provider,
        modelId: resolved.modelId,
      });
    }

    if (q.startsWith("review code")) {
      const topic = query.replace(/^review code\s*/i, "").trim();
      if (!topic) {
        return Response.json({
          response: "Please specify a file name or search topic to review. Example: 'review code FocusPanelWidget'"
        });
      }

      const resolved = await resolveUserAi({
        userId,
        capability: "text",
        feature: "cockpit_review_code",
        requiresWorkspaceCode: true,
      });
      if (!resolved.ok) {
        return Response.json(
          { error: resolved.error, code: resolved.code },
          { status: resolved.status }
        );
      }

      let files = [];
      let agentError = "";
      try {
        const machines = await prisma.machine.findMany({
          where: { ownerUserId: userId, revokedAt: null },
          orderBy: { lastSeenAt: "desc" },
        });
        if (machines.length === 0) {
          agentError = "No paired Windows Companion found. Pair a machine first.";
        } else {
          const ids = machines.map((m) => m.id).join(",");
          const presRes = await gatewayFetch(`/internal/presence?deviceIds=${encodeURIComponent(ids)}`, {
            timeoutMs: 2500,
          });
          const presenceMap = presRes.ok ? presRes.data?.presence || {} : {};
          const onlineMachine = machines.find((m) => presenceMap[m.id]?.state === "online");
          if (!onlineMachine) {
            agentError = "No paired machine is currently online.";
          } else {
            const cmdRes = await gatewayFetch("/internal/command", {
              method: "POST",
              body: {
                deviceId: onlineMachine.id,
                action: "workspace.readTopicFiles",
                payload: { topic },
                timeoutMs: 12000,
              },
              timeoutMs: 14000,
            });
            if (cmdRes.ok && cmdRes.data?.status === "success") {
              files = cmdRes.data.result?.files || [];
              agentError = cmdRes.data.result?.error || "";
            } else {
              agentError = cmdRes.data?.error?.message || cmdRes.data?.error || `Gateway returned ${cmdRes.status}`;
            }
          }
        }
      } catch (err: any) {
        agentError = `Could not reach paired machine via Cloud Gateway: ${err.message}`;
      }

      if (files.length === 0) {
        return Response.json({
          response: `Code review failed:\n${agentError || "No matching files found."}`
        });
      }

      let codingRules = "";
      try {
        const fs = require("fs");
        const path = require("path");
        const rulesPath = path.join(process.cwd(), "Claude.md");
        if (fs.existsSync(rulesPath)) {
          codingRules = fs.readFileSync(rulesPath, "utf8").substring(0, 3000);
        }
      } catch (e) {}

      const filesContent = files.map((f: any) => `### FILE: ${f.path}\n\`\`\`typescript\n${f.content}\n\`\`\`${f.truncated ? "\n[... truncated ...]" : ""}`).join("\n\n");

      const prompt = `You are a Senior React/Next.js/TypeScript Engineer auditing code for Wakeup.
Developer: ${userName}.
Task: Critique the code below based on the coding standards in Claude.md (if provided). Focus on bug risks, React state anti-patterns, style guide violations, and tailwind/styling issues.
Guidelines:
- Be dense, direct, and actionable. No polite intros/outros ("Overall looks good", etc.). Start directly with findings.
- Recommend concrete lines/fixes.
- Limit review to 400 tokens.

CODENAME ARCHITECTURE RULES (CLAUDE.MD snippet):
${codingRules || "None provided. Use standard Next.js, React 19, and TailwindCSS rules."}

CODE FOR AUDIT:
${filesContent}

Provide the audit review:`;

      const startedAt = Date.now();
      let capturedError: unknown = null;
      const result = streamText({
        model: resolved.model,
        system: "You are a direct, concise AI code auditor. You do not praise or offer empty compliments. You only identify issues and specify concrete fixes.",
        prompt,
        maxOutputTokens: 400,
        onError: ({ error }) => {
          capturedError = error;
        },
        onFinish: () => {
          logAiOperation({
            feature: "cockpit_review_code",
            provider: resolved.provider,
            modelId: resolved.modelId,
            capability: "text",
            ok: !capturedError,
            durationMs: Date.now() - startedAt,
          });
        },
      });

      return createSafeCockpitStreamResponse({
        textStream: result.textStream,
        getCapturedError: () => capturedError,
        provider: resolved.provider,
        modelId: resolved.modelId,
      });
    }

    const [dbProjects, dbTasks, notes, commits, helpfulFeedback, unhelpfulFeedback, ideas] = await Promise.all([
      prisma.project.findMany({ where: { userId }, include: { links: true }, take: 20 }),
      prisma.task.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
      prisma.note.findMany({
        where: {
          userId,
          NOT: { source: { in: ["cockpit_helpful", "cockpit_unhelpful"] } }
        },
        orderBy: { createdAt: 'desc' },
        take: 20
      }),
      prisma.commit.findMany({
        where: {
          project: { userId },
          date: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
        },
        orderBy: { date: 'desc' },
        take: 50
      }),
      prisma.note.findMany({
        where: { userId, source: "cockpit_helpful" },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.note.findMany({
        where: { userId, source: "cockpit_unhelpful" },
        orderBy: { createdAt: 'desc' },
        take: 5
      }),
      prisma.idea.findMany({
        where: { userId },
        include: { project: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30
      })
    ]);

    const projects = dbProjects.map(p => ({
      ...p,
      health: p.projectHealth,
      tasks: dbTasks.filter(t => t.projectId === p.id)
    }));

    const tasks = dbTasks.filter(t => !t.completed).slice(0, 30);

    const now = Date.now();
    const stale = projects.filter(p => (now - new Date(p.updatedAt).getTime()) > 14 * 86400000);
    const overdue = tasks.filter(t => t.dueDate && new Date(t.dueDate) < new Date());
    const todayTasks = tasks.filter(t => {
      if (!t.dueDate) return false;
      const d = new Date(t.dueDate);
      const today = new Date();
      return d.toDateString() === today.toDateString();
    });

    if (q === "clear ideas" || q === "clear all ideas" || q === "delete all ideas" || q === "delete ideas") {
      await prisma.idea.deleteMany({ where: { userId } });
      const msg = "Successfully cleared all your ideas.";
      return Response.json({ response: msg, result: msg });
    }

    if (q.includes('stale')) {
      const list = stale.map(p => `${p.name} — ${Math.floor((now - new Date(p.updatedAt).getTime())/86400000)}d ago`).join('\n');
      const responseMsg = stale.length === 0 ? 'All projects are active.' : `${stale.length} stale projects:\n${list}`;
      return Response.json({ response: responseMsg, result: responseMsg });
    }

    if (q.includes('overdue')) {
      const list = overdue.map(t => `"${t.title}" — due ${new Date(t.dueDate!).toLocaleDateString()}`).join('\n');
      const responseMsg = overdue.length === 0 ? 'No overdue tasks.' : `${overdue.length} overdue:\n${list}`;
      return Response.json({ response: responseMsg, result: responseMsg });
    }

    if (q.includes('today') && (q.includes('task') || q.includes('do'))) {
      const list = todayTasks.map(t => `"${t.title}" [${t.priority}]`).join('\n');
      const responseMsg = todayTasks.length === 0 ? 'No tasks due today.' : `Today's tasks:\n${list}`;
      return Response.json({ response: responseMsg, result: responseMsg });
    }

    if (q.includes('note') || q.includes('brain dump') || q.includes('brain') && q.includes('dump')) {
      if (notes.length === 0) {
        return Response.json({ response: 'No notes saved yet.', result: '' });
      }
      const list = notes.slice(0, 20).map((n, i) => {
        const cleanContent = formatIdeaOrNoteContent(n.content);
        return `${i + 1}. "${cleanContent}"`;
      }).join('\n');
      const msg = `Your notes (${notes.length} total):\n${list}`;
      return Response.json({ response: msg, result: msg });
    }

    if (q.includes('idea') || q.includes('ideas')) {
      if (ideas.length === 0) {
        return Response.json({ response: 'No ideas saved yet. Try sending some via Telegram!', result: '' });
      }
      const list = ideas.slice(0, 20).map((idea, i) => {
        const cleanContent = formatIdeaOrNoteContent(idea.content);
        const proj = idea.project?.name ? ` [${idea.project.name}]` : ' [global]';
        const src = idea.source === 'telegram' ? ' 📱' : '';
        return `${i + 1}. "${cleanContent}"${proj}${src}`;
      }).join('\n');
      const msg = `Your ideas (${ideas.length} total):\n${list}`;
      return Response.json({ response: msg, result: msg });
    }

    if (q.includes('completed') || (q.includes('done') && q.includes('task')) || q.includes('finished task')) {
      const completedTasks = dbTasks.filter(t => t.completed);
      if (completedTasks.length === 0) {
        return Response.json({ response: 'No completed tasks yet.', result: '' });
      }
      const list = completedTasks.slice(0, 15).map(t => `"${t.title}" [${t.priority}]`).join('\n');
      const msg = `Completed tasks (${completedTasks.length} total):\n${list}`;
      return Response.json({ response: msg, result: msg });
    }

    const resolved = await resolveUserAi({
      userId,
      capability: "text",
      feature: "cockpit_query",
    });
    if (!resolved.ok) {
      return Response.json(
        { error: resolved.error, code: resolved.code },
        { status: resolved.status }
      );
    }

    const byRepo = commits.reduce((acc, c) => {
      acc[c.repoName] = acc[c.repoName] || [];
      acc[c.repoName].push(c.message);
      return acc;
    }, {} as Record<string, string[]>);

    const commitSummary = Object.entries(byRepo)
      .map(([repo, msgs]) => `  ${repo} (${msgs.length} commits): ${msgs.slice(0,3).join(' | ')}`)
      .join('\n');

    const helpfulContext = helpfulFeedback.map(f => {
      const parts = f.content.split(" || ");
      return `  User: "${parts[0]}"\n  AI Response (Good): "${parts[1]}"`;
    }).join("\n---\n");

    const unhelpfulContext = unhelpfulFeedback.map(f => {
      const parts = f.content.split(" || ");
      return `  User: "${parts[0]}"\n  AI Response (Avoid): "${parts[1]}"`;
    }).join("\n---\n");

    const systemPrompt = `You are the AI brain of Wakeup — ${userName}'s personal developer operating system.
${userName} is a developer, building multiple projects simultaneously.
You have live access to their workspace data. Be specific, direct, and actionable.
Never give generic advice. Always reference actual project names, task titles, or commit messages.
Keep answers under 120 words unless asked for detail. No bullet points unless listing >3 items.

LEARNED PREFERENCES / FEW-SHOT ALIGNMENT:
${helpfulContext ? `The user liked and marked these past answers as HELPFUL (mimic this structure, style, and quality):\n${helpfulContext}` : "  No positive preferences recorded yet."}

${unhelpfulContext ? `The user marked these past answers as UNHELPFUL (AVOID this style, formatting, or mistakes):\n${unhelpfulContext}` : "  No negative preferences recorded yet."}

LIVE WORKSPACE DATA:
Projects (${projects.length} total, ${stale.length} stale):
${projects.map(p => `  ${p.name} [${p.status}] health:${p.health ?? 'unknown'} tasks:${p.tasks.filter(t=>!t.completed).length} open`).join('\n')}

Stale projects (no activity >14d): ${stale.map(p=>p.name).join(', ') || 'none'}

Open tasks (${tasks.length} total, ${overdue.length} overdue, ${todayTasks.length} due today):
${tasks.slice(0,20).map(t => `  "${t.title}" [${t.priority}]${t.dueDate ? ` due ${new Date(t.dueDate).toLocaleDateString()}` : ''}${t.source === 'telegram' ? ' 📱' : ''}`).join('\n')}

Ideas (${ideas.length} total):
${ideas.slice(0,15).map(i => {
  const cleanContent = formatIdeaOrNoteContent(i.content);
  const proj = i.project?.name ? `[${i.project.name}]` : '[global]';
  return `  ${proj} "${cleanContent}" [${i.status}] from:${i.source}`;
}).join('\n') || '  None yet'}

Notes (${notes.length} total):
${notes.slice(0,10).map(n => {
  const cleanContent = formatIdeaOrNoteContent(n.content);
  return `  "${cleanContent.slice(0, 120)}"`;
}).join('\n') || '  Empty'}

This week's commits (${commits.length} total):
${commitSummary || '  No recent commits'}

Today is ${new Date().toLocaleDateString('en-IN', { weekday:'long', day:'numeric', month:'long', year:'numeric' })}.`;

    const startedAt = Date.now();
    let capturedError: unknown = null;
    const result = streamText({
      model: resolved.model,
      system: systemPrompt,
      prompt: query,
      maxOutputTokens: 500,
      onError: ({ error }) => {
        capturedError = error;
      },
      onFinish: () => {
        logAiOperation({
          feature: "cockpit_query",
          provider: resolved.provider,
          modelId: resolved.modelId,
          capability: "text",
          ok: !capturedError,
          durationMs: Date.now() - startedAt,
        });
      },
    });

    return createSafeCockpitStreamResponse({
      textStream: result.textStream,
      getCapturedError: () => capturedError,
      provider: resolved.provider,
      modelId: resolved.modelId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cockpit error";
    console.error("[/api/cockpit]", message);
    return Response.json({ error: message }, { status: 500 });
  }
}
