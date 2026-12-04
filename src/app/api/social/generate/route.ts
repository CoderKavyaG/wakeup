import { streamText } from "ai";
import { auth } from "@/auth";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import {
  createSafeCockpitStreamResponse,
  logAiOperation,
  resolveUserAi,
} from "@/lib/intelligence";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;

    const { allowed } = await checkDistributedRateLimit({
      key: `social-generate:${userId}`,
      limit: 15,
      windowMs: 60_000,
    });
    if (!allowed) {
      return Response.json({ error: "Too many requests" }, { status: 429 });
    }

    const { platform, commitSummary } = await req.json();
    if (!platform || !commitSummary) {
      return Response.json({ error: "platform and commitSummary are required" }, { status: 400 });
    }

    const resolved = await resolveUserAi({
      userId,
      capability: "text",
      feature: "social_generate",
    });
    if (!resolved.ok) {
      return Response.json(
        { error: resolved.error, code: resolved.code },
        { status: resolved.status }
      );
    }

    const authorName = session.user.name || "the developer";
    const voicePrompt = `You are generating a post for ${authorName}'s developer profile.
Voice guidelines:
- Technical, authentic, and direct.
- Avoid marketing buzzwords, emojis (max 1 subtle emoji if appropriate, but generally none), and corporate speak.
- Sound like an active builder sharing concrete progress, debugging insights, and real product utility.
- Highlight specific features or files shipped rather than generic high-level concepts.
- For X (Twitter): Keep it strictly under 240 characters. One concise statement of what was shipped.
- For LinkedIn: Keep it under 150 words. Write a clean, structured build-in-public update.

Here is the commit summary for the week:
${commitSummary}

Generate a post for ${platform === "twitter" ? "X / Twitter (under 240 characters)" : "LinkedIn (short build-in-public post)"}. Do not wrap the response in quotes, just return the raw text of the post.`;

    const startedAt = Date.now();
    let capturedError: unknown = null;
    const result = streamText({
      model: resolved.model,
      system: "You are a specialized AI assistant that helps developers draft concise, authentic build-in-public updates.",
      prompt: voicePrompt,
      maxOutputTokens: platform === "twitter" ? 100 : 400,
      onError: ({ error }) => {
        capturedError = error;
      },
      onFinish: () => {
        logAiOperation({
          feature: "social_generate",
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
  } catch (err: any) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
