import {
  DEFAULT_EMAIL_TEMPLATES,
  getPublishedEmailTemplate,
  renderStudioEmail,
} from "./studioRenderer";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function renderWaitlistVerificationEmail(input: {
  verifyUrl: string;
  unsubscribeUrl: string;
  firstName?: string | null;
}): RenderedEmail {
  return renderStudioEmail(
    DEFAULT_EMAIL_TEMPLATES.waitlist_verification,
    {
      firstName: input.firstName || "there",
      verificationUrl: input.verifyUrl,
      expiryHours: 24,
      appUrl: "https://wakeup.kavi.live",
    },
    { ctaUrl: input.verifyUrl }
  );
}

export async function renderPublishedWaitlistVerificationEmail(input: {
  verifyUrl: string;
  firstName?: string | null;
}): Promise<RenderedEmail> {
  const tpl = await getPublishedEmailTemplate("waitlist_verification");
  return renderStudioEmail(
    tpl,
    {
      firstName: input.firstName || "there",
      verificationUrl: input.verifyUrl,
      expiryHours: 24,
      appUrl: "https://wakeup.kavi.live",
    },
    { ctaUrl: input.verifyUrl }
  );
}

export function renderWaitlistWelcomeEmail(input: {
  unsubscribeUrl: string;
  referralUrl?: string | null;
  firstName?: string | null;
}): RenderedEmail {
  return renderStudioEmail(
    DEFAULT_EMAIL_TEMPLATES.waitlist_welcome,
    {
      firstName: input.firstName || "there",
      referralUrl: input.referralUrl || "",
      appUrl: "https://wakeup.kavi.live",
      unsubscribeUrl: input.unsubscribeUrl,
    },
    { unsubscribeUrl: input.unsubscribeUrl }
  );
}

export async function renderPublishedWaitlistWelcomeEmail(input: {
  unsubscribeUrl: string;
  referralUrl?: string | null;
  firstName?: string | null;
}): Promise<RenderedEmail> {
  const tpl = await getPublishedEmailTemplate("waitlist_welcome");
  return renderStudioEmail(
    tpl,
    {
      firstName: input.firstName || "there",
      referralUrl: input.referralUrl || "",
      appUrl: "https://wakeup.kavi.live",
      unsubscribeUrl: input.unsubscribeUrl,
    },
    { unsubscribeUrl: input.unsubscribeUrl }
  );
}

export function renderBetaInvitationEmail(input: {
  inviteUrl: string;
  approvedEmail: string;
  expiresDays?: number;
}): RenderedEmail {
  const days = input.expiresDays ?? 7;
  return renderStudioEmail(
    DEFAULT_EMAIL_TEMPLATES.beta_invitation,
    {
      approvedEmail: input.approvedEmail,
      invitationUrl: input.inviteUrl,
      expiresDays: days,
      expiryHours: days * 24,
      appUrl: "https://wakeup.kavi.live",
    },
    { ctaUrl: input.inviteUrl }
  );
}

export async function renderPublishedBetaInvitationEmail(input: {
  inviteUrl: string;
  approvedEmail: string;
  expiresDays?: number;
}): Promise<RenderedEmail> {
  const days = input.expiresDays ?? 7;
  const tpl = await getPublishedEmailTemplate("beta_invitation");
  return renderStudioEmail(
    tpl,
    {
      approvedEmail: input.approvedEmail,
      invitationUrl: input.inviteUrl,
      expiresDays: days,
      expiryHours: days * 24,
      appUrl: "https://wakeup.kavi.live",
    },
    { ctaUrl: input.inviteUrl }
  );
}

export function renderWaitlistRejectionEmail(input: {
  homeUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  return renderStudioEmail(
    DEFAULT_EMAIL_TEMPLATES.waitlist_rejection,
    {
      appUrl: input.homeUrl,
      unsubscribeUrl: input.unsubscribeUrl,
    },
    { ctaUrl: input.homeUrl, unsubscribeUrl: input.unsubscribeUrl }
  );
}

export async function renderPublishedWaitlistRejectionEmail(input: {
  homeUrl: string;
  unsubscribeUrl: string;
}): Promise<RenderedEmail> {
  const tpl = await getPublishedEmailTemplate("waitlist_rejection");
  return renderStudioEmail(
    tpl,
    {
      appUrl: input.homeUrl,
      unsubscribeUrl: input.unsubscribeUrl,
    },
    { ctaUrl: input.homeUrl, unsubscribeUrl: input.unsubscribeUrl }
  );
}

export function renderFounderCampaignEmail(input: {
  subject: string;
  bodyMarkdown: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  return renderStudioEmail(
    {
      ...DEFAULT_EMAIL_TEMPLATES.founder_dispatch,
      subject: input.subject,
      headline: input.subject,
      bodyMarkdown: input.bodyMarkdown,
    },
    {
      appUrl: "https://wakeup.kavi.live",
      unsubscribeUrl: input.unsubscribeUrl,
    },
    { unsubscribeUrl: input.unsubscribeUrl }
  );
}
