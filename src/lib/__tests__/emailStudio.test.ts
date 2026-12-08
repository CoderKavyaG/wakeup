import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_EMAIL_TEMPLATES,
  renderStudioEmail,
  sanitizeStyleTokens,
  validateTemplateInput,
} from "../email/studioRenderer";
import {
  renderWaitlistVerificationEmail,
  renderWaitlistWelcomeEmail,
  renderBetaInvitationEmail,
  renderWaitlistRejectionEmail,
  renderFounderCampaignEmail,
} from "../email/templates";

test("All 5 editorial email templates use official Wakeup PNG logo and student-founder voice", () => {
  const verify = renderWaitlistVerificationEmail({
    verifyUrl: "https://wakeup.kavi.live/waitlist/verify?token=tok_verify",
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=tok_unsub",
    firstName: "Alex",
  });
  const welcome = renderWaitlistWelcomeEmail({
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=tok_unsub",
    referralUrl: "https://wakeup.kavi.live/?ref=alex123",
    firstName: "Alex",
  });
  const invite = renderBetaInvitationEmail({
    inviteUrl: "https://wakeup.kavi.live/invite/tok_invite",
    approvedEmail: "alex@university.edu",
    expiresDays: 7,
  });
  const reject = renderWaitlistRejectionEmail({
    homeUrl: "https://wakeup.kavi.live/api/waitlist/notice?t=tok",
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=tok_unsub",
  });
  const dispatch = renderFounderCampaignEmail({
    subject: "Building Wakeup in the open",
    bodyMarkdown: "We just shipped local workspace sync.\n\nReply if you want to test it.",
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=tok_unsub",
  });

  // Official PNG logo URLs (never text-only wordmark or broken SVG)
  for (const mail of [verify, welcome, invite, reject, dispatch]) {
    assert.ok(
      mail.html.includes("wakeup-logo-light.png") ||
        mail.html.includes("wakeup-logo-dark.png"),
      "Must reference verified official Wakeup PNG logo"
    );
    assert.ok(mail.html.includes("Kavya"), "Must carry founder signature");
    assert.ok(mail.html.includes("@goelsahhab"), "Must carry @goelsahhab");
    assert.ok(mail.text.length > 40, "Must generate meaningful plain-text version");
    assert.ok(
      !mail.html.includes("WAITLIST") || mail.html.includes("waitlist"),
      "Should not include generic uppercase pill badge"
    );
  }

  // Transactional vs Update unsubscribe separation
  assert.ok(
    !verify.html.includes(">Unsubscribe<"),
    "Transactional verification email should not include marketing unsubscribe link"
  );
  assert.ok(
    !invite.html.includes(">Unsubscribe<"),
    "Transactional beta invite email should not include marketing unsubscribe link"
  );
  assert.ok(welcome.html.includes(">Unsubscribe<"), "Welcome email includes unsubscribe");
  assert.ok(reject.html.includes(">Unsubscribe<"), "Rejection update includes unsubscribe");
  assert.ok(dispatch.html.includes(">Unsubscribe<"), "Founder dispatch includes unsubscribe");

  // Required contextual contents
  assert.ok(verify.html.includes("does not grant immediate workspace access"));
  assert.ok(welcome.html.includes("https://wakeup.kavi.live/?ref=alex123"));
  assert.ok(invite.html.includes("alex@university.edu"));
  assert.equal(dispatch.subject, "Building Wakeup in the open");
});

test("validateTemplateInput accepts allowlisted variables and blocks unknown vars or XSS", () => {
  const valid = validateTemplateInput({
    subject: "Welcome {{firstName}}",
    preheader: "Confirm {{verificationUrl}}",
    greeting: "Hey {{firstName}},",
    headline: "One quick thing",
    bodyMarkdown: "Click {{verificationUrl}} within {{expiryHours}} hours.",
    founderNote: "Built for students.",
    signature: "Kavya",
    ctaLabel: "Verify email",
    footerNote: "Wakeup",
    referralCopy: "Share {{referralUrl}}",
  });
  assert.equal(valid.ok, true);

  const badVar = validateTemplateInput({
    subject: "Hello {{secretAdminToken}}",
    preheader: "Preheader",
    greeting: "Hey,",
    headline: "Headline",
    bodyMarkdown: "Body",
    founderNote: "",
    signature: "Kavya",
    footerNote: "Wakeup",
  });
  assert.equal(badVar.ok, false);

  const badScript = validateTemplateInput({
    subject: "Hello",
    preheader: "Preheader",
    greeting: "Hey,",
    headline: "Headline",
    bodyMarkdown: "Click <script>alert(1)</script>",
    founderNote: "",
    signature: "Kavya",
    footerNote: "Wakeup",
  });
  assert.equal(badScript.ok, false);

  const badJsUrl = validateTemplateInput({
    subject: "Hello",
    preheader: "Preheader",
    greeting: "Hey,",
    headline: "Headline",
    bodyMarkdown: "Click javascript:alert(1)",
    founderNote: "",
    signature: "Kavya",
    footerNote: "Wakeup",
  });
  assert.equal(badJsUrl.ok, false);
});

test("sanitizeStyleTokens enforces bounds and hex colors while darkClientPreview renders dark canvas", () => {
  const tokens = sanitizeStyleTokens({
    accentColor: "not-a-hex",
    backgroundColor: "#F5F5F5",
    surfaceColor: "#FFFFFF",
    textColor: "#111111",
    secondaryTextColor: "#555555",
    fontFamily: "serif",
    buttonStyle: "pill",
    maxWidth: 9999,
    spacing: "airy",
    logoVariant: "dark",
    logoHeight: 200,
    dividerStyle: "short_rule",
  });
  assert.equal(tokens.accentColor, "#0E684E");
  assert.equal(tokens.maxWidth, 580);
  assert.equal(tokens.logoHeight, 24);
  assert.equal(tokens.fontFamily, "serif");
  assert.equal(tokens.buttonStyle, "pill");

  const darkPreview = renderStudioEmail(
    { ...DEFAULT_EMAIL_TEMPLATES.waitlist_welcome, styleTokens: tokens },
    { firstName: "Alex", referralUrl: "https://wakeup.kavi.live/?ref=test" },
    {
      unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=1",
      darkClientPreview: true,
      testModeBanner: true,
    }
  );
  assert.ok(darkPreview.html.includes("wakeup-logo-dark.png"));
  assert.ok(darkPreview.html.includes("TEST PREVIEW SEND"));
});

test("Email Studio API routes enforce requireAdminSession, audit logging, and founder-only test sends", () => {
  const studioRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/email-studio/route.ts"),
    "utf8"
  );
  const previewRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/email-studio/preview/route.ts"),
    "utf8"
  );

  assert.ok(studioRoute.includes("requireAdminSession()"));
  assert.ok(previewRoute.includes("requireAdminSession()"));
  assert.ok(studioRoute.includes("EMAIL_TEMPLATE_PUBLISHED"));
  assert.ok(studioRoute.includes("EMAIL_TEMPLATE_REVERTED"));
  assert.ok(studioRoute.includes("EMAIL_TEMPLATE_TEST_SENT"));
  assert.ok(studioRoute.includes("TEST_SEND"));
  assert.ok(studioRoute.includes("allowedTestRecipient"));
  assert.ok(studioRoute.includes("body.confirm !== true"));
});
