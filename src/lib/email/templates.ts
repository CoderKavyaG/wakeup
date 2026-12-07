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

function wrapLayout(
  title: string,
  preheader: string,
  eyebrow: string,
  bodyHtml: string,
  footerHtml: string
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F2F4F3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111315;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F2F4F3;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E2E5E3;border-radius:18px;overflow:hidden;box-shadow:0 8px 30px rgba(11,13,12,0.06);">
          <!-- Branded Obsidian Header -->
          <tr>
            <td style="background-color:#0B0D0C;padding:20px 32px;border-bottom:1px solid #1E2421;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="width:28px;height:28px;background-color:#151917;border:1px solid #2A312D;border-radius:8px;text-align:center;vertical-align:middle;font-size:13px;font-weight:800;color:#FAFBF9;letter-spacing:-0.04em;">
                          W<span style="color:#10B57E;">.</span>
                        </td>
                        <td style="padding-left:10px;font-size:17px;font-weight:700;letter-spacing:-0.03em;color:#FAFBF9;">
                          wakeup
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#132A22;border:1px solid #1D4A3A;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:10px;font-weight:600;letter-spacing:0.1em;text-transform:uppercase;color:#62D9B2;">
                      ${escapeHtml(eyebrow)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:32px 32px 28px;">
              ${bodyHtml}
            </td>
          </tr>

          <!-- Grounded Footer -->
          <tr>
            <td style="background-color:#F8F9F8;border-top:1px solid #EAECEB;padding:18px 32px;">
              <div style="font-size:12px;line-height:1.65;color:#666B67;">
                ${footerHtml}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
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
    <p style="margin:0 0 8px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#0E684E;">
      Step 1 of 1 · Verify address
    </p>
    <h1 style="margin:0 0 14px;font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      Confirm your email address
    </h1>
    <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Thanks for joining the Wakeup private-beta waitlist. Confirm that you own this email address to lock in your spot.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="border-radius:999px;background-color:#0B0D0C;">
          <a href="${escapeHtml(input.verifyUrl)}" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:600;color:#FAFBF9;text-decoration:none;border-radius:999px;">
            Confirm email &rarr;
          </a>
        </td>
      </tr>
    </table>
    <div style="margin:0 0 18px;padding:14px 16px;background-color:#F6F8F7;border:1px solid #E2E8E5;border-left:3px solid #0E684E;border-radius:10px;">
      <p style="margin:0;font-size:13px;line-height:1.6;color:#4C4F4A;">
        <strong style="color:#111315;">24-hour link:</strong> Confirming your email reserves your place on the waitlist and does not grant immediate workspace access.
      </p>
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#7A807B;word-break:break-all;">
      Button not working? Copy this link: <a href="${escapeHtml(input.verifyUrl)}" style="color:#0E684E;text-decoration:underline;">${escapeHtml(input.verifyUrl)}</a>
    </p>
  `;
  const footerHtml = `Wakeup · Personal Developer OS &nbsp;·&nbsp; If you didn't request this, ignore it or <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#0E684E;text-decoration:underline;">unsubscribe</a>.`;
  const text = `Confirm your email for the Wakeup waitlist\n\nConfirm your address: ${input.verifyUrl}\n\nThis link expires in 24 hours. Confirming your email reserves your place on the waitlist and does not grant immediate workspace access.\n\nUnsubscribe: ${input.unsubscribeUrl}`;
  return {
    subject,
    html: wrapLayout(
      subject,
      "Confirm your email to reserve your spot on the Wakeup private-beta waitlist.",
      "WAITLIST",
      bodyHtml,
      footerHtml
    ),
    text,
  };
}

export function renderWaitlistWelcomeEmail(input: {
  unsubscribeUrl: string;
}): RenderedEmail {
  const subject = "You're on the Wakeup waitlist.";
  const bodyHtml = `
    <p style="margin:0 0 8px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#0E684E;">
      Confirmed
    </p>
    <h1 style="margin:0 0 14px;font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      You're on the Wakeup waitlist.
    </h1>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Wakeup is a calm, human-centred developer operating system combining <strong style="color:#111315;">Projects</strong>, <strong style="color:#111315;">Focus</strong>, <strong style="color:#111315;">Ideas</strong>, and local <strong style="color:#111315;">Windows Machine Control</strong> with strict No-AI / BYOK privacy.
    </p>
    <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      We are currently in private beta, and invitations go out in batches so every workspace stays fast and reliable. We'll email you as soon as your invite is ready.
    </p>
    <div style="margin:0 0 6px;padding:16px 18px;border-radius:12px;background-color:#F6F8F7;border:1px solid #E2E8E5;border-left:3px solid #0E684E;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0E684E;">
        Follow the build
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#111315;">
        Want to follow the journey while we build Wakeup? Connect with the creator on X at
        <a href="https://x.com/goelsahhab" style="color:#0E684E;font-weight:600;text-decoration:underline;">@goelsahhab</a>.
        You can follow along or send a DM anytime.
      </p>
    </div>
  `;
  const footerHtml = `Wakeup · Personal Developer OS &nbsp;·&nbsp; <a href="https://x.com/goelsahhab" style="color:#0E684E;text-decoration:underline;">@goelsahhab</a> &nbsp;·&nbsp; <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#666B67;text-decoration:underline;">Unsubscribe</a>`;
  const text = `You're on the Wakeup waitlist.\n\nWakeup is a calm developer operating system combining Projects, Focus, Ideas, and local Machine Control with strict No-AI / BYOK privacy.\n\nWe are currently in private beta, and invitations are going out gradually. We'll email you when your invite is ready.\n\nWant to follow the journey while we build Wakeup? Connect with the creator on X at @goelsahhab (https://x.com/goelsahhab). You can follow along or send a DM.\n\nUnsubscribe: ${input.unsubscribeUrl}`;
  return {
    subject,
    html: wrapLayout(
      subject,
      "Your spot on the Wakeup private-beta waitlist is confirmed.",
      "CONFIRMED",
      bodyHtml,
      footerHtml
    ),
    text,
  };
}

export function renderBetaInvitationEmail(input: {
  inviteUrl: string;
  approvedEmail: string;
  expiresDays?: number;
}): RenderedEmail {
  const days = input.expiresDays ?? 7;
  const subject = "You're invited to the Wakeup private beta";
  const bodyHtml = `
    <p style="margin:0 0 8px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#0E684E;">
      Private Beta Access
    </p>
    <h1 style="margin:0 0 14px;font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      Your Wakeup private-beta invite is ready
    </h1>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Your account has been approved for private-beta access. Accept your single-use invitation below and sign in with your matching Google account.
    </p>
    <div style="margin:0 0 22px;padding:12px 16px;background-color:#F6F8F7;border:1px solid #E2E8E5;border-radius:10px;">
      <span style="display:block;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:10px;text-transform:uppercase;letter-spacing:0.1em;color:#666B67;">Approved Google Account</span>
      <strong style="display:block;margin-top:2px;font-size:14px;color:#111315;">${escapeHtml(input.approvedEmail)}</strong>
    </div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
      <tr>
        <td style="border-radius:999px;background-color:#0E684E;">
          <a href="${escapeHtml(input.inviteUrl)}" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px;">
            Accept beta invitation &rarr;
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#666B67;">
      This single-use invitation expires in <strong style="color:#111315;">${days} days</strong>.
      Need help? Reach out to <a href="https://x.com/goelsahhab" style="color:#0E684E;text-decoration:underline;">@goelsahhab</a>.
    </p>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#7A807B;word-break:break-all;">
      Invite link: <a href="${escapeHtml(input.inviteUrl)}" style="color:#0E684E;text-decoration:underline;">${escapeHtml(input.inviteUrl)}</a>
    </p>
  `;
  const footerHtml = `Wakeup Private Beta &nbsp;·&nbsp; Approved email: ${escapeHtml(input.approvedEmail)}`;
  const text = `Your Wakeup private-beta invite is ready.\n\nApproved Google email: ${input.approvedEmail}\nAccept your single-use invitation (expires in ${days} days): ${input.inviteUrl}\n\nSign in with your matching Google account (${input.approvedEmail}). Support: https://x.com/goelsahhab`;
  return {
    subject,
    html: wrapLayout(
      subject,
      "Your Wakeup private-beta invitation is ready.",
      "BETA INVITE",
      bodyHtml,
      footerHtml
    ),
    text,
  };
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
        `<p style="margin:0 0 15px;font-size:15px;line-height:1.65;color:#3A3D39;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`
    )
    .join("\n");

  const bodyHtml = `
    <p style="margin:0 0 8px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#0E684E;">
      Founder Note
    </p>
    <h1 style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;letter-spacing:-0.02em;color:#111315;">
      ${escapeHtml(input.subject)}
    </h1>
    ${paragraphs}
  `;

  const footerHtml = `Wakeup Updates &nbsp;·&nbsp; <a href="https://x.com/goelsahhab" style="color:#0E684E;text-decoration:underline;">@goelsahhab</a> &nbsp;·&nbsp; <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#666B67;text-decoration:underline;">Unsubscribe</a>`;
  const text = `${input.subject}\n\n${input.bodyMarkdown}\n\n---\n@goelsahhab (https://x.com/goelsahhab)\nUnsubscribe: ${input.unsubscribeUrl}`;
  return {
    subject: input.subject,
    html: wrapLayout(input.subject, input.subject, "DISPATCH", bodyHtml, footerHtml),
    text,
  };
}
