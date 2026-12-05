import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import type { AiCapability, AiMode, AiProviderPreference } from "./config";
import { resolveProviderFromConfig, type ResolveProviderResult } from "./policy";

export * from "./policy";

/**
 * Loads user AI settings and encrypted BYOK credentials from Postgres and resolves
 * the authorized provider/model for the requested feature and capability.
 */
export async function resolveUserAi(options: {
  userId: string;
  capability: AiCapability;
  feature: string;
  requiresWorkspaceCode?: boolean;
}): Promise<ResolveProviderResult> {
  const user = await prisma.user.findUnique({
    where: { id: options.userId },
    select: {
      aiMode: true,
      aiProviderPreference: true,
      aiAllowWorkspaceCode: true,
      groqApiKey: true,
      openrouterApiKey: true,
    },
  });

  const mode: AiMode = user?.aiMode === "byok" ? "byok" : "none";
  const providerPreference: AiProviderPreference =
    user?.aiProviderPreference === "groq" || user?.aiProviderPreference === "openrouter"
      ? user.aiProviderPreference
      : "auto";

  const groqApiKey = user?.groqApiKey ? decrypt(user.groqApiKey) : "";
  const openrouterApiKey = user?.openrouterApiKey ? decrypt(user.openrouterApiKey) : "";

  return resolveProviderFromConfig({
    mode,
    providerPreference,
    allowWorkspaceCode: !!user?.aiAllowWorkspaceCode,
    groqApiKey,
    openrouterApiKey,
    capability: options.capability,
    feature: options.feature,
    requiresWorkspaceCode: options.requiresWorkspaceCode,
  });
}

/**
 * Operational logging without prompts, responses, credentials, or workspace source contents.
 */
export function logAiOperation(meta: {
  feature: string;
  provider: string;
  modelId: string;
  capability: AiCapability;
  ok: boolean;
  durationMs: number;
  code?: string;
}) {
  const payload = {
    feature: meta.feature,
    provider: meta.provider,
    modelId: meta.modelId,
    capability: meta.capability,
    ok: meta.ok,
    durationMs: meta.durationMs,
    ...(meta.code ? { code: meta.code } : {}),
  };
  if (meta.ok) {
    console.info("[intelligence]", payload);
  } else {
    console.warn("[intelligence]", payload);
  }
}
