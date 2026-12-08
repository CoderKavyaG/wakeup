import { prisma } from "@/lib/prisma";

export type EmailTemplateKey =
  | "waitlist_verification"
  | "waitlist_welcome"
  | "beta_invitation"
  | "waitlist_rejection"
  | "founder_dispatch";

export type EmailFontChoice = "sans" | "serif" | "mono_accent";
export type EmailButtonStyle = "sharp" | "rounded" | "pill" | "text_link";
export type EmailSpacingPreset = "compact" | "editorial" | "airy";
export type EmailDividerStyle = "hairline" | "none" | "short_rule";
export type EmailLogoVariant = "light" | "dark";

export interface EmailStyleTokens {
  accentColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  secondaryTextColor: string;
  fontFamily: EmailFontChoice;
  buttonStyle: EmailButtonStyle;
  maxWidth: number;
  spacing: EmailSpacingPreset;
  logoVariant: EmailLogoVariant;
  logoHeight: number;
  dividerStyle: EmailDividerStyle;
}

export interface EmailTemplateDefinition {
  templateKey: EmailTemplateKey;
  category: "transactional" | "update";
  name: string;
  purpose: string;
  triggerLabel: string;
  subject: string;
  preheader: string;
  greeting: string;
  headline: string;
  bodyMarkdown: string;
  founderNote: string;
  signature: string;
  ctaLabel: string | null;
  footerNote: string;
  socialHandle: string;
  referralCopy: string | null;
  styleTokens: EmailStyleTokens;
}

export const ALLOWED_TEMPLATE_VARIABLES = new Set([
  "firstName",
  "verificationUrl",
  "invitationUrl",
  "referralUrl",
  "appUrl",
  "expiryHours",
  "approvedEmail",
  "expiresDays",
  "unsubscribeUrl",
]);

