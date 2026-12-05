export type AiMode = "none" | "byok";
export type AiProviderPreference = "auto" | "groq" | "openrouter";
export type AiProviderName = "groq" | "openrouter";
export type AiCapability = "text" | "vision" | "structured";

export interface ProviderConfig {
  baseURL: string;
  models: Record<AiCapability, string>;
}

/**
 * Capability-compatible provider & model registry preserving existing audited models.
 */
export const AI_PROVIDER_REGISTRY: Record<AiProviderName, ProviderConfig> = {
  groq: {
    baseURL: "https://api.groq.com/openai/v1",
    models: {
      text: "llama-3.3-70b-versatile",
      structured: "llama-3.3-70b-versatile",
      vision: "llama-3.2-11b-vision-preview",
    },
  },
  openrouter: {
    baseURL: "https://openrouter.ai/api/v1",
    models: {
      text: "google/gemma-4-26b-a4b-it:free",
      structured: "openai/gpt-4o-mini",
      vision: "google/gemini-2.0-flash",
    },
  },
};
