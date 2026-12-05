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

const FORBIDDEN_AI_HOSTS = ["api.groq.com", "openrouter.ai", "api.openai.com"];

test("Phase 5: No-AI mode triggers zero outbound HTTP calls to Groq, OpenRouter, or OpenAI", async () => {
  const originalFetch = globalThis.fetch;
  const outboundCalls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    outboundCalls.push(url);
    if (FORBIDDEN_AI_HOSTS.some((h) => url.includes(h))) {
      throw new Error(`Forbidden outbound AI provider call in No-AI mode: ${url}`);
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    // 1. Cockpit general, code review, design review, social generate
    for (const [feature, capability, requiresWorkspaceCode] of [
      ["cockpit_query", "text", false],
      ["cockpit_review_code", "text", true],
      ["cockpit_review_design", "vision", false],
      ["social_generate", "text", false],
    ] as const) {
      const res = resolveProviderFromConfig({
        mode: "none",
        providerPreference: "auto",
        allowWorkspaceCode: true,
        groqApiKey: "gsk_saved_not_used",
        openrouterApiKey: "sk-or-saved_not_used",
        capability,
        feature,
        requiresWorkspaceCode,
      });
      assert.equal(res.ok, false);
      if (!res.ok) {
        assert.equal(res.status, 403);
        assert.equal(res.code, "ai_disabled");
      }
    }

    // 2. Deterministic fallbacks for note classification, telegram capture, daily brief, context gen, memory search
    assert.equal(classifyNoteDeterministic("Fix crash on login"), "bug");
    assert.equal(classifyTelegramCaptureDeterministic("build dashboard").type, "task");
    assert.ok(generateDailyBriefDeterministic({ staleCount: 1, overdueCount: 0, todayCount: 1, topTaskTitle: "Ship" }).length > 0);
    const ctx = generateContextDeterministic({ name: "wakeup", tags: ["Next.js"], rootFiles: [{ name: "package.json" }] });
    assert.match(ctx.claudeMd, /npm run build/);

    const mem = await searchMemoriesDeterministic(
      { userId: "u1", query: "wakeup", limit: 5 },
      { findMany: async () => [] }
    );
    assert.equal(mem.source, "deterministic");
    assert.equal(outboundCalls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Phase 6: Workspace consent matrix & secret-file exclusion in agent", () => {
  // Consent false blocks BYOK code review before workspace files are read
  const noConsent = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "auto",
    allowWorkspaceCode: false,
    groqApiKey: "gsk_test",
    openrouterApiKey: "",
    capability: "text",
    feature: "cockpit_review_code",
    requiresWorkspaceCode: true,
  });
  assert.equal(noConsent.ok, false);
  if (!noConsent.ok) assert.equal(noConsent.code, "workspace_consent_required");

  // Consent true in No-AI mode still blocks provider execution
  const noAiWithConsent = resolveProviderFromConfig({
    mode: "none",
    providerPreference: "auto",
    allowWorkspaceCode: true,
    groqApiKey: "gsk_test",
    openrouterApiKey: "",
    capability: "text",
    feature: "cockpit_review_code",
    requiresWorkspaceCode: true,
  });
  assert.equal(noAiWithConsent.ok, false);
  if (!noAiWithConsent.ok) assert.equal(noAiWithConsent.code, "ai_disabled");

  // Consent true in BYOK mode allows operation
  const allowed = resolveProviderFromConfig({
    mode: "byok",
    providerPreference: "auto",
    allowWorkspaceCode: true,
    groqApiKey: "gsk_test",
    openrouterApiKey: "",
    capability: "text",
    feature: "cockpit_review_code",
    requiresWorkspaceCode: true,
  });
  assert.equal(allowed.ok, true);

  // Verify wakeup-agent excludes .env*, .agent-secret, *.key, *.pem, and credential artifacts via workspace-policy
  const root = path.resolve(__dirname, "..", "..", "..");
  const { isHiddenOrSensitiveEntry } = require(path.join(root, "wakeup-agent", "workspace-policy.js"));
  assert.equal(isHiddenOrSensitiveEntry(".env"), true);
  assert.equal(isHiddenOrSensitiveEntry(".env.local"), true);
  assert.equal(isHiddenOrSensitiveEntry(".agent-secret"), true);
  assert.equal(isHiddenOrSensitiveEntry("private.key"), true);
  assert.equal(isHiddenOrSensitiveEntry("cert.pem"), true);
  assert.equal(isHiddenOrSensitiveEntry("device.key.dpapi"), true);
  assert.equal(isHiddenOrSensitiveEntry("identity.json"), true);
  assert.equal(isHiddenOrSensitiveEntry("index.ts"), false);
});
