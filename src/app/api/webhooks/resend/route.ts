import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyResendWebhookSignature } from "@/lib/email/webhookVerify";

export const dynamic = "force-dynamic";

const EVENT_TO_RECIPIENT_STATUS: Record<string, string> = {
  "email.sent": "SENT",
  "email.delivered": "DELIVERED",
  "email.bounced": "BOUNCED",
  "email.complained": "COMPLAINED",
  "email.delivery_failed": "FAILED",
};

export async function POST(request: Request) {
  const rawBody = await request.text();
  const isValid = verifyResendWebhookSignature({
    payload: rawBody,
    svixId: request.headers.get("svix-id"),
    svixTimestamp: request.headers.get("svix-timestamp"),
    svixSignature: request.headers.get("svix-signature"),
    secret: process.env.RESEND_WEBHOOK_SECRET,
  });

  if (!isValid) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let parsed: Record<string, any>;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const eventType = typeof parsed?.type === "string" ? parsed.type : "unknown";
  const resendMessageId =
    typeof parsed?.data?.email_id === "string" ? parsed.data.email_id : null;
  const occurredAt = parsed?.created_at ? new Date(parsed.created_at) : new Date();

  const recipient = resendMessageId
    ? await prisma.emailRecipient.findUnique({
        where: { resendMessageId },
        select: { id: true, leadId: true },
      })
    : null;

  await prisma.emailEvent.create({
    data: {
      resendMessageId,
      recipientId: recipient?.id || null,
      eventType,
      payload: parsed,
      occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
    },
  });

  const nextStatus = EVENT_TO_RECIPIENT_STATUS[eventType];
  if (recipient && nextStatus) {
    await prisma.emailRecipient.update({
      where: { id: recipient.id },
      data: {
        status: nextStatus,
        deliveredAt: eventType === "email.delivered" ? occurredAt : undefined,
      },
    });

    if (recipient.leadId && (eventType === "email.bounced" || eventType === "email.complained")) {
      await prisma.waitlistLead.update({
        where: { id: recipient.leadId },
        data:
          eventType === "email.bounced"
            ? { status: "BOUNCED", bouncedAt: occurredAt, marketingConsent: false }
            : { status: "COMPLAINED", complainedAt: occurredAt, marketingConsent: false },
      });
    }
  }

  return NextResponse.json({ ok: true });
}
