export type DeterministicCaptureType = "task" | "note" | "unclear";

const TASK_ACTION_WORDS = [
  "fix",
  "build",
  "add",
  "update",
  "deploy",
  "review",
  "finish",
  "create",
  "write",
  "test",
  "check",
  "implement",
  "refactor",
  "debug",
  "migrate",
  "setup",
  "configure",
  "push",
  "merge",
  "verify",
];

export function detectDeterministicInputType(text: string): DeterministicCaptureType {
  const lower = text.toLowerCase().trim();
  if (!lower) return "unclear";
  if (
    TASK_ACTION_WORDS.some((w) => lower.startsWith(w) || lower.includes(` ${w} `)) ||
    /\b(today|tomorrow|this week|eow|next week)\b/i.test(lower)
  ) {
    return "task";
  }
  if (text.length > 60) return "note";
  return "unclear";
}

export function parseDeterministicDate(
  text: string,
  baseDate = new Date()
): { date: Date | null; stripped: string } {
  const lower = text.toLowerCase();
  const today = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  let date: Date | null = null;
  let pattern: RegExp | null = null;

  if (/\btoday\b/i.test(lower)) {
    date = new Date(today);
    pattern = /\btoday\b/gi;
  } else if (/\btomorrow\b/i.test(lower)) {
    date = new Date(today);
    date.setDate(date.getDate() + 1);
    pattern = /\btomorrow\b/gi;
  } else if (/\b(this week|eow)\b/i.test(lower)) {
    date = new Date(today);
    date.setDate(date.getDate() + (7 - date.getDay()));
    pattern = /\b(this week|eow)\b/gi;
  } else if (/\bnext week\b/i.test(lower)) {
    date = new Date(today);
    date.setDate(date.getDate() + (7 - date.getDay() + 1));
    pattern = /\bnext week\b/gi;
  } else {
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    for (let i = 0; i < days.length; i++) {
      const re = new RegExp(`\\b${days[i]}\\b`, "i");
      if (re.test(lower)) {
        date = new Date(today);
        const diff = (i - date.getDay() + 7) % 7 || 7;
        date.setDate(date.getDate() + diff);
        pattern = new RegExp(`\\b${days[i]}\\b`, "gi");
        break;
      }
    }
  }

  const stripped = pattern
    ? text.replace(pattern, "").replace(/\s{2,}/g, " ").trim()
    : text.trim();

  return { date, stripped };
}

export function parseDeterministicPriority(text: string): "low" | "medium" | "high" {
  const lower = text.toLowerCase();
  if (lower.includes("urgent") || lower.includes("high priority")) return "high";
  if (lower.includes("low priority")) return "low";
  return "medium";
}

export function toLocalDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function extractMentionedProject<T extends { id: string; name: string }>(
  rawText: string,
  projects: T[]
): { cleanedText: string; matchedProject: T | null } {
  const atMatches = rawText.match(/@([^\s]+)/g);
  if (!atMatches) {
    return { cleanedText: rawText.trim(), matchedProject: null };
  }
  for (const match of atMatches) {
    const cleanTag = match.substring(1).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!cleanTag) continue;
    const matched = projects.find((p) => {
      const normName = p.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      return (
        normName === cleanTag ||
        normName.includes(cleanTag) ||
        cleanTag.includes(normName)
      );
    });
    if (matched) {
      const cleanedText = rawText.replace(match, "").replace(/\s{2,}/g, " ").trim();
      return { cleanedText, matchedProject: matched };
    }
  }
  return { cleanedText: rawText.trim(), matchedProject: null };
}

export function sanitizeExternalHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
