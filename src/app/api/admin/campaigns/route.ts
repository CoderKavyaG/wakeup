import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import { isValidWaitlistEmail, normalizeWaitlistEmail, generateSecureToken, hashToken } from "@/lib/waitlistTokens";
import { getPublicAppOrigin, sendAndRecordEmail } from "@/lib/email/resend";
import { renderFounderCampaignEmail } from "@/lib/email/templates";

export const dynamic = "force-dynamic";

type RecipientScope =
  | "confirmed_waitlist"
  | "selected_leads"
  | "single_email"
  | "approved_users"
  | "all_active_users";

async function resolveRecipients(input: {
  scope: RecipientScope;
  selectedLeadIds?: string[];
  singleEmail?: string;
}) {
  if (input.scope === "single_email") {
    if (!isValidWaitlistEmail(input.singleEmail)) return [];
    const email = normalizeWaitlistEmail(input.singleEmail);
    const lead = await prisma.waitlistLead.findUnique({ where: { email } });
    if (lead && (lead.unsubscribedAt || lead.bouncedAt || lead.complainedAt)) {
      return [];
    }
    return [{ email, leadId: lead?.id, userId: undefined }];
  }

  if (input.scope === "selected_leads") {
    const ids = (input.selectedLeadIds || []).slice(0, 500);
    if (!ids.length) return [];
    const leads = await prisma.waitlistLead.findMany({
      where: {
        id: { in: ids },
        unsubscribedAt: null,
        bouncedAt: null,
        complainedAt: null,
        marketingConsent: true,
      },
      select: { id: true, email: true },
    });
    return leads.map((l) => ({ email: l.email, leadId: l.id, userId: undefined }));
  }

  if (input.scope === "confirmed_waitlist") {
    const leads = await prisma.waitlistLead.findMany({
      where: {
        status: { in: ["CONFIRMED", "INVITED", "ACTIVATED"] },
        unsubscribedAt: null,
        bouncedAt: null,
        complainedAt: null,
        marketingConsent: true,
      },
      select: { id: true, email: true },
    });
    return leads.map((l) => ({ email: l.email, leadId: l.id, userId: undefined }));
  }

  if (input.scope === "approved_users" || input.scope === "all_active_users") {
    const users = await prisma.user.findMany({
      where: { accessStatus: "ACTIVE" },
      select: { id: true, email: true },
    });
    return users.map((u) => ({ email: u.email, leadId: undefined, userId: u.id }));
  }

  return [];
}

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const campaigns = await prisma.emailCampaign.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      recipients: {
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          email: true,
          status: true,
          errorMessage: true,
          sentAt: true,
          deliveredAt: true,
        },
      },
    },
  });

  return NextResponse.json(
    { campaigns },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function POST(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  const mode = typeof body?.mode === "string" ? body.mode : "preview"; // "preview" | "test_send" | "send"
  const subject = typeof body?.subject === "string" ? body.subject.trim() : "";
  const bodyMarkdown = typeof body?.bodyMarkdown === "string" ? body.bodyMarkdown.trim() : "";
  const scope = (body?.recipientScope || "confirmed_waitlist") as RecipientScope;

  if (!subject || !bodyMarkdown) {
    return NextResponse.json(
      { error: "Subject and message body are required." },
      { status: 400 }
    );
  }

  const origin = getPublicAppOrigin();

  if (mode === "test_send") {
    const rendered = renderFounderCampaignEmail({
      subject: `[TEST] ${subject}`,
      bodyMarkdown,
      unsubscribeUrl: `${origin}/waitlist/unsubscribe?token=test-preview`,
    });
    const res = await sendAndRecordEmail({
      to: gate.user.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "founder_test_send",
      userId: gate.userId,
      idempotencyKey: `test-send:${gate.userId}:${Date.now()}`,
    });
    return NextResponse.json({ ok: res.ok, testSend: res });
  }

  const recipients = await resolveRecipients({
    scope,
    selectedLeadIds: Array.isArray(body?.selectedLeadIds) ? body.selectedLeadIds : undefined,
    singleEmail: typeof body?.singleEmail === "string" ? body.singleEmail : undefined,
  });

  if (mode === "preview") {
    const rendered = renderFounderCampaignEmail({
      subject,
      bodyMarkdown,
      unsubscribeUrl: `${origin}/waitlist/unsubscribe?token=preview`,
    });
    return NextResponse.json({
      ok: true,
      intendedCount: recipients.length,
      previewHtml: rendered.html,
    });
  }

  // Send mode requires explicit recipient count confirmation for >1 recipient
  if (recipients.length > 1 && body?.confirmedCount !== recipients.length) {
    return NextResponse.json(
      {
        error: `Bulk send confirmation required. Expected confirmedCount=${recipients.length}.`,
        intendedCount: recipients.length,
      },
      { status: 400 }
    );
  }

  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "No eligible non-suppressed recipients matched this scope." },
      { status: 400 }
    );
  }

  const idempotencyKey =
    typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim()
      ? body.idempotencyKey.trim().slice(0, 128)
      : `camp:${crypto.randomUUID()}`;

  const existingCampaign = await prisma.emailCampaign.findUnique({
    where: { idempotencyKey },
  });
  if (existingCampaign) {
    return NextResponse.json({ ok: true, deduplicated: true, campaign: existingCampaign });
  }

  const campaign = await prisma.emailCampaign.create({
    data: {
      subject,
      bodyMarkdown,
      templateKey: "founder_campaign",
      recipientScope: scope,
      status: "SENDING",
      idempotencyKey,
      intendedCount: recipients.length,
      createdByUserId: gate.userId,
    },
  });

  let sentCount = 0;
  let failedCount = 0;

  for (const r of recipients) {
    const rawUnsub = generateSecureToken();
    const unsubHash = hashToken(rawUnsub);
    if (r.leadId) {
      await prisma.waitlistLead.update({
        where: { id: r.leadId },
        data: { unsubscribeTokenHash: unsubHash },
      });
    }
    const unsubscribeUrl = `${origin}/waitlist/unsubscribe?token=${encodeURIComponent(rawUnsub)}`;
    const rendered = renderFounderCampaignEmail({ subject, bodyMarkdown, unsubscribeUrl });

    const res = await sendAndRecordEmail({
      to: r.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "founder_campaign",
      campaignId: campaign.id,
      leadId: r.leadId,
      userId: r.userId,
      idempotencyKey: `${campaign.id}:${r.email}`,
      unsubscribeUrl,
    });
    if (res.ok) sentCount++;
    else failedCount++;
  }

  const finalStatus =
    failedCount === 0 ? "SENT" : sentCount > 0 ? "PARTIAL_FAILURE" : "DRAFT";

  const updated = await prisma.$transaction(async (tx) => {
    const c = await tx.emailCampaign.update({
      where: { id: campaign.id },
      data: {
        status: finalStatus,
        sentCount,
        failedCount,
        sentAt: new Date(),
      },
    });
    await tx.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: "CAMPAIGN_SENT",
        targetType: "EmailCampaign",
        targetId: c.id,
        summary: `Sent campaign "${subject}" to ${sentCount}/${recipients.length} (${scope})`,
      },
    });
    return c;
  });

  return NextResponse.json({ ok: true, campaign: updated });
}
