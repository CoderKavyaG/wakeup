# Production Readiness & Migration Runbook

## 1. Environment Variables Required for Production (Vercel)
- Existing core: `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `NEXT_PUBLIC_APP_URL`, `BLOB_READ_WRITE_TOKEN`, `MACHINE_GATEWAY_URL`, `GATEWAY_INTERNAL_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`.
- New Private Beta / Email:
  - `RESEND_API_KEY` (server-only, unverified in prod)
  - `RESEND_FROM_EMAIL` (testing value confirmed as `hello@wakeup-pi.vercel.app`; domain verification in Resend still required before production email sends)
  - `RESEND_WEBHOOK_SECRET` (Svix webhook signing secret from Resend dashboard, unverified in prod)
  - `INITIAL_ADMIN_EMAIL` (optional override, defaults to `codecraftkavya@gmail.com`)
- Deferred:
  - `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` (Sentry explicitly deferred by owner; existing `sentry.*.config.ts` left untouched)
- Must remain **unset** in Production/Preview: `WAKEUP_ENABLE_LOCAL_TEST_AUTH`.

## 2. Production Neon Migration Runbook
1. Create a Neon backup/branch before any schema change.
2. Run `npx prisma migrate status` (read-only) against production `DATABASE_URL`.
3. Compare live production schema against `20261203000000_baseline` before considering `migrate resolve --applied 20261203000000_baseline`.
4. Run `npx prisma migrate deploy` to apply `20261203000001_backfill_ai_mode`, `20261204000001_security_and_multitenant_integrity`, and the new private-beta migration.
5. Verify `LaunchConfig` (`id = "global"`, `mode = "PRIVATE_BETA"`) and `codecraftkavya@gmail.com` access state.
6. Rollback: restore the pre-migration Neon branch/snapshot if needed.

## 3. Administrator Recovery Path
- The API blocks self-revocation and revoking/suspending the last active administrator (`/api/admin/users/[id]/access`).
- `ensureInitialAdminBootstrap` automatically restores `admin` + `ACTIVE` for `INITIAL_ADMIN_EMAIL` (`codecraftkavya@gmail.com`) on verified Google sign-in unless explicitly suspended/revoked.
- Break-glass operator recovery (if `INITIAL_ADMIN_EMAIL` changed or all admins locked out): execute via authorized Neon SQL console: `UPDATE "User" SET role = 'admin', "accessStatus" = 'ACTIVE', "revokedAt" = NULL WHERE email = '<verified-admin-email>';`.
