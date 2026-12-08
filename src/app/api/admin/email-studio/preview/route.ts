import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/betaAccess";
import {
  DEFAULT_EMAIL_TEMPLATES,
  renderStudioEmail,
  sanitizeStyleTokens,
  validateTemplateInput,
  type EmailTemplateDefinition,
  type EmailTemplateKey,
} from "@/lib/email/studioRenderer";

export const dynamic = "force-dynamic";

function isTemplateKey(val: unknown): val is EmailTemplateKey {
  return (
    typeof val === "string" &&
    Object.prototype.hasOwnProperty.call(DEFAULT_EMAIL_TEMPLATES, val)
  );
}

export async function POST(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = (await request.json().catch(() => null)) as {
    templateKey?: unknown;
    draft?: Record<string, unknown>;
    sampleMode?: "default" | "long";
    darkClient?: boolean;
  } | null;

  if (!body || !isTemplateKey(body.templateKey)) {
    return NextResponse.json(
      { error: "Invalid templateKey." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const base = DEFAULT_EMAIL_TEMPLATES[body.templateKey];
  const d = body.draft || {};
  const merged: EmailTemplateDefinition = {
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

  const validation = validateTemplateInput(merged);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const isLong = body.sampleMode === "long";
  const sampleVars = {
    firstName: isLong ? "Alexandrina-Elizabeth" : "Alex",
    verificationUrl:
      "https://wakeup.kavi.live/waitlist/verify?token=preview-verification-token",
    invitationUrl: "https://wakeup.kavi.live/invite/preview-invite-token",
    referralUrl: "https://wakeup.kavi.live/?ref=k7m2p9vx",
    appUrl: "https://wakeup.kavi.live",
    expiryHours: 24,
    expiresDays: 7,
    approvedEmail: isLong
      ? "alexandrina.very.long.student.email@university-engineering.edu"
      : "alex@university.edu",
    unsubscribeUrl:
      "https://wakeup.kavi.live/waitlist/unsubscribe?token=preview-unsub",
  };

  const ctaUrl =
    body.templateKey === "waitlist_verification"
      ? sampleVars.verificationUrl
      : body.templateKey === "beta_invitation"
      ? sampleVars.invitationUrl
      : body.templateKey === "waitlist_rejection"
      ? sampleVars.appUrl
      : null;

  const rendered = renderStudioEmail(merged, sampleVars, {
    ctaUrl,
    unsubscribeUrl: sampleVars.unsubscribeUrl,
    darkClientPreview: Boolean(body.darkClient),
  });

  return NextResponse.json(
    { ok: true, rendered },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
