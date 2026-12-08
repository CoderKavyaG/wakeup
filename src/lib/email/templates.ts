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

function getLogoUrl(): string {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    "https://wakeup.kavi.live";
  const clean = base.replace(/\/+$/, "");
  // Always serve PNG from canonical HTTPS origin for Gmail/Outlook compatibility
  if (clean.startsWith("http://localhost") || clean.startsWith("http://127.0.0.1")) {
    return "https://wakeup.kavi.live/images/wakeup-logo-light.png";
  }
  return `${clean}/images/wakeup-logo-light.png`;
}

function renderFounderNote(noteText: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0 0;border-top:1px solid #EAE8E1;">
      <tr>
        <td style="padding-top:20px;">
          <p style="margin:0 0 6px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#0E684E;">
            Note from Kavya (@goelsahhab)
          </p>
          <p style="margin:0;font-size:14px;line-height:1.65;color:#2E312D;">
            ${escapeHtml(noteText)}
          </p>
        </td>
      </tr>
    </table>
  `;
}

function wrapLayout(
  title: string,
  preheader: string,
  eyebrow: string,
  bodyHtml: string,
  footerHtml: string
): string {
  const logoUrl = getLogoUrl();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F3ED;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111315;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F5F3ED;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E5E2D9;border-radius:16px;overflow:hidden;">
          <!-- Light-First Branded Header with Real Wakeup Logo -->
          <tr>
            <td style="background-color:#FCFBF8;padding:24px 32px 20px;border-bottom:1px solid #ECEAE2;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="https://wakeup.kavi.live/" style="text-decoration:none;display:inline-block;">
                      <img src="${escapeHtml(logoUrl)}" alt="Wakeup" height="28" style="display:block;height:28px;width:auto;border:0;" />
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#EEF5F2;border:1px solid #D1E6DD;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0E684E;">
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
            <td style="background-color:#FAF9F5;border-top:1px solid #ECEAE2;padding:18px 32px;">
              <div style="font-size:12px;line-height:1.65;color:#6A6D67;">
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
  const subject = "Verify your email for Wakeup";
  const founderNote =
    "I built Wakeup because my repos lived in GitHub, tasks in random notes, and dev servers in 6 different terminals. I needed one calm place to run my day — built it for myself first, and now opening it to anyone who feels the same mess.";

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:23px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      Verify your email address
    </h1>
    <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      We got your waitlist request. Click below to confirm this is your email — once verified, your spot is locked in for review.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
      <tr>
        <td style="border-radius:999px;background-color:#171916;">
          <a href="${escapeHtml(input.verifyUrl)}" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:600;color:#FCFBF8;text-decoration:none;border-radius:999px;">
            Verify email address &rarr;
          </a>
        </td>
      </tr>
    </table>
    <div style="margin:0 0 18px;padding:13px 16px;background-color:#F7F6F1;border:1px solid #E6E4DC;border-left:3px solid #0E684E;border-radius:10px;">
      <p style="margin:0;font-size:13px;line-height:1.6;color:#4C4F4A;">
        <strong style="color:#111315;">24-hour link:</strong> Verifying confirms your waitlist spot and does not grant immediate workspace access.
      </p>
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#7A7D77;word-break:break-all;">
      Or copy this link: <a href="${escapeHtml(input.verifyUrl)}" style="color:#0E684E;text-decoration:underline;">${escapeHtml(input.verifyUrl)}</a>
    </p>
    ${renderFounderNote(founderNote)}
  `;

  const footerHtml = `Wakeup &middot; Developer OS &nbsp;&middot;&nbsp; <a href="https://wakeup.kavi.live/" style="color:#0E684E;text-decoration:underline;">wakeup.kavi.live</a> &nbsp;&middot;&nbsp; <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#6A6D67;text-decoration:underline;">Unsubscribe</a>`;
  const text = `Verify your email for Wakeup\n\nWe got your waitlist request. Verify your email (link expires in 24 hours): ${input.verifyUrl}\n\nVerifying confirms your waitlist spot — beta access is approved separately.\n\nNote from Kavya (@goelsahhab): ${founderNote}\n\nUnsubscribe: ${input.unsubscribeUrl}`;

  return {
    subject,
    html: wrapLayout(
      subject,
      "Click to verify your email and lock in your Wakeup waitlist spot.",
      "VERIFY EMAIL",
      bodyHtml,
      footerHtml
    ),
    text,
  };
}

