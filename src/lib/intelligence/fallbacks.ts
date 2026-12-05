/**
 * Deterministic fallbacks used in No-AI mode or when an AI-enhanced operation
 * cannot reach a provider.
 */

export function classifyNoteDeterministic(content: string): "feedback" | "bug" | "idea" | "note" {
  const lower = content.toLowerCase().trim();
  if (/\b(bug|broken|error|crash|fail|fix|issue|exception|regression|404|500)\b/.test(lower)) {
    return "bug";
  }
  if (/\b(feedback|ux|ui|polish|slow|confusing|layout|improve|design)\b/.test(lower)) {
    return "feedback";
  }
  if (/\b(idea|concept|what if|could we|should we|maybe|feature|proposal)\b/.test(lower)) {
    return "idea";
  }
  return "note";
}

export function classifyTelegramCaptureDeterministic(text: string): {
  type: "task" | "idea" | "note";
  cleanContent: string;
} {
  const lower = text.toLowerCase().trim();
  const isTask =
    /^(fix|build|add|create|update|refactor|deploy|write|check|review|test|push|send|call|email|make|finish|complete)\b/.test(
      lower
    );
  const isIdea = /\b(idea|concept|what if|could we|should we|maybe|consider)\b/.test(lower);
  return {
    type: isTask ? "task" : isIdea ? "idea" : "note",
    cleanContent: text,
  };
}

export function generateDailyBriefDeterministic(params: {
  staleCount: number;
  overdueCount: number;
  todayCount: number;
  topTaskTitle?: string;
}): string {
  if (params.overdueCount > 0 && params.topTaskTitle) {
    return `Clear ${params.overdueCount} overdue task${params.overdueCount > 1 ? "s" : ""}, starting with "${params.topTaskTitle}".`;
  }
  if (params.todayCount > 0 && params.topTaskTitle) {
    return `Focus on "${params.topTaskTitle}" (${params.todayCount} due today).`;
  }
  if (params.staleCount > 0) {
    return `Review ${params.staleCount} stale project${params.staleCount > 1 ? "s" : ""} for next actions.`;
  }
  return "Focus on completing your highest priority tasks today.";
}

export interface ScannedProjectInput {
  name?: string;
  description?: string;
  tags?: string[];
  githubUrl?: string;
  deployHints?: string[];
  rootFiles?: Array<{ name: string; isDirectory?: boolean }>;
}

export function generateContextDeterministic(scanned: ScannedProjectInput): {
  claudeMd: string;
  agentsMd: string;
} {
  const name = scanned.name || "Project";
  const tags = Array.isArray(scanned.tags) ? scanned.tags : [];
  const rootFiles = Array.isArray(scanned.rootFiles) ? scanned.rootFiles : [];
  const fileNames = rootFiles.map((f) => `${f.name}${f.isDirectory ? "/" : ""}`);

  const isNode =
    fileNames.includes("package.json") ||
    tags.some((t) => /next|react|node|typescript|ts|js/i.test(t));
  const isPython =
    fileNames.includes("pyproject.toml") ||
    fileNames.includes("requirements.txt") ||
    tags.some((t) => /python|fastapi|django|flask/i.test(t));
  const isRust =
    fileNames.includes("Cargo.toml") || tags.some((t) => /rust|tauri/i.test(t));

  const commands = isNode
    ? "- Dev: `npm run dev`\n- Build: `npm run build`\n- Typecheck: `npx tsc --noEmit`\n- Test: `npm test`"
    : isPython
      ? "- Run: `python -m uvicorn main:app --reload`\n- Test: `pytest`"
      : isRust
        ? "- Build: `cargo build`\n- Test: `cargo test`\n- Check: `cargo check`"
        : "- Document project build, run, and test commands here.";

  const claudeMd = [
    `# ${name}`,
    "",
    scanned.description ? scanned.description : `Repository context for ${name}.`,
    "",
    "## Commands",
    commands,
    "",
    "## Detected Stack & Files",
    tags.length > 0 ? `- Tags: ${tags.join(", ")}` : "- Tags: Not specified",
    fileNames.length > 0 ? `- Root entries: ${fileNames.slice(0, 20).join(", ")}` : "- Root entries: None detected",
    scanned.githubUrl ? `- Repository: ${scanned.githubUrl}` : "",
    "",
    "## Guidelines",
    "- Keep changes focused and verify builds/tests after edits.",
  ]
    .filter(Boolean)
    .join("\n");

  const agentsMd = [
    `# ${name} — Agent Rules`,
    "",
    `- Project: ${name}`,
    tags.length > 0 ? `- Stack: ${tags.join(", ")}` : "- Stack: General",
    "",
    "## Guardrails",
    "- Never read or commit `.env`, private keys, or secret files.",
    "- Run relevant tests and typechecks before finalizing changes.",
    "- Preserve existing conventions and avoid unrelated refactors.",
  ].join("\n");

  return { claudeMd, agentsMd };
}
