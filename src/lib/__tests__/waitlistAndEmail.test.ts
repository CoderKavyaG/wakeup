import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  generateSecureToken,
  hashToken,
  isValidWaitlistEmail,
  normalizeWaitlistEmail,
  sanitizeAttribution,
} from "../waitlistTokens";
import {
  renderBetaInvitationEmail,
  renderFounderCampaignEmail,
  renderWaitlistVerificationEmail,
  renderWaitlistWelcomeEmail,
} from "../email/templates";
import { verifyResendWebhookSignature } from "../email/webhookVerify";

test("Waitlist email validation, normalization, and attribution sanitization", () => {
  assert.equal(normalizeWaitlistEmail("  Builder@Example.COM "), "builder@example.com");
  assert.equal(isValidWaitlistEmail("builder@example.com"), true);
  assert.equal(isValidWaitlistEmail("bad-email"), false);
  assert.equal(isValidWaitlistEmail(""), false);

  const attr = sanitizeAttribution({
    source: "  hero ",
    utmSource: "x",
    utmMedium: "social",
    utmCampaign: "launch",
    referrer: "https://x.com/goelsahhab",
  });
  assert.equal(attr.source, "hero");
  assert.equal(attr.utmSource, "x");
  assert.equal(attr.utmMedium, "social");
  assert.equal(attr.utmCampaign, "launch");
});

test("Cryptographic token generation and SHA-256 hashing never match plaintext", () => {
  const t1 = generateSecureToken();
  const t2 = generateSecureToken();
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 32);
  const h1 = hashToken(t1);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, t1);
  assert.equal(hashToken(t1), h1);
});

test("Email templates render required branding, subject, and @goelsahhab link", () => {
  const verify = renderWaitlistVerificationEmail({
    verifyUrl: "https://wakeup.test/waitlist/verify?token=abc",
    unsubscribeUrl: "https://wakeup.test/waitlist/unsubscribe?token=xyz",
  });
  assert.ok(verify.html.includes("does not grant immediate workspace access"));

  const welcome = renderWaitlistWelcomeEmail({
    unsubscribeUrl: "https://wakeup.test/waitlist/unsubscribe?token=xyz",
  });
  assert.equal(welcome.subject, "You're on the Wakeup waitlist.");
  assert.ok(welcome.html.includes("https://x.com/goelsahhab"));
  assert.ok(welcome.text.includes("@goelsahhab"));

  const invite = renderBetaInvitationEmail({
    inviteUrl: "https://wakeup.test/invite/tok123",
    approvedEmail: "tester@gmail.com",
    expiresDays: 7,
  });
  assert.ok(invite.html.includes("tester@gmail.com"));
  assert.ok(invite.html.includes("https://wakeup.test/invite/tok123"));

  const camp = renderFounderCampaignEmail({
    subject: "Wakeup Update",
    bodyMarkdown: "First paragraph.\n\nSecond paragraph.",
    unsubscribeUrl: "https://wakeup.test/waitlist/unsubscribe?token=xyz",
  });
  assert.equal(camp.subject, "Wakeup Update");
  assert.ok(camp.html.includes("First paragraph."));
  assert.ok(camp.html.includes("Unsubscribe"));
});

test("Resend/Svix webhook signature verification accepts valid HMAC and rejects tampered/expired", () => {
  const secretRaw = crypto.randomBytes(24).toString("base64");
  const secret = `whsec_${secretRaw}`;
  const payload = JSON.stringify({ type: "email.delivered", data: { email_id: "re_123" } });
  const svixId = "msg_123";
  const nowSec = Math.floor(Date.now() / 1000);
  const ts = String(nowSec);
  const sig = crypto
    .createHmac("sha256", Buffer.from(secretRaw, "base64"))
    .update(`${svixId}.${ts}.${payload}`, "utf8")
    .digest("base64");

  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId,
      svixTimestamp: ts,
      svixSignature: `v1,${sig}`,
      secret,
      nowMs: nowSec * 1000,
    }),
    true
  );

  assert.equal(
    verifyResendWebhookSignature({
      payload: payload + " ",
      svixId,
      svixTimestamp: ts,
      svixSignature: `v1,${sig}`,
      secret,
      nowMs: nowSec * 1000,
    }),
    false
  );

  assert.equal(
    verifyResendWebhookSignature({
      payload,
      svixId,
      svixTimestamp: String(nowSec - 600),
      svixSignature: `v1,${sig}`,
      secret,
      nowMs: nowSec * 1000,
    }),
    false
  );
});