export function renderWaitlistWelcomeEmail(input: {
  unsubscribeUrl: string;
  referralUrl?: string | null;
}): RenderedEmail {
  const subject = "You're on the Wakeup waitlist.";
  const founderNote =
    "Honestly, I didn't want another bloated workspace full of AI popups. Wakeup works deterministically first, keeps your projects and local machine in one view, and lets you plug in AI only if you want to. Follow the raw build on X at @goelsahhab — I share everything as it ships.";

  const referralBlock = input.referralUrl
    ? `
      <div style="margin:20px 0 6px;padding:16px 18px;border-radius:12px;background-color:#F7F6F1;border:1px solid #E5E2D9;">
        <p style="margin:0 0 6px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:10px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0E684E;">
          Your referral link
        </p>
        <p style="margin:0 0 10px;font-size:13.5px;line-height:1.55;color:#4C4F4A;">
          Know another builder who needs this? Share your link — every verified signup moves your spot up.
        </p>
        <p style="margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12.5px;word-break:break-all;">
          <a href="${escapeHtml(input.referralUrl)}" style="color:#0E684E;font-weight:600;text-decoration:underline;">${escapeHtml(input.referralUrl)}</a>
        </p>
      </div>
    `
    : "";

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:23px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      You&apos;re on the list.
    </h1>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Your email is verified and your Wakeup waitlist request is confirmed.
    </p>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Beta access is not enabled automatically — we review and approve requests in batches before 2027 starts so every workspace stays fast. When you&apos;re approved, you&apos;ll get one email with direct access.
    </p>
    ${referralBlock}
    ${renderFounderNote(founderNote)}
  `;

  const footerHtml = `Wakeup &middot; Developer OS &nbsp;&middot;&nbsp; <a href="https://x.com/goelsahhab" style="color:#0E684E;text-decoration:underline;">@goelsahhab</a> &nbsp;&middot;&nbsp; <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#6A6D67;text-decoration:underline;">Unsubscribe</a>`;
  const text = `You're on the Wakeup waitlist.\n\nYour email is verified and your request is confirmed for review. Beta access is approved in batches — we'll email you as soon as your spot opens.\n${input.referralUrl ? `\nYour referral link: ${input.referralUrl}\n` : ""}\nNote from Kavya (@goelsahhab): ${founderNote}\n\nUnsubscribe: ${input.unsubscribeUrl}`;

  return {
    subject,
    html: wrapLayout(
      subject,
      "Your email is verified and your Wakeup waitlist spot is confirmed.",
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
  const subject = "You're in — Wakeup private beta is open for you";
  const founderNote =
    "Welcome in. Use Wakeup for your real daily projects, break things, and tell me honestly what slows you down — reply or DM @goelsahhab anytime.";

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:23px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      You&apos;re approved for Wakeup.
    </h1>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Your beta request is approved. Open your single-use link below and sign in with your matching Google account to enter the workspace immediately.
    </p>
    <div style="margin:0 0 22px;padding:12px 16px;background-color:#F7F6F1;border:1px solid #E5E2D9;border-radius:10px;">
      <span style="display:block;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:10px;text-transform:uppercase;letter-spacing:0.1em;color:#6A6D67;">Approved Google Account</span>
      <strong style="display:block;margin-top:2px;font-size:14px;color:#111315;">${escapeHtml(input.approvedEmail)}</strong>
    </div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 22px;">
      <tr>
        <td style="border-radius:999px;background-color:#0E684E;">
          <a href="${escapeHtml(input.inviteUrl)}" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px;">
            Open Wakeup workspace &rarr;
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#6A6D67;">
      Single-use link valid for <strong style="color:#111315;">${days} days</strong>.
    </p>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#7A7D77;word-break:break-all;">
      Direct link: <a href="${escapeHtml(input.inviteUrl)}" style="color:#0E684E;text-decoration:underline;">${escapeHtml(input.inviteUrl)}</a>
    </p>
    ${renderFounderNote(founderNote)}
  `;
  const footerHtml = `Wakeup Private Beta &nbsp;&middot;&nbsp; Approved email: ${escapeHtml(input.approvedEmail)} &nbsp;&middot;&nbsp; <a href="https://wakeup.kavi.live/" style="color:#0E684E;text-decoration:underline;">wakeup.kavi.live</a>`;
  const text = `You're in — Wakeup private beta is open for you.\n\nApproved Google email: ${input.approvedEmail}\nOpen your workspace (valid for ${days} days): ${input.inviteUrl}\n\nNote from Kavya (@goelsahhab): ${founderNote}`;

  return {
    subject,
    html: wrapLayout(
      subject,
      "Your Wakeup beta access has been approved.",
      "APPROVED",
      bodyHtml,
      footerHtml
    ),
    text,
  };
}

export function renderWaitlistRejectionEmail(input: {
  homeUrl: string;
  unsubscribeUrl: string;
}): RenderedEmail {
  const subject = "Update on your Wakeup beta request";
  const founderNote =
    "Keeping it transparent with you: we're keeping the current beta batch small so I can talk to every early user and fix rough edges fast. Your request wasn't lost — as we open wider before 2027, I'd still love to have you try Wakeup.";

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:23px;font-weight:700;line-height:1.25;letter-spacing:-0.025em;color:#111315;">
      Update on your beta request
    </h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4C4F4A;">
      Thanks for requesting early access to Wakeup. We&apos;ve reviewed this batch and aren&apos;t able to offer workspace access right now.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;">
      <tr>
        <td style="border-radius:999px;background-color:#171916;">
          <a href="${escapeHtml(input.homeUrl)}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#FCFBF8;text-decoration:none;border-radius:999px;">
            Visit wakeup.kavi.live &rarr;
          </a>
        </td>
      </tr>
    </table>
    ${renderFounderNote(founderNote)}
  `;
  const footerHtml = `Wakeup &middot; Developer OS &nbsp;&middot;&nbsp; <a href="https://x.com/goelsahhab" style="color:#0E684E;text-decoration:underline;">@goelsahhab</a> &nbsp;&middot;&nbsp; <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#6A6D67;text-decoration:underline;">Unsubscribe</a>`;
  const text = `Update on your Wakeup beta request\n\nThanks for requesting early access to Wakeup. We've reviewed this batch and aren't able to offer workspace access right now.\n\nVisit Wakeup: ${input.homeUrl}\n\nNote from Kavya (@goelsahhab): ${founderNote}\n\nUnsubscribe: ${input.unsubscribeUrl}`;

  return {
    subject,
    html: wrapLayout(
      subject,
      "An update on your Wakeup private-beta request.",
      "UPDATE",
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
      From Kavya (@goelsahhab)
    </p>
    <h1 style="margin:0 0 18px;font-size:22px;font-weight:700;line-height:1.25;letter-spacing:-0.02em;color:#111315;">
      ${escapeHtml(input.subject)}
    </h1>
    ${paragraphs}
  `;

  const footerHtml = `Wakeup Updates &nbsp;&middot;&nbsp; <a href="https://x.com/goelsahhab" style="color:#0E684E;text-decoration:underline;">@goelsahhab</a> &nbsp;&middot;&nbsp; <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#6A6D67;text-decoration:underline;">Unsubscribe</a>`;
  const text = `${input.subject}\n\n${input.bodyMarkdown}\n\n---\n@goelsahhab (https://x.com/goelsahhab)\nUnsubscribe: ${input.unsubscribeUrl}`;
  return {
    subject: input.subject,
    html: wrapLayout(input.subject, input.subject, "FOUNDER NOTE", bodyHtml, footerHtml),
    text,
  };
}
