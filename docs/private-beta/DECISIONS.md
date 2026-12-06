# Architecture Decisions & Owner Sign-Off Items

## Engineering Decisions
1. **Access Model:** `LaunchConfig` (`PRIVATE_BETA` | `OPEN_REGISTRATION` | `PAUSED` + `emergencyPaused`) + `User.accessStatus` (`PENDING` | `ACTIVE` | `SUSPENDED` | `REVOKED`) + `User.role` (`user` | `admin`). Missing `LaunchConfig` fails closed.
2. **Initial Admin Bootstrap:** `codecraftkavya@gmail.com` normalized via `INITIAL_ADMIN_EMAIL` allowlist (`src/lib/betaAccess.ts`), requiring verified Google OAuth identity (`email_verified === true` on Google provider).
3. **Waitlist Separation:** `WaitlistLead` is completely separate from `User`; joining waitlist never creates a workspace account.
4. **Email Provider:** Resend via server-only `RESEND_API_KEY`, with clean dry-run/mock fallback in local tests when no key is configured.
5. **Analytics:** PostHog deferred per Phase 9 (`ANALYTICS_ROADMAP.md`); first-party operational metrics only.

## Confirmed Owner Decisions (2026-12-06)
1. **[Confirmed] Resend Testing Sender Identity:** `hello@wakeup-pi.vercel.app` (testing value only; may change later; domain verification in Resend production remains unverified and not assumed).
2. **[Confirmed] Sentry:** **DEFER** — do not configure or enable additional Sentry functionality; existing `sentry.{client,edge,server}.config.ts` remain untouched (passive until `SENTRY_DSN` is supplied).
3. **[Confirmed] Privacy Contact:** Creator's X account `@goelsahhab` (`https://x.com/goelsahhab`), already established in `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, and `src/components/marketing/ClosingAndFooter.tsx`.
