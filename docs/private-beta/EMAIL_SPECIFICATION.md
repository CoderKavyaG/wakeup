# Email Specification (Resend)

## 1. Provider & Security
- Single provider: **Resend** (`RESEND_API_KEY` server-only env var, `RESEND_FROM_EMAIL` testing identity confirmed as `hello@wakeup-pi.vercel.app` — not yet domain-verified for production, `RESEND_WEBHOOK_SECRET` for Svix signature verification).
- Never expose `RESEND_API_KEY` to client bundles or `NEXT_PUBLIC_*`.
- When `RESEND_API_KEY` is absent in local test/dev environments, the email adapter records dry-run/mocked `EmailRecipient` entries cleanly without claiming real delivery.

## 2. Transactional & Campaign Templates
1. **Waitlist Verification (`waitlist_verification`):**
   - Proves email ownership via single-use hashed token (`/waitlist/verify?token=...`, 24h expiry).
   - Explicitly states joining does not grant immediate workspace access.
2. **Welcome (`waitlist_welcome`):**
   - Subject: `"You're on the Wakeup waitlist."`
   - Explains Wakeup is in private beta with gradual invitations and email updates.
   - Includes exact creator X callout: `"Want to follow the journey while we build Wakeup? Connect with the creator on X at @goelsahhab. You can follow along or send a DM."` (`https://x.com/goelsahhab`).
3. **Beta Invitation (`beta_invitation`):**
   - Unique single-use expiring link (`/invite/<token>`, 7-day expiry).
   - Names approved Google email and instructs user to sign in with that matching Google account.
4. **Public Launch / Founder Campaigns (`launch_announcement`, `founder_campaign`):**
   - Sent only to eligible, confirmed, non-suppressed recipients (`unsubscribedAt IS NULL`, `bouncedAt IS NULL`, `complainedAt IS NULL`, `marketingConsent = true` for marketing campaigns).
   - Includes `List-Unsubscribe` / one-click unsubscribe link (`/waitlist/unsubscribe?token=...`).

## 3. Compliance, Webhooks & Idempotency
- Webhook endpoint `/api/webhooks/resend` verifies Svix signatures (`svix-id`, `svix-timestamp`, `svix-signature`) using `RESEND_WEBHOOK_SECRET`.
- Handles `email.sent`, `email.delivered`, `email.bounced`, `email.complained`, `email.delivery_failed`.
- Bounces & complaints immediately suppress future sends on `WaitlistLead`.
- Campaign sends require an `idempotencyKey` and track per-recipient `EmailRecipient` rows.
