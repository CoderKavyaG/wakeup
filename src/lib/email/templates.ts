export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapLayout(title: string, bodyHtml: string, footerHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f7f8f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111315;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:32px;">
        <tr><td>
          <div style="font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#0e684e;margin-bottom:16px;">Wakeup</div>
          ${bodyHtml}
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 16px;" />
          <div style="font-size:12px;line-height:1.6;color:#6b7280;">${footerHtml}</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function renderWaitlistVerificationEmail(input: {
  verifyUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const subject = "Confirm your email for the Wakeup waitlist";
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111315;">Confirm your email address</h1>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#4c4f4a;">
      Thanks for joining the Wakeup private-beta waitlist. Please confirm that you own this email address using the button below.
    </p>
    <p style="margin:0 0 20px;">
      <a href="${escapeHtml(input.verifyUrl)}" style="display:inline-block;background:#111315;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:999px;">
        Confirm email
      </a>
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
      This verification link expires in 24 hours. Confirming your email reserves your place on the waitlist and does not grant immediate workspace access.
    </p>
  `;
  const footerHtml = `If you didn't request this, you can ignore this email or <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#0e684e;">unsubscribe</a>.`;
  const text = `Confirm your email for the Wakeup waitlist\n\nConfirm your address: ${input.verifyUrl}\n\nThis link expires in 24 hours. Confirming your email reserves your place on the waitlist and does not grant immediate workspace access.\n\nUnsubscribe: ${input.unsubscribeUrl}`;
  return { subject, html: wrapLayout(subject, bodyHtml, footerHtml), text };
}

export function renderWaitlistWelcomeEmail(input: {
  unsubscribeUrl: string;
}): RenderedEmail {
  const subject = "You're on the Wakeup waitlist.";
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111315;">You're on the Wakeup waitlist.</h1>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4c4f4a;">
      Wakeup is a calm, human-centred developer operating system combining Projects, Focus, Ideas, and local Windows Machine Control with strict No-AI / BYOK privacy.
    </p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4c4f4a;">
      We are currently in private beta, and invitations are going out gradually so every workspace remains fast and reliable. We'll email you when your invite is ready or when we open wider access.
    </p>
    <div style="margin:20px 0;padding:16px;border-radius:12px;background:#f7f8f7;border:1px solid #e5e7eb;">
      <p style="margin:0;font-size:14px;line-height:1.6;color:#111315;">
        Want to follow the journey while we build Wakeup? Connect with the creator on X at
        <a href="https://x.com/goelsahhab" style="color:#0e684e;font-weight:600;text-decoration:underline;">@goelsahhab</a>.
        You can follow along or send a DM.
      </p>
    </div>
  `;
  const footerHtml = `Wakeup · <a href="https://x.com/goelsahhab" style="color:#0e684e;">@goelsahhab</a> · <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#0e684e;">Unsubscribe</a>`;
  const text = `You're on the Wakeup waitlist.\n\nWakeup is a calm developer operating system combining Projects, Focus, Ideas, and local Machine Control with strict No-AI / BYOK privacy.\n\nWe are currently in private beta, and invitations are going out gradually. We'll email you when your invite is ready.\n\nWant to follow the journey while we build Wakeup? Connect with the creator on X at @goelsahhab (https://x.com/goelsahhab). You can follow along or send a DM.\n\nUnsubscribe: ${input.unsubscribeUrl}`;
  return { subject, html: wrapLayout(subject, bodyHtml, footerHtml), text };
}

export function renderBetaInvitationEmail(input: {
  inviteUrl: string;
  approvedEmail: string;
  expiresDays?: number;
}): RenderedEmail {
  const days = input.expiresDays ?? 7;
  const subject = "You're invited to the Wakeup private beta";
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111315;">Your Wakeup private-beta invite is ready</h1>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4c4f4a;">
      Your account (<strong style="color:#111315;">${escapeHtml(input.approvedEmail)}</strong>) has been approved for private-beta access.
    </p>
    <p style="margin:0 0 20px;">
      <a href="${escapeHtml(input.inviteUrl)}" style="display:inline-block;background:#0e684e;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:999px;">
        Accept beta invitation
      </a>
    </p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
      Sign in with your matching Google account (${escapeHtml(input.approvedEmail)}). This single-use invitation expires in ${days} days.
      Need help? Reach out to <a href="https://x.com/goelsahhab" style="color:#0e684e;">@goelsahhab</a>.
    </p>
  `;
  const footerHtml = `Wakeup Private Beta · Approved email: ${escapeHtml(input.approvedEmail)}`;
  const text = `Your Wakeup private-beta invite is ready.\n\nApproved Google email: ${input.approvedEmail}\nAccept your single-use invitation (expires in ${days} days): ${input.inviteUrl}\n\nSign in with your matching Google account (${input.approvedEmail}). Support: https://x.com/goelsahhab`;
  return { subject, html: wrapLayout(subject, bodyHtml, footerHtml), text };
}

export function renderFounderCampaignEmail(input: {
  subject: string;
  bodyMarkdown: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const paragraphs = input.bodyMarkdown
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4c4f4a;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`
    )
    .join("\n");

  const footerHtml = `Wakeup Updates · <a href="https://x.com/goelsahhab" style="color:#0e684e;">@goelsahhab</a> · <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#0e684e;">Unsubscribe</a>`;
  const text = `${input.subject}\n\n${input.bodyMarkdown}\n\n---\n@goelsahhab (https://x.com/goelsahhab)\nUnsubscribe: ${input.unsubscribeUrl}`;
  return {
    subject: input.subject,
    html: wrapLayout(input.subject, paragraphs, footerHtml),
    text,
  };
}