export const DEFAULT_STYLE_TOKENS: EmailStyleTokens = {
  accentColor: "#0E684E",
  backgroundColor: "#FAFAFA",
  surfaceColor: "#FFFFFF",
  textColor: "#141413",
  secondaryTextColor: "#52524E",
  fontFamily: "sans",
  buttonStyle: "sharp",
  maxWidth: 580,
  spacing: "editorial",
  logoVariant: "light",
  logoHeight: 24,
  dividerStyle: "hairline",
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeStyleTokens(raw: unknown): EmailStyleTokens {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pickColor = (k: keyof EmailStyleTokens, fallback: string) =>
    typeof input[k] === "string" && HEX_COLOR_RE.test((input[k] as string).trim())
      ? (input[k] as string).trim()
      : fallback;

  const fontFamily: EmailFontChoice =
    input.fontFamily === "serif" || input.fontFamily === "mono_accent"
      ? input.fontFamily
      : "sans";
  const buttonStyle: EmailButtonStyle =
    input.buttonStyle === "rounded" ||
    input.buttonStyle === "pill" ||
    input.buttonStyle === "text_link"
      ? input.buttonStyle
      : "sharp";
  const spacing: EmailSpacingPreset =
    input.spacing === "compact" || input.spacing === "airy"
      ? input.spacing
      : "editorial";
  const logoVariant: EmailLogoVariant =
    input.logoVariant === "dark" ? "dark" : "light";
  const dividerStyle: EmailDividerStyle =
    input.dividerStyle === "none" || input.dividerStyle === "short_rule"
      ? input.dividerStyle
      : "hairline";

  const maxWidthRaw = Number(input.maxWidth);
  const maxWidth =
    Number.isFinite(maxWidthRaw) && maxWidthRaw >= 480 && maxWidthRaw <= 680
      ? Math.round(maxWidthRaw)
      : DEFAULT_STYLE_TOKENS.maxWidth;

  const logoHeightRaw = Number(input.logoHeight);
  const logoHeight =
    Number.isFinite(logoHeightRaw) && logoHeightRaw >= 18 && logoHeightRaw <= 38
      ? Math.round(logoHeightRaw)
      : DEFAULT_STYLE_TOKENS.logoHeight;

  return {
    accentColor: pickColor("accentColor", DEFAULT_STYLE_TOKENS.accentColor),
    backgroundColor: pickColor("backgroundColor", DEFAULT_STYLE_TOKENS.backgroundColor),
    surfaceColor: pickColor("surfaceColor", DEFAULT_STYLE_TOKENS.surfaceColor),
    textColor: pickColor("textColor", DEFAULT_STYLE_TOKENS.textColor),
    secondaryTextColor: pickColor(
      "secondaryTextColor",
      DEFAULT_STYLE_TOKENS.secondaryTextColor
    ),
    fontFamily,
    buttonStyle,
    maxWidth,
    spacing,
    logoVariant,
    logoHeight,
    dividerStyle,
  };
}

export const DEFAULT_FOUNDER_VOICE = `I'm a student like you.

I've always hated having multiple things open and still forgetting what I wanted to do. GitHub in one place, tasks in another, notes somewhere else. I wanted one place to bring everything together and keep track of my work.

That's why I started building Wakeup.

I'm keeping it free because I know student budgets are already stretched. I'm trying to give people as much value as I can.

And if there's something you want Wakeup to do, just DM me at @goelsahhab. I'm building this myself, and new features will keep rolling out.`;

export const DEFAULT_EMAIL_TEMPLATES: Record<EmailTemplateKey, EmailTemplateDefinition> = {
  waitlist_verification: {
    templateKey: "waitlist_verification",
    category: "transactional",
    name: "Waitlist Verification",
    purpose: "Verify email ownership before adding request to the confirmed waitlist",
    triggerLabel: "POST /api/waitlist",
    subject: "One quick thing before you're on the Wakeup list",
    preheader: "Confirm this email belongs to you (link expires in {{expiryHours}} hours).",
    greeting: "Hey,",
    headline: "Confirm your email address",
    bodyMarkdown: `Thanks for checking out Wakeup.

Before I add your request to the verified waitlist, I just need to make sure this email belongs to you.

This link stays valid for {{expiryHours}} hours. Verifying confirms your waitlist request — it does not grant immediate workspace access.`,
    founderNote: DEFAULT_FOUNDER_VOICE,
    signature: "Kavya\nBuilding Wakeup",
    ctaLabel: "Verify my email",
    footerNote: "Wakeup · Developer OS",
    socialHandle: "@goelsahhab",
    referralCopy: null,
    styleTokens: { ...DEFAULT_STYLE_TOKENS },
  },
  waitlist_welcome: {
    templateKey: "waitlist_welcome",
    category: "update",
    name: "Waitlist Confirmation",
    purpose: "Confirm waitlist spot after email verification and share optional referral link",
    triggerLabel: "POST /api/waitlist/verify",
    subject: "You're on the Wakeup list.",
    preheader: "Your email is verified and your Wakeup waitlist request is confirmed.",
    greeting: "Hey,",
    headline: "You're on the Wakeup list.",
    bodyMarkdown: `You're in. Your email is verified and your waitlist request is confirmed.

I'm reviewing requests in batches while I keep building and improving Wakeup.

I'll email you when your access status changes. You don't need to keep checking.`,
    founderNote:
      "I'm building Wakeup to replace the five tabs every student developer keeps open at once — GitHub, scattered tasks, terminal notes, and local project folders. Free for students, built in the open. If there's something you want it to do, DM me at @goelsahhab.",
    signature: "Kavya\nBuilding Wakeup",
    ctaLabel: null,
    footerNote: "Wakeup · Developer OS",
    socialHandle: "@goelsahhab",
    referralCopy:
      "If you know another builder or student who'd find this useful, here's your personal link: {{referralUrl}}",
    styleTokens: { ...DEFAULT_STYLE_TOKENS },
  },
  beta_invitation: {
    templateKey: "beta_invitation",
    category: "transactional",
    name: "Approval & Beta Invite",
    purpose: "Notify approved user and provide direct single-use workspace access link",
    triggerLabel: "Admin Waitlist Approve / Create Invite",
    subject: "You're in. Welcome to Wakeup.",
    preheader: "Your Wakeup beta access is approved for {{approvedEmail}}.",
    greeting: "Hey,",
    headline: "You're in. Welcome to Wakeup.",
    bodyMarkdown: `Your beta request is approved for {{approvedEmail}}.

Open the link below and sign in with your matching Google account to enter your workspace. This single-use invitation link stays valid for {{expiresDays}} days.`,
    founderNote:
      "Use Wakeup for real coursework or side projects, break things, and tell me honestly what gets in your way. Reply or DM me at @goelsahhab anytime.",
    signature: "Kavya\nBuilding Wakeup",
    ctaLabel: "Open Wakeup",
    footerNote: "Wakeup Private Beta · Approved email: {{approvedEmail}}",
    socialHandle: "@goelsahhab",
    referralCopy: null,
    styleTokens: { ...DEFAULT_STYLE_TOKENS },
  },
  waitlist_rejection: {
    templateKey: "waitlist_rejection",
    category: "update",
    name: "Waitlist Batch Update (Rejection)",
    purpose: "Respectfully notify applicant when current beta batch capacity is full",
    triggerLabel: "Admin Waitlist Reject",
    subject: "An update on your Wakeup request",
    preheader: "An honest note about this beta batch.",
    greeting: "Hey,",
    headline: "An update on your Wakeup request",
    bodyMarkdown: `Thanks for raising your hand for Wakeup.

Right now I'm keeping the beta group small so I can fix rough edges and support every early user myself. Because of current beta capacity, I'm not able to open workspace access for this batch.

Your request isn't forgotten — you can keep following the build at wakeup.kavi.live or @goelsahhab.`,
    founderNote:
      "I appreciate you taking the time to check out what I'm building. As capacity opens up, I'll share updates openly.",
    signature: "Kavya\nBuilding Wakeup",
    ctaLabel: "Visit Wakeup",
    footerNote: "Wakeup · Developer OS",
    socialHandle: "@goelsahhab",
    referralCopy: null,
    styleTokens: { ...DEFAULT_STYLE_TOKENS },
  },
  founder_dispatch: {
    templateKey: "founder_dispatch",
    category: "update",
    name: "Founder Dispatch",
    purpose: "Direct product updates sent by Kavya to verified waitlist subscribers",
    triggerLabel: "Admin Email Center / Campaign",
    subject: "Quick update from Wakeup",
    preheader: "What shipped this week.",
    greeting: "Hey,",
    headline: "Quick update from Wakeup",
    bodyMarkdown: `Sharing a quick update on what I shipped this week while building Wakeup.

Reply or DM @goelsahhab if there's something you want Wakeup to handle better.`,
    founderNote:
      "I'm building this myself and keeping it free for students. Thanks for being here early.",
    signature: "Kavya\nBuilding Wakeup",
    ctaLabel: null,
    footerNote: "Wakeup Updates",
    socialHandle: "@goelsahhab",
    referralCopy: null,
    styleTokens: { ...DEFAULT_STYLE_TOKENS },
  },
};

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function extractTemplateVariables(text: string): string[] {
  const matches = text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || [];
  return Array.from(
    new Set(matches.map((m) => m.slice(2, -2).trim()).filter(Boolean))
  );
}

export function validateTemplateInput(input: {
  subject: string;
  preheader: string;
  greeting: string;
  headline: string;
  bodyMarkdown: string;
  founderNote: string;
  signature: string;
  ctaLabel?: string | null;
  footerNote: string;
  referralCopy?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const fields = [
    input.subject,
    input.preheader,
    input.greeting,
    input.headline,
    input.bodyMarkdown,
    input.founderNote,
    input.signature,
    input.ctaLabel || "",
    input.footerNote,
    input.referralCopy || "",
  ];

  for (const field of fields) {
    if (/<\s*script/i.test(field) || /javascript:/i.test(field) || /on\w+\s*=/i.test(field)) {
      return {
        ok: false,
        error: "HTML scripts, event handlers, or javascript: URLs are not allowed.",
      };
    }
    const vars = extractTemplateVariables(field);
    for (const v of vars) {
      if (!ALLOWED_TEMPLATE_VARIABLES.has(v)) {
        return {
          ok: false,
          error: `Unsupported template variable "{{${v}}}". Allowed: ${Array.from(
            ALLOWED_TEMPLATE_VARIABLES
          )
            .map((x) => `{{${x}}}`)
            .join(", ")}`,
        };
      }
    }
  }

  if (!input.subject.trim() || !input.headline.trim() || !input.bodyMarkdown.trim()) {
    return { ok: false, error: "Subject, headline, and body are required." };
  }

  return { ok: true };
}

export function interpolateVariables(
  raw: string,
  vars: Record<string, string | number | null | undefined>
): string {
  return raw.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
    if (!ALLOWED_TEMPLATE_VARIABLES.has(key)) return "";
    const val = vars[key];
    if (val === null || val === undefined) return "";
    return String(val);
  });
}

