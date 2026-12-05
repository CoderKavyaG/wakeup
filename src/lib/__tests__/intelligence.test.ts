import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  classifyNoteDeterministic,
  classifyTelegramCaptureDeterministic,
  generateContextDeterministic,
  generateDailyBriefDeterministic,
} from "../intelligence/fallbacks";
import { resolveProviderFromConfig } from "../intelligence/policy";
import { searchMemoriesDeterministic } from "../memorySearch";

test("No-AI mode rejects AI execution even when BYOK keys exist", () => {
  const res = resolveProviderFromConfig({
    mode: "none",
    providerPreference: "auto",
    allowWorkspaceCode: true,
    groqApiKey: "gsk_saved",
    openrouterApiKey: "sk-or-saved",
    capability: "text",
    feature: "cockpit_query",
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 403);
    assert.equal(res.code, "ai_disabled");
  }
});

test("BYOK Groq preference uses only Groq key and never falls back to OpenRouter", () => {
  const okRes = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "groq",
    allowWorkspaceCode: false,
    groqApiKey: "gsk_user",
    openrouterApiKey: "sk-or-user",
    capability: "text",
    feature: "cockpit_query",
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.provider, "groq");
    assert.equal(okRes.modelId, "llama-3.3-70b-versatile");
  }

  const missingGroq = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "groq",
    allowWorkspaceCode: false,
    groqApiKey: "",
    openrouterApiKey: "sk-or-user",
    capability: "text",
    feature: "cockpit_query",
  });
  assert.equal(missingGroq.ok, false);
  if (!missingGroq.ok) {
    assert.equal(missingGroq.code, "provider_key_missing");
  }
});

test("BYOK OpenRouter preference uses only OpenRouter key and never falls back to Groq", () => {
  const okRes = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "openrouter",
    allowWorkspaceCode: false,
    groqApiKey: "gsk_user",
    openrouterApiKey: "sk-or-user",
    capability: "structured",
    feature: "classify_note",
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.provider, "openrouter");
    assert.equal(okRes.modelId, "openai/gpt-4o-mini");
  }

  const missingOr = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "openrouter",
    allowWorkspaceCode: false,
    groqApiKey: "gsk_user",
    openrouterApiKey: "",
    capability: "text",
    feature: "cockpit_query",
  });
  assert.equal(missingOr.ok, false);
  if (!missingOr.ok) {
    assert.equal(missingOr.code, "provider_key_missing");
  }
});

test("BYOK Auto selects configured user key deterministically (Groq -> OpenRouter)", () => {
  const autoGroq = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "auto",
    allowWorkspaceCode: false,
    groqApiKey: "gsk_user",
    openrouterApiKey: "sk-or-user",
    capability: "vision",
    feature: "cockpit_review_design",
  });
  assert.equal(autoGroq.ok, true);
  if (autoGroq.ok) {
    assert.equal(autoGroq.provider, "groq");
    assert.equal(autoGroq.modelId, "llama-3.2-11b-vision-preview");
  }

  const autoOr = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "auto",
    allowWorkspaceCode: false,
    groqApiKey: "",
    openrouterApiKey: "sk-or-user",
    capability: "vision",
    feature: "cockpit_review_design",
  });
  assert.equal(autoOr.ok, true);
  if (autoOr.ok) {
    assert.equal(autoOr.provider, "openrouter");
    assert.equal(autoOr.modelId, "google/gemini-2.0-flash");
  }
});

test("Workspace-code consent is enforced server-side before external AI calls", () => {
  const blocked = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "auto",
    allowWorkspaceCode: false,
    groqApiKey: "gsk_user",
    openrouterApiKey: "",
    capability: "text",
    feature: "cockpit_review_code",
    requiresWorkspaceCode: true,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.status, 403);
    assert.equal(blocked.code, "workspace_consent_required");
  }

  const allowed = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "auto",
    allowWorkspaceCode: true,
    groqApiKey: "gsk_user",
    openrouterApiKey: "",
    capability: "text",
    feature: "cockpit_review_code",
    requiresWorkspaceCode: true,
  });
  assert.equal(allowed.ok, true);
});

