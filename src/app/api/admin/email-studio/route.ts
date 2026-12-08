import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import { sendAndRecordEmail } from "@/lib/email/resend";
import {
  DEFAULT_EMAIL_TEMPLATES,
  renderStudioEmail,
  sanitizeStyleTokens,
  validateTemplateInput,
  type EmailTemplateDefinition,
  type EmailTemplateKey,
} from "@/lib/email/studioRenderer";

export const dynamic = "force-dynamic";

const TEMPLATE_ORDER: EmailTemplateKey[] = [
  "waitlist_verification",
  "waitlist_welcome",
  "beta_invitation",
  "waitlist_rejection",
  "founder_dispatch",
];

function isTemplateKey(val: unknown): val is EmailTemplateKey {
  return (
    typeof val === "string" &&
    Object.prototype.hasOwnProperty.call(DEFAULT_EMAIL_TEMPLATES, val)
  );
}

function getAllowedTestRecipient(adminEmail: string): string {
  return (process.env.FOUNDER_TEST_EMAIL?.trim() || adminEmail).toLowerCase();
}

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const [allVersions, recipientStats] = await Promise.all([
    prisma.emailTemplateVersion.findMany({
      orderBy: [{ templateKey: "asc" }, { version: "desc" }],
      take: 100,
    }),
    prisma.emailRecipient.groupBy({
      by: ["templateKey", "status"],
      _count: { _all: true },
    }),
  ]);

  const metricsByKey = new Map<
    string,
    { sent: number; delivered: number; bounced: number; complained: number; failed: number }
  >();
  for (const row of recipientStats) {
    const bucket = metricsByKey.get(row.templateKey) || {
      sent: 0,
      delivered: 0,
      bounced: 0,
      complained: 0,
      failed: 0,
    };
    const c = row._count._all;
    if (row.status === "SENT" || row.status === "DRY_RUN") bucket.sent += c;
    else if (row.status === "DELIVERED") bucket.delivered += c;
    else if (row.status === "BOUNCED") bucket.bounced += c;
    else if (row.status === "COMPLAINED") bucket.complained += c;
    else if (row.status === "FAILED") bucket.failed += c;
    metricsByKey.set(row.templateKey, bucket);
  }

  const templates = TEMPLATE_ORDER.map((key) => {
    const base = DEFAULT_EMAIL_TEMPLATES[key];
    const rows = allVersions.filter((v) => v.templateKey === key);
    const publishedRow = rows.find((v) => v.status === "PUBLISHED") || null;
    const draftRow = rows.find((v) => v.status === "DRAFT") || null;

    const toDef = (r: (typeof rows)[number] | null): EmailTemplateDefinition =>
      r
        ? {
            templateKey: key,
            category: base.category,
            name: r.name,
            purpose: r.purpose,
            triggerLabel: r.triggerLabel,
            subject: r.subject,
            preheader: r.preheader,
            greeting: r.greeting,
            headline: r.headline,
            bodyMarkdown: r.bodyMarkdown,
            founderNote: r.founderNote,
            signature: r.signature,
            ctaLabel: r.ctaLabel,
            footerNote: r.footerNote,
            socialHandle: r.socialHandle,
            referralCopy: r.referralCopy,
            styleTokens: sanitizeStyleTokens(r.styleTokens),
          }
        : base;

    return {
      templateKey: key,
      category: base.category,
      name: base.name,
      purpose: base.purpose,
      triggerLabel: base.triggerLabel,
      status: draftRow ? "DRAFT" : "PUBLISHED",
      publishedVersion: publishedRow?.version ?? 0,
      lastUpdated: (draftRow || publishedRow)?.updatedAt || null,
      lastUpdatedBy: (draftRow || publishedRow)?.updatedByEmail || "Default",
      published: toDef(publishedRow),
      draft: draftRow ? toDef(draftRow) : null,
      versions: rows.slice(0, 10).map((r) => ({
        id: r.id,
        version: r.version,
        status: r.status,
        subject: r.subject,
        updatedByEmail: r.updatedByEmail,
        publishedAt: r.publishedAt,
        createdAt: r.createdAt,
      })),
      metrics: metricsByKey.get(key) || {
        sent: 0,
        delivered: 0,
        bounced: 0,
        complained: 0,
        failed: 0,
      },
    };
  });

  return NextResponse.json(
    {
      templates,
      allowedTestRecipient: getAllowedTestRecipient(gate.user.email),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function POST(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    templateKey?: unknown;
    draft?: Record<string, unknown>;
    versionId?: unknown;
    confirm?: unknown;
    destinationEmail?: unknown;
  } | null;

  if (!body || !isTemplateKey(body.templateKey)) {
    return NextResponse.json(
      { error: "Valid templateKey is required." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const key = body.templateKey;
  const base = DEFAULT_EMAIL_TEMPLATES[key];
  const action = typeof body.action === "string" ? body.action.toUpperCase() : "";

  if (action === "SAVE_DRAFT" || action === "PUBLISH") {
    const d = body.draft || {};
    const candidate = {
      subject: typeof d.subject === "string" ? d.subject.trim() : base.subject,
      preheader: typeof d.preheader === "string" ? d.preheader.trim() : base.preheader,
      greeting: typeof d.greeting === "string" ? d.greeting.trim() : base.greeting,
      headline: typeof d.headline === "string" ? d.headline.trim() : base.headline,
      bodyMarkdown:
        typeof d.bodyMarkdown === "string" ? d.bodyMarkdown.trim() : base.bodyMarkdown,
      founderNote:
        typeof d.founderNote === "string" ? d.founderNote.trim() : base.founderNote,
      signature: typeof d.signature === "string" ? d.signature.trim() : base.signature,
      ctaLabel:
        d.ctaLabel === null || d.ctaLabel === ""
          ? null
          : typeof d.ctaLabel === "string"
          ? d.ctaLabel.trim()
          : base.ctaLabel,
      footerNote:
        typeof d.footerNote === "string" ? d.footerNote.trim() : base.footerNote,
      socialHandle:
        typeof d.socialHandle === "string"
          ? d.socialHandle.trim() || "@goelsahhab"
          : base.socialHandle,
      referralCopy:
        d.referralCopy === null || d.referralCopy === ""
          ? null
          : typeof d.referralCopy === "string"
          ? d.referralCopy.trim()
          : base.referralCopy,
      styleTokens: sanitizeStyleTokens(d.styleTokens ?? base.styleTokens),
    };

    const validation = validateTemplateInput(candidate);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const latest = await prisma.emailTemplateVersion.findFirst({
      where: { templateKey: key },
      orderBy: { version: "desc" },
      select: { version: true },
    });
    const existingDraft = await prisma.emailTemplateVersion.findFirst({
      where: { templateKey: key, status: "DRAFT" },
      orderBy: { version: "desc" },
    });

    if (action === "SAVE_DRAFT") {
      const saved = existingDraft
        ? await prisma.emailTemplateVersion.update({
            where: { id: existingDraft.id },
            data: {
              ...candidate,
              styleTokens: candidate.styleTokens as unknown as Prisma.InputJsonValue,
              updatedByEmail: gate.user.email,
            },
          })
        : await prisma.emailTemplateVersion.create({
            data: {
              templateKey: key,
              version: (latest?.version || 0) + 1,
              status: "DRAFT",
              name: base.name,
              purpose: base.purpose,
              triggerLabel: base.triggerLabel,
              ...candidate,
              styleTokens: candidate.styleTokens as unknown as Prisma.InputJsonValue,
              updatedByEmail: gate.user.email,
            },
          });
      return NextResponse.json(
        { ok: true, draft: saved },
        { headers: { "Cache-Control": "no-store, private" } }
      );
    }

    // PUBLISH
    const published = await prisma.$transaction(async (tx) => {
      await tx.emailTemplateVersion.updateMany({
        where: { templateKey: key, status: "PUBLISHED" },
        data: { status: "ARCHIVED" },
      });

      const now = new Date();
      const pubRow = existingDraft
        ? await tx.emailTemplateVersion.update({
            where: { id: existingDraft.id },
            data: {
              ...candidate,
              status: "PUBLISHED",
              publishedAt: now,
              styleTokens: candidate.styleTokens as unknown as Prisma.InputJsonValue,
              updatedByEmail: gate.user.email,
            },
          })
        : await tx.emailTemplateVersion.create({
            data: {
              templateKey: key,
              version: (latest?.version || 0) + 1,
              status: "PUBLISHED",
              name: base.name,
              purpose: base.purpose,
              triggerLabel: base.triggerLabel,
              ...candidate,
              publishedAt: now,
              styleTokens: candidate.styleTokens as unknown as Prisma.InputJsonValue,
              updatedByEmail: gate.user.email,
            },
          });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: gate.userId,
          actorEmail: gate.user.email,
          action: "EMAIL_TEMPLATE_PUBLISHED",
          targetType: "EmailTemplateVersion",
          targetId: pubRow.id,
          summary: `Published ${key} v${pubRow.version} (${candidate.subject})`,
        },
      });

      return pubRow;
    });

    return NextResponse.json(
      { ok: true, published },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  if (action === "REVERT") {
    const versionId = typeof body.versionId === "string" ? body.versionId : "";
    if (!versionId) {
      return NextResponse.json(
        { error: "versionId is required to revert." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }
    const target = await prisma.emailTemplateVersion.findFirst({
      where: { id: versionId, templateKey: key },
    });
    if (!target) {
      return NextResponse.json(
        { error: "Target template version not found." },
        { status: 404, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const reverted = await prisma.$transaction(async (tx) => {
      await tx.emailTemplateVersion.updateMany({
        where: { templateKey: key, status: "PUBLISHED" },
        data: { status: "ARCHIVED" },
      });
      const latest = await tx.emailTemplateVersion.findFirst({
        where: { templateKey: key },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      const pubRow = await tx.emailTemplateVersion.create({
        data: {
          templateKey: key,
          version: (latest?.version || 0) + 1,
          status: "PUBLISHED",
          name: target.name,
          purpose: target.purpose,
          triggerLabel: target.triggerLabel,
          subject: target.subject,
          preheader: target.preheader,
          greeting: target.greeting,
          headline: target.headline,
          bodyMarkdown: target.bodyMarkdown,
          founderNote: target.founderNote,
          signature: target.signature,
          ctaLabel: target.ctaLabel,
          footerNote: target.footerNote,
          socialHandle: target.socialHandle,
          referralCopy: target.referralCopy,
          styleTokens: target.styleTokens as Prisma.InputJsonValue,
          publishedAt: new Date(),
          updatedByEmail: gate.user.email,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          actorUserId: gate.userId,
          actorEmail: gate.user.email,
          action: "EMAIL_TEMPLATE_REVERTED",
          targetType: "EmailTemplateVersion",
          targetId: pubRow.id,
          summary: `Reverted ${key} to v${target.version} (created v${pubRow.version})`,
        },
      });
      return pubRow;
    });

    return NextResponse.json(
      { ok: true, published: reverted },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  if (action === "TEST_SEND") {
    if (body.confirm !== true) {
      return NextResponse.json(
        { error: "Explicit confirmation is required before sending a test email." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }
    const allowedDest = getAllowedTestRecipient(gate.user.email);
    const requestedDest =
      typeof body.destinationEmail === "string"
        ? body.destinationEmail.trim().toLowerCase()
        : "";
    if (!requestedDest || requestedDest !== allowedDest) {
      return NextResponse.json(
        {
          error: `Test emails may only be sent to the configured founder/test address (${allowedDest}).`,
        },
        { status: 403, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const d = body.draft || {};
    const def: EmailTemplateDefinition = {
      ...base,
      subject: typeof d.subject === "string" ? d.subject : base.subject,
      preheader: typeof d.preheader === "string" ? d.preheader : base.preheader,
      greeting: typeof d.greeting === "string" ? d.greeting : base.greeting,
      headline: typeof d.headline === "string" ? d.headline : base.headline,
      bodyMarkdown:
        typeof d.bodyMarkdown === "string" ? d.bodyMarkdown : base.bodyMarkdown,
      founderNote:
        typeof d.founderNote === "string" ? d.founderNote : base.founderNote,
      signature: typeof d.signature === "string" ? d.signature : base.signature,
      ctaLabel:
        d.ctaLabel === null
          ? null
          : typeof d.ctaLabel === "string"
          ? d.ctaLabel
          : base.ctaLabel,
      footerNote:
        typeof d.footerNote === "string" ? d.footerNote : base.footerNote,
      socialHandle:
        typeof d.socialHandle === "string" ? d.socialHandle : base.socialHandle,
      referralCopy:
        d.referralCopy === null
          ? null
          : typeof d.referralCopy === "string"
          ? d.referralCopy
          : base.referralCopy,
      styleTokens: sanitizeStyleTokens(d.styleTokens ?? base.styleTokens),
    };

    const validation = validateTemplateInput(def);
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }

    const rendered = renderStudioEmail(
      def,
      {
        firstName: "Kavya (Test)",
        verificationUrl: "https://wakeup.kavi.live/#preview-verification",
        invitationUrl: "https://wakeup.kavi.live/#preview-invitation",
        referralUrl: "https://wakeup.kavi.live/?ref=preview",
        appUrl: "https://wakeup.kavi.live",
        expiryHours: 24,
        expiresDays: 7,
        approvedEmail: allowedDest,
        unsubscribeUrl: "https://wakeup.kavi.live/#preview-unsubscribe",
      },
      {
        ctaUrl:
          key === "waitlist_verification" || key === "beta_invitation" || key === "waitlist_rejection"
            ? "https://wakeup.kavi.live/#preview"
            : null,
        unsubscribeUrl: "https://wakeup.kavi.live/#preview-unsubscribe",
        testModeBanner: true,
      }
    );

    const sendRes = await sendAndRecordEmail({
      to: allowedDest,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: `${key}_test`,
    });

    await prisma.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: "EMAIL_TEMPLATE_TEST_SENT",
        targetType: "EmailTemplateVersion",
        targetId: key,
        summary: `Test sent ${key} to ${allowedDest} (mode=${sendRes.mode}, ok=${sendRes.ok})`,
      },
    });

    return NextResponse.json(
      { ok: sendRes.ok, mode: sendRes.mode, error: sendRes.error || null },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  return NextResponse.json(
    { error: "Unsupported action." },
    { status: 400, headers: { "Cache-Control": "no-store, private" } }
  );
}
