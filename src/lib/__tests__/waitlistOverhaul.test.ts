import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  renderBetaInvitationEmail,
  renderFounderCampaignEmail,
  renderWaitlistRejectionEmail,
  renderWaitlistVerificationEmail,
  renderWaitlistWelcomeEmail,
} from "@/lib/email/templates";
import {
  buildLinkedInShareUrl,
  buildXShareUrl,
  createLeadSessionCookieValue,
  createNoticeCookieValue,
  generateReferralCode,
  sanitizeReferralCode,
  verifyLeadSessionCookieValue,
  verifyNoticeCookieValue,
} from "@/lib/waitlistSession";

test("1. All 5 Wakeup emails use real wakeup-logo-light.png, light-first layout, and raw @goelsahhab note", () => {
  const verify = renderWaitlistVerificationEmail({
    verifyUrl: "https://wakeup.kavi.live/waitlist/verify?token=abc123",
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=xyz",
  });
  const welcome = renderWaitlistWelcomeEmail({
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=xyz",
    referralUrl: "https://wakeup.kavi.live/?ref=k7m2p9vx",
  });
  const invite = renderBetaInvitationEmail({
    inviteUrl: "https://wakeup.kavi.live/invite/inv123",
    approvedEmail: "builder@example.com",
    expiresDays: 7,
  });
  const reject = renderWaitlistRejectionEmail({
    homeUrl: "https://wakeup.kavi.live/api/waitlist/notice?t=signed",
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=xyz",
  });
  const dispatch = renderFounderCampaignEmail({
    subject: "Building in public",
    bodyMarkdown: "Raw update from the codebase.",
    unsubscribeUrl: "https://wakeup.kavi.live/waitlist/unsubscribe?token=xyz",
  });

  for (const email of [verify, welcome, invite, reject, dispatch]) {
    assert.match(email.html, /wakeup-logo-light\.png/);
    assert.match(email.html, /#F5F3ED/);
    assert.match(email.html, /@goelsahhab/);
    assert.doesNotMatch(email.html, /#0B0D0C;padding:20px 32px/);
  }
  assert.match(welcome.html, /\?ref=k7m2p9vx/);
  assert.doesNotMatch(reject.html, /deleted|permanently blocked|internal note/i);
});

test("2. Signed notice cookies verify valid payloads and reject tampering or expiry", () => {
  const valid = createNoticeCookieValue("verified", "Confirmed");
  const decoded = verifyNoticeCookieValue(valid);
  assert.equal(decoded?.kind, "verified");
  assert.equal(decoded?.message, "Confirmed");

  // Tamper signature
  const [body, sig] = valid.split(".");
  assert.equal(verifyNoticeCookieValue(`${body}.${sig.slice(0, -2)}AA`), null);

  // Expired token
  const expired = createNoticeCookieValue("approved", undefined, -1000);
  assert.equal(verifyNoticeCookieValue(expired), null);

  // Arbitrary junk
  assert.equal(verifyNoticeCookieValue("approved=true"), null);
});

test("3. Signed waitlist lead cookies isolate leadId and reject tampering", () => {
  const tok = createLeadSessionCookieValue("lead_123");
  assert.equal(verifyLeadSessionCookieValue(tok), "lead_123");
  assert.equal(verifyLeadSessionCookieValue(`${tok}x`), null);
});

test("4. Referral codes are URL-safe, random, and sanitized", () => {
  const c1 = generateReferralCode();
  const c2 = generateReferralCode();
  assert.equal(c1.length, 8);
  assert.notEqual(c1, c2);
  assert.equal(sanitizeReferralCode("K7M2P9VX"), "k7m2p9vx");
  assert.equal(sanitizeReferralCode("<script>"), null);
  assert.equal(sanitizeReferralCode("ab"), null);
});

test("5. X and LinkedIn share URLs encode the referral link properly", () => {
  const refUrl = "https://wakeup.kavi.live/?ref=k7m2p9vx";
  const xUrl = buildXShareUrl(refUrl);
  const liUrl = buildLinkedInShareUrl(refUrl);
  assert.ok(xUrl.startsWith("https://x.com/intent/tweet?text="));
  assert.ok(decodeURIComponent(xUrl).includes(refUrl));
  assert.ok(liUrl.startsWith("https://www.linkedin.com/feed/?shareActive=true&text="));
  assert.ok(decodeURIComponent(liUrl).includes(refUrl));
});

test("6. Admin waitlist decision endpoint enforces admin auth and prevents duplicate/invalid transitions", () => {
  const routeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/waitlist/[id]/decision/route.ts"),
    "utf8"
  );
  assert.match(routeSrc, /requireAdminSession\(\)/);
  assert.match(routeSrc, /WAITLIST_APPROVED/);
  assert.match(routeSrc, /WAITLIST_REJECTED/);
  assert.match(routeSrc, /Cannot reject an already approved or activated user/);
  assert.match(routeSrc, /status:\s*409/);
});