export function getLogoAssetUrl(variant: EmailLogoVariant): string {
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    "https://wakeup.kavi.live";
  const clean = base.replace(/\/+$/, "");
  const file = variant === "dark" ? "wakeup-logo-dark.png" : "wakeup-logo-light.png";
  if (clean.startsWith("http://localhost") || clean.startsWith("http://127.0.0.1")) {
    return `https://wakeup.kavi.live/images/${file}`;
  }
  return `${clean}/images/${file}`;
}

function getFontStack(choice: EmailFontChoice): string {
  if (choice === "serif") {
    return "Georgia, 'Times New Roman', Times, serif";
  }
  if (choice === "mono_accent") {
    return "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  }
  return "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
}

function renderParagraphsHtml(
  text: string,
  color: string,
  marginBottom = 16
): string {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 ${marginBottom}px;font-size:15.5px;line-height:1.72;color:${color};">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`
    )
    .join("\n");
}

export function renderStudioEmail(
  template: EmailTemplateDefinition,
  vars: Record<string, string | number | null | undefined>,
  options?: {
    ctaUrl?: string | null;
    unsubscribeUrl?: string | null;
    darkClientPreview?: boolean;
    testModeBanner?: boolean;
  }
): { subject: string; html: string; text: string } {
  const tokens = sanitizeStyleTokens(template.styleTokens);
  const darkSim = Boolean(options?.darkClientPreview);

  const bgOuter = darkSim ? "#0A0A0D" : tokens.backgroundColor;
  const bgSurface = darkSim ? "#111116" : tokens.surfaceColor;
  const borderCol = darkSim ? "#26262E" : "#E6E6E2";
  const inkMain = darkSim ? "#F4F4F5" : tokens.textColor;
  const inkSub = darkSim ? "#A1A1AA" : tokens.secondaryTextColor;
  const accent = tokens.accentColor;
  const logoUrl = getLogoAssetUrl(darkSim ? "dark" : tokens.logoVariant);

  const padY =
    tokens.spacing === "compact" ? 24 : tokens.spacing === "airy" ? 44 : 36;
  const padX =
    tokens.spacing === "compact" ? 24 : tokens.spacing === "airy" ? 40 : 34;

  const subject = `${options?.testModeBanner ? "[TEST] " : ""}${interpolateVariables(
    template.subject,
    vars
  )}`;
  const preheader = interpolateVariables(template.preheader, vars);
  const greeting = interpolateVariables(template.greeting, vars);
  const headline = interpolateVariables(template.headline, vars);
  const bodyText = interpolateVariables(template.bodyMarkdown, vars);
  const founderText = interpolateVariables(template.founderNote, vars);
  const signatureText = interpolateVariables(template.signature, vars);
  const footerText = interpolateVariables(template.footerNote, vars);
  const ctaLabel = template.ctaLabel
    ? interpolateVariables(template.ctaLabel, vars)
    : null;
  const referralText =
    template.referralCopy && vars.referralUrl
      ? interpolateVariables(template.referralCopy, vars)
      : null;

  const dividerHtml =
    tokens.dividerStyle === "none"
      ? ""
      : tokens.dividerStyle === "short_rule"
      ? `<div style="width:40px;height:2px;background-color:${accent};margin:24px 0;"></div>`
      : `<div style="height:1px;background-color:${borderCol};margin:24px 0;"></div>`;

  const ctaUrl = options?.ctaUrl || null;
  let ctaHtml = "";
  if (ctaLabel && ctaUrl) {
    if (tokens.buttonStyle === "text_link") {
      ctaHtml = `
        <p style="margin:22px 0;">
          <a href="${escapeHtml(ctaUrl)}" style="font-size:15.5px;font-weight:600;color:${accent};text-decoration:underline;text-underline-offset:4px;">
            ${escapeHtml(ctaLabel)} &rarr;
          </a>
        </p>
      `;
    } else {
      const radius =
        tokens.buttonStyle === "pill"
          ? "999px"
          : tokens.buttonStyle === "rounded"
          ? "8px"
          : "4px";
      const btnBg = darkSim ? accent : accent;
      ctaHtml = `
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 18px;">
          <tr>
            <td style="border-radius:${radius};background-color:${btnBg};">
              <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 24px;font-size:14.5px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:${radius};">
                ${escapeHtml(ctaLabel)} &rarr;
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 8px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;line-height:1.5;color:${inkSub};word-break:break-all;">
          Direct link: <a href="${escapeHtml(ctaUrl)}" style="color:${accent};text-decoration:underline;">${escapeHtml(ctaUrl)}</a>
        </p>
      `;
    }
  }

  const referralHtml = referralText
    ? `<p style="margin:18px 0 0;padding:14px 16px;background-color:${
        darkSim ? "#18181F" : "#F6F7F6"
      };border-left:2px solid ${accent};font-size:14.5px;line-height:1.65;color:${inkMain};">${escapeHtml(
        referralText
      ).replace(
        /(https?:\/\/[^\s<]+)/g,
        `<a href="$1" style="color:${accent};font-weight:600;text-decoration:underline;">$1</a>`
      )}</p>`
    : "";

  const unsubHtml =
    template.category === "update" && options?.unsubscribeUrl
      ? ` &nbsp;&middot;&nbsp; <a href="${escapeHtml(
          options.unsubscribeUrl
        )}" style="color:${inkSub};text-decoration:underline;">Unsubscribe</a>`
      : "";

  const testBannerHtml = options?.testModeBanner
    ? `<div style="margin:0 0 18px;padding:8px 12px;border:1px dashed ${accent};font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;color:${accent};">TEST PREVIEW SEND — No production waitlist state changed.</div>`
    : "";

  const fontStack = getFontStack(tokens.fontFamily);
  const headlineFont =
    tokens.fontFamily === "serif"
      ? "Georgia, 'Times New Roman', Times, serif"
      : fontStack;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="${darkSim ? "dark" : "light dark"}">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${bgOuter};font-family:${fontStack};color:${inkMain};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${bgOuter};padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:${tokens.maxWidth}px;background-color:${bgSurface};border:1px solid ${borderCol};border-radius:10px;overflow:hidden;">
          <tr>
            <td style="padding:${padY}px ${padX}px;">
              ${testBannerHtml}
              <div style="margin:0 0 22px;">
                <a href="https://wakeup.kavi.live/" style="text-decoration:none;display:inline-block;">
                  <img src="${escapeHtml(logoUrl)}" alt="Wakeup" height="${tokens.logoHeight}" style="display:block;height:${tokens.logoHeight}px;width:auto;border:0;" />
                </a>
              </div>
              <div style="height:1px;background-color:${borderCol};margin:0 0 26px;"></div>

              <h1 style="margin:0 0 18px;font-family:${headlineFont};font-size:22px;font-weight:700;line-height:1.3;letter-spacing:-0.02em;color:${inkMain};">
                ${escapeHtml(headline)}
              </h1>

              ${greeting ? `<p style="margin:0 0 14px;font-size:15.5px;line-height:1.72;color:${inkMain};">${escapeHtml(greeting)}</p>` : ""}

              ${renderParagraphsHtml(bodyText, inkMain, 16)}

              ${ctaHtml}
              ${referralHtml}

              ${founderText.trim() ? `${dividerHtml}${renderParagraphsHtml(founderText, inkSub, 14)}` : ""}

              <p style="margin:22px 0 0;font-size:15px;line-height:1.65;color:${inkMain};font-weight:600;">
                ${escapeHtml(signatureText).replace(/\n/g, "<br/>")}
              </p>
              <p style="margin:4px 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;color:${accent};">
                <a href="https://x.com/${escapeHtml(template.socialHandle.replace(/^@/, ""))}" style="color:${accent};text-decoration:none;">${escapeHtml(template.socialHandle)}</a>
              </p>

              <div style="height:1px;background-color:${borderCol};margin:28px 0 16px;"></div>
              <p style="margin:0;font-size:12.5px;line-height:1.6;color:${inkSub};">
                ${escapeHtml(footerText)} &nbsp;&middot;&nbsp; <a href="https://wakeup.kavi.live/" style="color:${inkSub};text-decoration:underline;">wakeup.kavi.live</a>${unsubHtml}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts = [
    headline,
    "",
    greeting,
    "",
    bodyText,
    ctaLabel && ctaUrl ? `\n${ctaLabel}: ${ctaUrl}` : "",
    referralText ? `\n${referralText}` : "",
    founderText ? `\n---\n${founderText}` : "",
    `\n${signatureText}\n${template.socialHandle}`,
    template.category === "update" && options?.unsubscribeUrl
      ? `\nUnsubscribe: ${options.unsubscribeUrl}`
      : "",
  ].filter(Boolean);

  return {
    subject,
    html,
    text: textParts.join("\n"),
  };
}

export async function getPublishedEmailTemplate(
  templateKey: EmailTemplateKey
): Promise<EmailTemplateDefinition> {
  const fallback = DEFAULT_EMAIL_TEMPLATES[templateKey];
  try {
    const row = await prisma.emailTemplateVersion.findFirst({
      where: { templateKey, status: "PUBLISHED" },
      orderBy: { version: "desc" },
    });
    if (!row) return fallback;
    return {
      templateKey,
      category: fallback.category,
      name: row.name || fallback.name,
      purpose: row.purpose || fallback.purpose,
      triggerLabel: row.triggerLabel || fallback.triggerLabel,
      subject: row.subject,
      preheader: row.preheader,
      greeting: row.greeting,
      headline: row.headline,
      bodyMarkdown: row.bodyMarkdown,
      founderNote: row.founderNote,
      signature: row.signature,
      ctaLabel: row.ctaLabel,
      footerNote: row.footerNote,
      socialHandle: row.socialHandle,
      referralCopy: row.referralCopy,
      styleTokens: sanitizeStyleTokens(row.styleTokens),
    };
  } catch {
    return fallback;
  }
}
