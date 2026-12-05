export type CockpitProviderName = "groq" | "openrouter";

export interface SelectedCockpitProvider {
  provider: CockpitProviderName;
  baseURL: string;
  apiKey: string;
  modelId: string;
}

export interface ClassifiedProviderError {
  status: number;
  code: string;
  message: string;
  safeDetail: string;
}

const SECRET_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /\bgsk_[A-Za-z0-9_-]+/g,
  /\bsk-or-[A-Za-z0-9_-]+/g,
  /\bsk-[A-Za-z0-9_-]{12,}/g,
  /\bAIza[A-Za-z0-9_-]+/g,
  /https?:\/\/[^:\s/@]+:[^@\s/@]+@/gi,
];

/**
 * Selects the configured AI provider and model without changing existing
 * provider precedence or model choices.
 */
export function selectCockpitProvider(
  groqApiKey: string,
  openrouterApiKey: string,
  mode: "text" | "vision"
): SelectedCockpitProvider | null {
  if (groqApiKey) {
    return {
      provider: "groq",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: groqApiKey,
      modelId: mode === "vision" ? "llama-3.2-11b-vision-preview" : "llama-3.3-70b-versatile",
    };
  }
  if (openrouterApiKey) {
    return {
      provider: "openrouter",
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: openrouterApiKey,
      modelId: mode === "vision" ? "google/gemini-2.0-flash" : "google/gemma-4-26b-a4b-it:free",
    };
  }
  return null;
}

/**
 * Redacts potential API keys, bearer tokens, and URL credentials from provider errors.
 */
export function sanitizeProviderErrorMessage(raw: unknown): string {
  let msg = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "Unknown provider error";
  for (const pattern of SECRET_PATTERNS) {
    msg = msg.replace(pattern, "[REDACTED]");
  }
  msg = msg.replace(/\s+/g, " ").trim();
  if (msg.length > 240) {
    msg = `${msg.slice(0, 237)}...`;
  }
  return msg || "Unknown provider error";
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const errObj = error as Record<string, any>;
  const candidates = [
    errObj.statusCode,
    errObj.status,
    errObj.cause?.statusCode,
    errObj.cause?.status,
    errObj.data?.error?.code,
  ];
  for (const c of candidates) {
    if (typeof c === "number" && c >= 400 && c < 600) return c;
  }
  return undefined;
}

/**
 * Classifies AI provider errors into safe, actionable user-facing errors.
 */
export function classifyProviderError(
  error: unknown,
  provider: CockpitProviderName,
  modelId: string
): ClassifiedProviderError {
  const statusCode = extractStatusCode(error);
  const safeDetail = sanitizeProviderErrorMessage(error);
  const lower = safeDetail.toLowerCase();

  if (statusCode === 401 || statusCode === 403 || lower.includes("invalid api key") || lower.includes("authentication")) {
    return {
      status: 502,
      code: "provider_auth_error",
      message: `AI provider (${provider}) authentication failed. Please check your API key in Settings.`,
      safeDetail,
    };
  }

  if (statusCode === 429 || lower.includes("rate limit") || lower.includes("too many requests")) {
    return {
      status: 429,
      code: "provider_rate_limit",
      message: `AI provider (${provider}) rate limit exceeded. Please try again shortly.`,
      safeDetail,
    };
  }

  if (statusCode === 404 || lower.includes("does not exist or you do not have access")) {
    return {
      status: 502,
      code: "provider_model_unavailable",
      message: `AI model '${modelId}' on ${provider} is unavailable or not accessible for your API key.`,
      safeDetail,
    };
  }

  if (statusCode === 400 || statusCode === 413 || statusCode === 422) {
    return {
      status: 502,
      code: "provider_bad_request",
      message: `AI provider (${provider}) rejected the request: ${safeDetail}`,
      safeDetail,
    };
  }

  return {
    status: 502,
    code: "provider_error",
    message: `AI provider (${provider}) failed: ${safeDetail}`,
    safeDetail,
  };
}

export interface SafeCockpitStreamOptions {
  textStream: ReadableStream<string>;
  getCapturedError: () => unknown;
  provider: CockpitProviderName;
  modelId: string;
}

/**
 * Awaits the first non-empty chunk before returning HTTP 200 text/plain so
 * pre-stream provider errors and empty model outputs return structured JSON errors.
 * Mid-stream errors after the first chunk append a visible error notice before closing.
 */
export async function createSafeCockpitStreamResponse({
  textStream,
  getCapturedError,
  provider,
  modelId,
}: SafeCockpitStreamOptions): Promise<Response> {
  const reader = textStream.getReader();
  let firstChunk = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (typeof value === "string" && value.length > 0) {
        firstChunk = value;
        break;
      }
    }
  } catch (err) {
    const activeErr = getCapturedError() ?? err;
    const classified = classifyProviderError(activeErr, provider, modelId);
    console.error("[/api/cockpit] stream failed before first chunk", {
      provider,
      modelId,
      code: classified.code,
      detail: classified.safeDetail,
    });
    return Response.json(
      { error: classified.message, code: classified.code },
      { status: classified.status }
    );
  }

  if (!firstChunk) {
    const captured = getCapturedError();
    if (captured) {
      const classified = classifyProviderError(captured, provider, modelId);
      console.error("[/api/cockpit] provider error", {
        provider,
        modelId,
        code: classified.code,
        detail: classified.safeDetail,
      });
      return Response.json(
        { error: classified.message, code: classified.code },
        { status: classified.status }
      );
    }

    console.error("[/api/cockpit] empty model output", { provider, modelId });
    return Response.json(
      { error: "AI provider returned an empty response.", code: "empty_response" },
      { status: 502 }
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(firstChunk));
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (typeof value === "string" && value.length > 0) {
            controller.enqueue(encoder.encode(value));
          }
        }
        const trailingErr = getCapturedError();
        if (trailingErr) {
          const classified = classifyProviderError(trailingErr, provider, modelId);
          console.error("[/api/cockpit] stream error after response start", {
            provider,
            modelId,
            code: classified.code,
            detail: classified.safeDetail,
          });
          controller.enqueue(encoder.encode(`\n\n[Error: ${classified.message}]`));
        }
      } catch (err) {
        const activeErr = getCapturedError() ?? err;
        const classified = classifyProviderError(activeErr, provider, modelId);
        console.error("[/api/cockpit] stream read exception", {
          provider,
          modelId,
          code: classified.code,
          detail: classified.safeDetail,
        });
        controller.enqueue(encoder.encode(`\n\n[Error: ${classified.message}]`));
      } finally {
        controller.close();
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
