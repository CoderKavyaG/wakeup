import { NextRequest } from "next/server";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import { redeemTelegramLinkCode, type TelegramLinkStore } from "@/lib/telegramLink";
import { assertUserHasBetaAccess } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

function isValidWebhookSecret(provided: string | null, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createPrismaRedeemStore(): TelegramLinkStore {
  return {
    async invalidateUserTokens() {},
    async insertToken() {},
    async redeemAtomically({ tokenHash, chatId, now }) {
      return prisma.$transaction(async (tx) => {
        const existing = await tx.telegramLinkToken.findUnique({
          where: { tokenHash },
          select: { id: true, userId: true },
        });
        if (!existing) return null;

        const updated = await tx.telegramLinkToken.updateMany({
          where: {
            id: existing.id,
            consumedAt: null,
            expiresAt: { gt: now },
          },
          data: { consumedAt: now },
        });
        if (updated.count !== 1) return null;

        // Reassign chatId cleanly if previously linked to another account
        await tx.telegramLink.deleteMany({
          where: { chatId, NOT: { userId: existing.userId } },
        });

        await tx.telegramLink.upsert({
          where: { userId: existing.userId },
          update: { chatId },
          create: { chatId, userId: existing.userId },
        });

        return { userId: existing.userId };
      });
    },
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatIdeaOrNoteContent(content: string): string | null {
  try {
    if (content.trim().startsWith("{") && content.trim().endsWith("}")) {
      const parsed = JSON.parse(content);
      if (parsed.type === "text") {
        return parsed.text && parsed.text.trim() ? parsed.text.trim() : null;
      }
      if (parsed.type === "voice") {
        return parsed.text && parsed.text.trim() ? `[Voice Note] ${parsed.text.trim()}` : null;
      }
      return parsed.text && parsed.text.trim() ? parsed.text.trim() : null;
    }
  } catch (e) {}
  return content.trim() ? content.trim() : null;
}

export async function POST(req: NextRequest) {
  try {
    const secret = req.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!isValidWebhookSecret(secret, process.env.TELEGRAM_WEBHOOK_SECRET)) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const message = body.message;
    if (!message?.text || message?.chat?.id === undefined || message?.chat?.id === null) {
      return Response.json({ ok: true });
    }

    const chatId = message.chat.id;
    const text = message.text.trim();

    if (text.startsWith("WAKEUP-") || text.startsWith("DEVOS-")) {
      const { allowed: linkAttemptAllowed } = await checkDistributedRateLimit({
        key: `telegram-link-attempt:${chatId}`,
        limit: 10,
        windowMs: 10 * 60_000,
        failClosed: true,
      });
      if (!linkAttemptAllowed) {
        await sendTelegramMessage(
          chatId,
          "⚠️ Too many link attempts. Please wait a few minutes and generate a new code."
        );
        return Response.json({ ok: true });
      }

      const result = await redeemTelegramLinkCode(
        createPrismaRedeemStore(),
        text,
        chatId.toString()
      );
      if (result.ok) {
        await sendTelegramMessage(
          chatId,
          "✅ Telegram linked to Wakeup! Now send me anything — tasks, ideas, notes — and I'll save it for you."
        );
      } else {
        await sendTelegramMessage(
          chatId,
          "❌ Invalid or expired link code. Generate a one-time code in Wakeup → Settings."
        );
      }
      return Response.json({ ok: true });
    }

    const userId = await getUserIdFromChatId(chatId);
    if (!userId) {
      await sendTelegramMessage(
        chatId,
        "❌ This Telegram account isn't linked to a Wakeup account. Generate a one-time link code in Wakeup → Settings."
      );
      return Response.json({ ok: true });
    }
    const access = await assertUserHasBetaAccess(userId);
    if (!access.allowed) {
      await sendTelegramMessage(
        chatId,
        "🔒 Your Wakeup account does not currently have active private-beta access."
      );
      return Response.json({ ok: true });
    }

    const { allowed } = await checkDistributedRateLimit({
      key: `capture:${userId}`,
      limit: 30,
      windowMs: 60_000,
    });
    if (!allowed) {
      await sendTelegramMessage(chatId, "⚠️ Too many requests. Please wait a minute.");
      return Response.json({ ok: true });
    }

    const session = await prisma.telegramSession.findUnique({
      where: { chatId: chatId.toString() },
    });
    const isSessionActive = session && new Date(session.expiresAt) > new Date();

    if (text.startsWith("/")) {
      const parts = text.split(" ");
      const command = parts[0].toLowerCase();

      if (command === "/projects") {
        await sendTelegramMessage(
          chatId,
          `Select a phase to view its projects:\n\n/indevelopment — Projects in development\n/launched — Launched projects\n/sketching — Sketching & prototyping\n/inplanning — Ideas & planning`
        );
        return Response.json({ ok: true });
      }

      if (command === "/indevelopment" || command === "/launched" || command === "/sketching" || command === "/inplanning") {
        const phaseMap: Record<string, string> = {
          "/indevelopment": "in_development",
          "/launched": "launched",
          "/sketching": "sketching",
          "/inplanning": "idea"
        };
        const phaseLabelMap: Record<string, string> = {
          "/indevelopment": "In Development",
          "/launched": "Launched",
          "/sketching": "Sketching",
          "/inplanning": "In Planning"
        };
        const phaseDbValue = phaseMap[command];
        const projects = await prisma.project.findMany({
          where: {
            userId,
            phase: phaseDbValue,
            ...(command === "/inplanning" ? { status: "planning" } : {})
          },
          orderBy: { name: "asc" }
        });
        if (projects.length === 0) {
          await sendTelegramMessage(chatId, `No projects found in phase: ${phaseLabelMap[command]}.`);
          return Response.json({ ok: true });
        }
        const listStr = projects
          .map((p, idx) => `${idx + 1}. <b>${p.name}</b>`)
          .join("\n");
        await prisma.telegramSession.upsert({
          where: { chatId: chatId.toString() },
          update: {
            activeProjectId: `phase:${phaseDbValue}`,
            activeProjectName: "Awaiting Selection",
            expiresAt: new Date(Date.now() + 30 * 60 * 1000),
          },
          create: {
            chatId: chatId.toString(),
            activeProjectId: `phase:${phaseDbValue}`,
            activeProjectName: "Awaiting Selection",
            expiresAt: new Date(Date.now() + 30 * 60 * 1000),
          },
        });
        await sendTelegramMessage(
          chatId,
          `<b>Projects in ${phaseLabelMap[command]}:</b>\n\n${listStr}\n\nReply with the number to lock, or send /done to cancel.`
        );
        return Response.json({ ok: true });
      }

      if (command === "/done") {
        await prisma.telegramSession.deleteMany({
          where: { chatId: chatId.toString() },
        });
        await sendTelegramMessage(chatId, "🔓 Project lock cleared. Future captures will be global.");
        return Response.json({ ok: true });
      }

      if (command === "/clearideas") {
        await prisma.idea.deleteMany({
          where: { userId },
        });
        await sendTelegramMessage(chatId, "🗑️ Cleared all ideas from your database.");
        return Response.json({ ok: true });
      }

      if (command === "/today") {
        const todayStr = new Date().toISOString().split("T")[0];
        const tasks = await prisma.task.findMany({
          where: { userId, completed: false, dueDate: todayStr },
          orderBy: { createdAt: "desc" },
        });
        if (tasks.length === 0) {
          await sendTelegramMessage(chatId, "No tasks due today.");
          return Response.json({ ok: true });
        }
        const listStr = tasks.map((t, idx) => `${idx + 1}. [${t.priority}] ${escapeHtml(t.title)}`).join("\n");
        await sendTelegramMessage(chatId, `<b>Tasks due today:</b>\n\n${listStr}`);
        return Response.json({ ok: true });
      }

      if (command === "/ideas") {
        const ideas = await prisma.idea.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          include: { project: { select: { name: true } } },
        });
        const cleanIdeas = ideas
          .map((i) => {
            const cleanContent = formatIdeaOrNoteContent(i.content);
            return cleanContent ? { ...i, cleanContent } : null;
          })
          .filter((i): i is NonNullable<typeof i> => i !== null)
          .slice(0, 10);

        if (cleanIdeas.length === 0) {
          await sendTelegramMessage(chatId, "No ideas captured yet.");
          return Response.json({ ok: true });
        }
        const listStr = cleanIdeas
          .map((i, idx) => {
            const escaped = escapeHtml(i.cleanContent);
            return `${idx + 1}. "${escaped}"${i.project ? ` [${i.project.name}]` : ""}`;
          })
          .join("\n");
        await sendTelegramMessage(chatId, `<b>Recent Ideas:</b>\n\n${listStr}`);
        return Response.json({ ok: true });
      }

      if (command === "/notes") {
        const notes = await prisma.note.findMany({
          where: { userId, NOT: { source: { in: ["cockpit_helpful", "cockpit_unhelpful"] } } },
          orderBy: { createdAt: "desc" },
        });
        const cleanNotes = notes
          .map((n) => {
            const cleanContent = formatIdeaOrNoteContent(n.content);
            return cleanContent ? { ...n, cleanContent } : null;
          })
          .filter((n): n is NonNullable<typeof n> => n !== null)
          .slice(0, 5);

        if (cleanNotes.length === 0) {
          await sendTelegramMessage(chatId, "No notes captured yet.");
          return Response.json({ ok: true });
        }
        const listStr = cleanNotes
          .map((n, idx) => {
            const escaped = escapeHtml(n.cleanContent);
            return `${idx + 1}. "${escaped}"`;
          })
          .join("\n");
        await sendTelegramMessage(chatId, `<b>Recent Notes:</b>\n\n${listStr}`);
        return Response.json({ ok: true });
      }

      if (command === "/status") {
        const [openTasks, projectsCount, ideasCount, notesCount] = await Promise.all([
          prisma.task.count({ where: { userId, completed: false } }),
          prisma.project.count({ where: { userId } }),
          prisma.idea.count({ where: { userId } }),
          prisma.note.count({
            where: { userId, NOT: { source: { in: ["cockpit_helpful", "cockpit_unhelpful"] } } },
          }),
        ]);
        const statusLock = isSessionActive && session?.activeProjectName
          ? `Locked to: <b>${session.activeProjectName}</b>`
          : "Global mode";
        await sendTelegramMessage(
          chatId,
          `<b>Wakeup Status Summary:</b>\n\nMode: ${statusLock}\nOpen Tasks: ${openTasks}\nProjects: ${projectsCount}\nIdeas: ${ideasCount}\nNotes/Thoughts: ${notesCount}`
        );
        return Response.json({ ok: true });
      }

      await sendTelegramMessage(
        chatId,
        `<b>Available Commands:</b>\n\n/projects — Show project phases\n/indevelopment — Projects in development\n/launched — Launched projects\n/sketching — Projects in sketching/prototyping\n/inplanning — Projects in planning/ideas\n/today — List tasks due today\n/ideas — List recent ideas\n/notes — List recent notes/thoughts\n/status — Wakeup workspace status\n/clearideas — Delete all ideas\n/done — Unlock active project`
      );
      return Response.json({ ok: true });
    }

    if (/^\d+$/.test(text)) {
      const index = parseInt(text, 10);
      if (isSessionActive && session?.activeProjectId?.startsWith("phase:")) {
        const phaseDbValue = session.activeProjectId.replace("phase:", "");
        const projects = await prisma.project.findMany({
          where: {
            userId,
            phase: phaseDbValue,
            ...(phaseDbValue === "idea" ? { status: "planning" } : {})
          },
          orderBy: { name: "asc" },
        });
        if (index >= 1 && index <= projects.length) {
          const selected = projects[index - 1];
          await prisma.telegramSession.upsert({
            where: { chatId: chatId.toString() },
            update: {
              activeProjectId: selected.id,
              activeProjectName: selected.name,
              expiresAt: new Date(Date.now() + 30 * 60 * 1000),
            },
            create: {
              chatId: chatId.toString(),
              activeProjectId: selected.id,
              activeProjectName: selected.name,
              expiresAt: new Date(Date.now() + 30 * 60 * 1000),
            },
          });
          await sendTelegramMessage(
            chatId,
            `🔒 Session locked to project <b>${selected.name}</b>.\n\nAll messages will be auto-tagged to this project. Send /done to clear.`
          );
          return Response.json({ ok: true });
        }
      }
    }

    const mentionMatch = text.match(/@([\w-]+)/i);
    let projectId: string | null = null;
    let projectName: string | null = null;

    if (mentionMatch) {
      const projects = await prisma.project.findMany({ where: { userId } });
      const matched = projects.find((p) =>
        p.name.toLowerCase().includes(mentionMatch[1].toLowerCase())
      );
      if (matched) {
        projectId = matched.id;
        projectName = matched.name;
      }
    }

    if (!projectId && isSessionActive && session?.activeProjectId && !session.activeProjectId.startsWith("phase:")) {
      projectId = session.activeProjectId;
      projectName = session.activeProjectName;
    }

    const classification = await classifyCapture(text, userId);

    let savedAs = "";
    if (classification.type === "task") {
      const localDate = new Date(new Date().getTime() + 5.5 * 60 * 60 * 1000);
      const todayStr = localDate.toISOString().split("T")[0];
      await prisma.task.create({
        data: {
          title: classification.cleanContent || text,
          priority: classification.priority || "medium",
          dueDate: classification.dueDate || todayStr,
          projectId,
          userId,
          source: "telegram",
        },
      });
      savedAs = `task${projectName ? ` in ${projectName}` : ""}`;
    } else if (classification.type === "idea") {
      await prisma.idea.create({
        data: {
          content: classification.cleanContent || text,
          projectId,
          source: "telegram",
          status: "raw",
          userId,
        },
      });
      savedAs = `idea${projectName ? ` for ${projectName}` : " (global)"}`;
    } else {
      await prisma.note.create({
        data: {
          content: classification.cleanContent || text,
          projectId,
          category: "note",
          source: "telegram",
          userId,
        },
      });
      savedAs = `note${projectName ? ` for ${projectName}` : ""}`;
    }

    if (isSessionActive && !session.activeProjectId?.startsWith("phase:")) {
      await prisma.telegramSession.update({
        where: { chatId: chatId.toString() },
        data: { expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
      });
    }

    const emoji =
      classification.type === "task"
        ? "✅"
        : classification.type === "idea"
        ? "💡"
        : "📝";
    await sendTelegramMessage(
      chatId,
      `${emoji} Saved as ${savedAs}\n\n"${classification.cleanContent || text}"`
    );

    return Response.json({ ok: true });
  } catch (err) {
    console.error("Error in telegram webhook:", err);
    return Response.json({ ok: true });
  }
}

async function classifyCapture(text: string, userId?: string) {
  try {
    const {
      classifyTelegramCaptureDeterministic,
      logAiOperation,
      resolveUserAi,
    } = await import("@/lib/intelligence");

    if (!userId) {
      return classifyTelegramCaptureDeterministic(text);
    }

    const resolved = await resolveUserAi({
      userId,
      capability: "structured",
      feature: "telegram_capture",
    });

    if (!resolved.ok) {
      return classifyTelegramCaptureDeterministic(text);
    }

    const { generateText } = await import("ai");
    const startedAt = Date.now();
    const { text: rawContent } = await generateText({
      model: resolved.model,
      system: `Classify this developer's message into task, idea, or note.
Return ONLY valid JSON: { "type": "task"|"idea"|"note", "cleanContent": "cleaned text without @mentions or date words", "priority": "urgent"|"high"|"medium"|"low" (only if task), "dueDate": "YYYY-MM-DD" (only if date mentioned) }
Rules: task = actionable ("fix X", "build Y", "add Z"), idea = new feature/concept to consider, note = everything else`,
      prompt: text,
      maxOutputTokens: 150,
    });

    logAiOperation({
      feature: "telegram_capture",
      provider: resolved.provider,
      modelId: resolved.modelId,
      capability: "structured",
      ok: true,
      durationMs: Date.now() - startedAt,
    });

    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    return JSON.parse(jsonMatch ? jsonMatch[0] : rawContent);
  } catch {
    const { classifyTelegramCaptureDeterministic } = await import("@/lib/intelligence");
    return classifyTelegramCaptureDeterministic(text);
  }
}

async function sendTelegramMessage(chatId: number, text: string) {
  try {
    await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML" }),
    });
  } catch (e) {
    console.error("Error sending Telegram message:", e);
  }
}

async function getUserIdFromChatId(chatId: number): Promise<string | null> {
  const link = await prisma.telegramLink.findUnique({
    where: { chatId: chatId.toString() },
  });
  return link?.userId || null;
}
