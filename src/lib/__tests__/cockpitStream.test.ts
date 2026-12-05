import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createSafeCockpitStreamResponse,
  sanitizeProviderErrorMessage,
  selectCockpitProvider,
} from "../cockpitStream";

function makeTextStream(chunks: string[], throwAfterFirst?: Error): ReadableStream<string> {
  return new ReadableStream<string>({
    start(controller) {
      let idx = 0;
      const pushNext = () => {
        if (idx >= chunks.length) {
          if (throwAfterFirst) {
            controller.error(throwAfterFirst);
            return;
          }
          controller.close();
          return;
        }
        controller.enqueue(chunks[idx++]);
        if (idx === 1 && throwAfterFirst && chunks.length === 1) {
          queueMicrotask(() => controller.error(throwAfterFirst));
          return;
        }
        queueMicrotask(pushNext);
      };
      queueMicrotask(pushNext);
    },
  });
}

test("selectCockpitProvider returns null when provider credentials are missing", () => {
  assert.equal(selectCockpitProvider("", "", "text"), null);
  assert.equal(selectCockpitProvider("", "", "vision"), null);
});

test("selectCockpitProvider preserves provider precedence and models", () => {
  const groqText = selectCockpitProvider("gsk_test", "sk-or-test", "text");
  assert.equal(groqText?.provider, "groq");
  assert.equal(groqText?.modelId, "llama-3.3-70b-versatile");

  const openrouterText = selectCockpitProvider("", "sk-or-test", "text");
  assert.equal(openrouterText?.provider, "openrouter");
  assert.equal(openrouterText?.modelId, "google/gemma-4-26b-a4b-it:free");
});

test("createSafeCockpitStreamResponse streams non-empty text chunks cleanly", async () => {
  const res = await createSafeCockpitStreamResponse({
    textStream: makeTextStream(["Hello ", "world"]),
    getCapturedError: () => null,
    provider: "groq",
    modelId: "llama-3.3-70b-versatile",
  });

  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") || "", /^text\/plain/);
  assert.equal(await res.text(), "Hello world");
});

test("createSafeCockpitStreamResponse returns 502 JSON on provider authentication failure and redacts secrets", async () => {
  const err = Object.assign(new Error("Invalid API Key gsk_secret_1234567890"), { statusCode: 401 });
  const res = await createSafeCockpitStreamResponse({
    textStream: makeTextStream([]),
    getCapturedError: () => err,
    provider: "groq",
    modelId: "llama-3.3-70b-versatile",
  });

  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.code, "provider_auth_error");
  assert.match(body.error, /authentication failed/i);
  assert.equal(JSON.stringify(body).includes("gsk_secret_1234567890"), false);
  assert.equal(sanitizeProviderErrorMessage(err).includes("gsk_secret_1234567890"), false);
});

test("createSafeCockpitStreamResponse returns 429 JSON on provider rate-limit failure", async () => {
  const err = Object.assign(new Error("Rate limit exceeded"), { statusCode: 429 });
  const res = await createSafeCockpitStreamResponse({
    textStream: makeTextStream([]),
    getCapturedError: () => err,
    provider: "groq",
    modelId: "llama-3.3-70b-versatile",
  });

  assert.equal(res.status, 429);
  const body = await res.json();
  assert.equal(body.code, "provider_rate_limit");
  assert.match(body.error, /rate limit/i);
});

test("createSafeCockpitStreamResponse returns 502 JSON on unavailable model (404)", async () => {
  const err = Object.assign(
    new Error("The model `llama-3.3-70b-versatile` does not exist or you do not have access to it."),
    { statusCode: 404 }
  );
  const res = await createSafeCockpitStreamResponse({
    textStream: makeTextStream([]),
    getCapturedError: () => err,
    provider: "groq",
    modelId: "llama-3.3-70b-versatile",
  });

  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.code, "provider_model_unavailable");
  assert.match(body.error, /llama-3\.3-70b-versatile/);
});

test("createSafeCockpitStreamResponse detects empty model output", async () => {
  const res = await createSafeCockpitStreamResponse({
    textStream: makeTextStream(["", ""]),
    getCapturedError: () => null,
    provider: "groq",
    modelId: "llama-3.3-70b-versatile",
  });

  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.code, "empty_response");
  assert.match(body.error, /empty response/i);
});

test("createSafeCockpitStreamResponse surfaces stream failure after response creation", async () => {
  const res = await createSafeCockpitStreamResponse({
    textStream: makeTextStream(["Partial review"], new Error("socket hang up")),
    getCapturedError: () => null,
    provider: "groq",
    modelId: "llama-3.3-70b-versatile",
  });

  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /^Partial review/);
  assert.match(text, /\[Error: AI provider \(groq\) failed: socket hang up\]/);
});

test("global NODE_TLS_REJECT_UNAUTHORIZED override is not present in auth.ts or next.config.ts", () => {
  const root = path.resolve(__dirname, "..", "..", "..");
  const authSrc = fs.readFileSync(path.join(root, "src", "auth.ts"), "utf8");
  const nextCfgSrc = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
  assert.equal(authSrc.includes("NODE_TLS_REJECT_UNAUTHORIZED"), false);
  assert.equal(nextCfgSrc.includes("NODE_TLS_REJECT_UNAUTHORIZED"), false);
  assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
});
