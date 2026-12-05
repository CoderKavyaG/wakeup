import { createOpenAI } from "@ai-sdk/openai";
import {
  AI_PROVIDER_REGISTRY,
  type AiCapability,
  type AiMode,
  type AiProviderName,
  type AiProviderPreference,
} from "./config";

export interface ResolveProviderInput {
  mode: AiMode;
  providerPreference: AiProviderPreference;
  allowWorkspaceCode: boolean;
  groqApiKey: string;
  openrouterApiKey: string;
  capability: AiCapability;
  feature: string;
  requiresWorkspaceCode?: boolean;
}

export type ResolveProviderFailure = {
  ok: false;
  status: number;
  code:
    | "ai_disabled"
    | "workspace_consent_required"
    | "provider_key_missing";
  error: string;
};

export type ResolveProviderSuccess = {
  ok: true;
  provider: AiProviderName;
  baseURL: string;
  apiKey: string;
  modelId: string;
  model: ReturnType<ReturnType<typeof createOpenAI>>;
};

export type ResolveProviderResult = ResolveProviderSuccess | ResolveProviderFailure;

/**
 * Pure policy and provider resolver for No-AI + BYOK modes.
 * Never falls back to platform keys or switches away from an explicitly chosen provider.
 */
export function resolveProviderFromConfig(input: ResolveProviderInput): ResolveProviderResult {
  if (input.mode !== "byok") {
    return {
      ok: false,
      status: 403,
      code: "ai_disabled",
      error: "AI is disabled (No-AI mode). Enable Bring Your Own Key in AI Settings to use this feature.",
    };
  }

  if (input.requiresWorkspaceCode && !input.allowWorkspaceCode) {
    return {
      ok: false,
      status: 403,
      code: "workspace_consent_required",
      error:
        "Workspace code sharing is disabled. Enable workspace code consent in AI Settings to send local workspace files or structure to an external AI provider.",
    };
  }

  let selectedProvider: AiProviderName | null = null;
  let apiKey = "";

  if (input.providerPreference === "groq") {
    if (!input.groqApiKey) {
      return {
        ok: false,
        status: 400,
        code: "provider_key_missing",
        error: "Groq is selected as your preferred provider, but no Groq API key is configured.",
      };
    }
    selectedProvider = "groq";
    apiKey = input.groqApiKey;
  } else if (input.providerPreference === "openrouter") {
    if (!input.openrouterApiKey) {
      return {
        ok: false,
        status: 400,
        code: "provider_key_missing",
        error: "OpenRouter is selected as your preferred provider, but no OpenRouter API key is configured.",
      };
    }
    selectedProvider = "openrouter";
    apiKey = input.openrouterApiKey;
  } else {
    if (input.groqApiKey) {
      selectedProvider = "groq";
      apiKey = input.groqApiKey;
    } else if (input.openrouterApiKey) {
      selectedProvider = "openrouter";
      apiKey = input.openrouterApiKey;
    } else {
      return {
        ok: false,
        status: 400,
        code: "provider_key_missing",
        error: "No AI provider API key is configured. Add a Groq or OpenRouter key in AI Settings.",
      };
    }
  }

  const cfg = AI_PROVIDER_REGISTRY[selectedProvider];
  const modelId = cfg.models[input.capability];
  const client = createOpenAI({
    baseURL: cfg.baseURL,
    apiKey,
  });

  return {
    ok: true,
    provider: selectedProvider,
    baseURL: cfg.baseURL,
    apiKey,
    modelId,
    model: client(modelId),
  };
}