test("Deterministic fallbacks work without AI credentials", () => {
  assert.equal(classifyNoteDeterministic("Fix 500 error on login"), "bug");
  assert.equal(classifyNoteDeterministic("What if we add dark mode?"), "idea");
  assert.equal(classifyNoteDeterministic("Improve button spacing in modal"), "feedback");
  assert.equal(classifyNoteDeterministic("Standup notes"), "note");

  assert.equal(classifyTelegramCaptureDeterministic("build new navbar").type, "task");
  assert.equal(classifyTelegramCaptureDeterministic("idea for search").type, "idea");
  assert.equal(classifyTelegramCaptureDeterministic("meeting at 3pm").type, "note");

  assert.match(
    generateDailyBriefDeterministic({ staleCount: 1, overdueCount: 2, todayCount: 0, topTaskTitle: "Ship v2" }),
    /2 overdue tasks/
  );

  const ctx = generateContextDeterministic({
    name: "wakeup",
    tags: ["Next.js", "TypeScript"],
    rootFiles: [{ name: "package.json", isDirectory: false }],
  });
  assert.match(ctx.claudeMd, /npm run build/);
  assert.match(ctx.agentsMd, /Never read or commit `.env`/);
});

test("DashboardShell does not block entry on OnboardingKeysModal and bootstrap exposes booleans only", () => {
  const root = path.resolve(__dirname, "..", "..", "..");
  const shellSrc = fs.readFileSync(path.join(root, "src", "components", "layout", "DashboardShell.tsx"), "utf8");
  assert.equal(shellSrc.includes("showKeysModal"), false);
  assert.equal(shellSrc.includes("<OnboardingKeysModal"), false);

  const bootstrapSrc = fs.readFileSync(path.join(root, "src", "app", "api", "bootstrap", "route.ts"), "utf8");
  assert.match(bootstrapSrc, /hasGroqApiKey:\s*!!user\?\.groqApiKey/);
  assert.match(bootstrapSrc, /hasOpenrouterApiKey:\s*!!user\?\.openrouterApiKey/);
  assert.equal(bootstrapSrc.includes("decrypt(user.groqApiKey)"), false);
  assert.equal(bootstrapSrc.includes("decrypt(user.openrouterApiKey)"), false);
});

test("memory/search uses deterministic SQL fallback even when server OPENAI_API_KEY is set", async () => {
  const prevKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "sk-server-should-never-be-used";
  try {
    let capturedWhere: Record<string, unknown> | null = null;
    const res = await searchMemoriesDeterministic(
      { userId: "user-1", query: "prisma", limit: 5 },
      {
        findMany: async (args) => {
          capturedWhere = args.where;
          return [
            {
              id: "mem-1",
              content: "Prisma migration notes",
              sourceType: "note",
              projectId: null,
              metadata: null,
            },
          ];
        },
      }
    );

    assert.equal(res.source, "deterministic");
    assert.equal(res.results.length, 1);
    assert.equal(res.results[0].id, "mem-1");
    assert.ok(capturedWhere);
    assert.equal("OR" in (capturedWhere as Record<string, unknown>), false);
    assert.deepEqual((capturedWhere as Record<string, unknown>).project, { userId: "user-1" });
  } finally {
    if (prevKey === undefined) {
      delete process.env.OPENAI_API_KEY;
    } else {
      process.env.OPENAI_API_KEY = prevKey;
    }
  }

  const root = path.resolve(__dirname, "..", "..", "..");
  const routeSrc = fs.readFileSync(path.join(root, "src", "app", "api", "memory", "search", "route.ts"), "utf8");
  const helperSrc = fs.readFileSync(path.join(root, "src", "lib", "memorySearch.ts"), "utf8");
  for (const src of [routeSrc, helperSrc]) {
    assert.equal(src.includes("@/lib/embeddings"), false);
    assert.equal(src.includes("@ai-sdk/openai"), false);
    assert.equal(src.includes("generateEmbedding("), false);
    assert.equal(src.includes("process.env.OPENAI_API_KEY"), false);
  }
});
