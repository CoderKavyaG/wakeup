import { NextResponse } from "next/server";
import { generateText } from "ai";
import { auth } from "@/auth";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import {
  classifyProviderError,
  generateContextDeterministic,
  logAiOperation,
  resolveUserAi,
} from "@/lib/intelligence";

export async function POST(req: Request) {
  try {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const { allowed } = await checkDistributedRateLimit({
      key: `generate-context:${userId}`,
      limit: 10,
      windowMs: 60_000,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const { scanned } = await req.json();
    if (!scanned) {
      return NextResponse.json({ error: "Missing scanned project details" }, { status: 400 });
    }

    const resolved = await resolveUserAi({
      userId,
      capability: "structured",
      feature: "generate_context",
      requiresWorkspaceCode: true,
    });

    if (!resolved.ok) {
      const fallback = generateContextDeterministic(scanned);
      return NextResponse.json({
        ...fallback,
        source: "deterministic",
        notice: resolved.error,
      });
    }

    const { name, description, tags, githubUrl, lastCommitMessage, deployHints, folderPath, rootFiles } = scanned;
    const filesList = rootFiles?.map((f: any) => `${f.name}${f.isDirectory ? '/' : ''}`).join(', ') || 'unknown';

    const systemPrompt = `You are a Senior Developer AI assistant. Generate customized developer context files (CLAUDE.md and AGENTS.md) for a project based on its directory scan.
You MUST respond with a JSON object containing exactly two keys: "claudeMd" and "agentsMd". Do not output any markdown formatting wrapping the JSON. The JSON values must be raw string contents of the markdown files.

For CLAUDE.md:
- Include commands for: build, dev/run, test, and lint based on project tags (e.g. Next.js, React, Python, Go, Rust, etc.)
- Style guidelines: code style, typical structure, naming conventions
- Include direct references to common files detected in rootFiles

For AGENTS.md:
- Briefly describe the project name and stack quick reference
- Identify key stack pieces and list "what not to do" patterns (avoiding common frameworks antipatterns or defaults)
- Add database models, auth patterns, or color systems if applicable to the detected stack
- Keep it aligned but distinct from CLAUDE.md (focused on the AI coding assistant's behavior rules)`;

    const userPrompt = `Project Name: ${name}
Description: ${description}
Tags: ${tags?.join(', ')}
GitHub URL: ${githubUrl || 'None'}
Last Commit: ${lastCommitMessage || 'None'}
Deploy Hints: ${deployHints?.join(', ') || 'None'}
Root Files/Folders: ${filesList}
Folder Path: ${folderPath}

Please generate the JSON response.`;

    const startedAt = Date.now();
    let text = "";
    try {
      const res = await generateText({
        model: resolved.model,
        system: systemPrompt,
        prompt: userPrompt,
      });
      text = res.text;
      logAiOperation({
        feature: "generate_context",
        provider: resolved.provider,
        modelId: resolved.modelId,
        capability: "structured",
        ok: true,
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      const classified = classifyProviderError(err, resolved.provider, resolved.modelId);
      logAiOperation({
        feature: "generate_context",
        provider: resolved.provider,
        modelId: resolved.modelId,
        capability: "structured",
        ok: false,
        durationMs: Date.now() - startedAt,
        code: classified.code,
      });
      return NextResponse.json({ error: classified.message, code: classified.code }, { status: classified.status });
    }

    // Parse output
    let parsed;
    try {
      // Clean up text if LLM wrapped it in markdown code blocks
      let cleanText = text.trim();
      if (cleanText.startsWith("```json")) {
        cleanText = cleanText.substring(7);
      } else if (cleanText.startsWith("```")) {
        cleanText = cleanText.substring(3);
      }
      if (cleanText.endsWith("```")) {
        cleanText = cleanText.substring(0, cleanText.length - 3);
      }
      parsed = JSON.parse(cleanText.trim());
    } catch (err) {
      console.error("Failed to parse JSON response from LLM:", text);
      return NextResponse.json({ error: "AI failed to return valid JSON context", raw: text }, { status: 500 });
    }

    return NextResponse.json({
      claudeMd: parsed.claudeMd,
      agentsMd: parsed.agentsMd
    });
  } catch (error: any) {
    console.error("Context generation route error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
