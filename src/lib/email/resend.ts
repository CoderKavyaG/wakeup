import { prisma } from "@/lib/prisma";
import { resolveCanonicalOrigin } from "@/lib/appOrigin";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  templateKey: string;
  idempotencyKey?: string;
  campaignId?: string;
  leadId?: string;
  userId?: string;
  unsubscribeUrl?: string;
  fetchImpl?: typeof fetch;
}

export interface SendEmailResult {
  ok: boolean;
  mode: "resend" | "dry_run" | "failed";
  recipientId: string;
  resendMessageId: string | null;
  error?: string;
}

export function getPublicAppOrigin(): string {
  return resolveCanonicalOrigin();
}

function getFromEmail(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || "Wakeup <hello@wakeup-pi.vercel.app>";
}

async function sendViaResendApi(input: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
  unsubscribeUrl?: string;
  fetchImpl: typeof fetch;
}): Promise<{ ok: true; id: string } | { ok: false; error: string; retryable: boolean }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    };
    if (input.idempotencyKey) {
      headers["Idempotency-Key"] = input.idempotencyKey;
    }

    const body: Record<string, unknown> = {
      from: input.from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
    };
    if (input.unsubscribeUrl) {
      body.headers = {
        "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
      };
    }

    const res = await input.fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = typeof data?.message === "string" ? data.message : `Resend HTTP ${res.status}`;
      return { ok: false, error: msg, retryable: res.status === 429 || res.status >= 500 };
    }
    const id = typeof data?.id === "string" ? data.id : "";
    return { ok: true, id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    return { ok: false, error: msg, retryable: true };
  } finally {
    clearTimeout(timeout);
  }
}

export function isEmailDryRunAllowed(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV !== "production";
}

export async function sendAndRecordEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fetchImpl = input.fetchImpl || fetch;

  const recipient = await prisma.emailRecipient.create({
    data: {
      campaignId: input.campaignId || null,
      leadId: input.leadId || null,
      userId: input.userId || null,
      email: input.to.trim().toLowerCase(),
      templateKey: input.templateKey,
      status: "QUEUED",
    },
  });

  if (!apiKey) {
    if (!isEmailDryRunAllowed()) {
      const msg = "RESEND_API_KEY is not configured in production.";
      await prisma.emailRecipient.update({
        where: { id: recipient.id },
        data: {
          status: "FAILED",
          errorMessage: msg,
        },
      });
      return {
        ok: false,
        mode: "failed",
        recipientId: recipient.id,
        resendMessageId: null,
        error: msg,
      };
    }

    await prisma.emailRecipient.update({
      where: { id: recipient.id },
      data: {
        status: "QUEUED",
        errorMessage: "RESEND_API_KEY not configured (dry-run)",
      },
    });
    return {
      ok: true,
      mode: "dry_run",
      recipientId: recipient.id,
      resendMessageId: null,
    };
  }

  let attempt = await sendViaResendApi({
    apiKey,
    from: getFromEmail(),
    to: recipient.email,
    subject: input.subject,
    html: input.html,
    text: input.text,
    idempotencyKey: input.idempotencyKey,
    unsubscribeUrl: input.unsubscribeUrl,
    fetchImpl,
  });

  if (!attempt.ok && attempt.retryable) {
    attempt = await sendViaResendApi({
      apiKey,
      from: getFromEmail(),
      to: recipient.email,
      subject: input.subject,
      html: input.html,
      text: input.text,
      idempotencyKey: input.idempotencyKey,
      unsubscribeUrl: input.unsubscribeUrl,
      fetchImpl,
    });
  }

  if (!attempt.ok) {
    await prisma.emailRecipient.update({
      where: { id: recipient.id },
      data: {
        status: "FAILED",
        errorMessage: attempt.error,
      },
    });
    return {
      ok: false,
      mode: "failed",
      recipientId: recipient.id,
      resendMessageId: null,
      error: attempt.error,
    };
  }

  await prisma.emailRecipient.update({
    where: { id: recipient.id },
    data: {
      status: "SENT",
      resendMessageId: attempt.id || null,
      sentAt: new Date(),
    },
  });

  return {
    ok: true,
    mode: "resend",
    recipientId: recipient.id,
    resendMessageId: attempt.id || null,
  };
}
