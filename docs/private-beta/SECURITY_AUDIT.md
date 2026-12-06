# Phase 0 Security Audit

Date: 2026-12-06

## 1. Authentication & Session Lifecycle
- **`src/auth.ts` & `src/auth.config.ts`:** Auth.js v5 (`next-auth@5.0.0-beta.32`) using JWT sessions (`session: { strategy: "jwt" }`).
- **Providers:** Google OAuth (`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`) and `local-test` Credentials provider (strictly gated by `isLocalTestAuthEnabled()` in `src/lib/localTestAuth.ts`: requires `NODE_ENV === "development"`, `VERCEL !== "1"`, `VERCEL_ENV !== "production" | "preview"`, `WAKEUP_ENABLE_LOCAL_TEST_AUTH === "true"`).
- **Provisioning (`src/lib/userProvisioning.ts`):** Normalizes email (`trim().toLowerCase()`), resolves single `prisma.user` row, attaches `user.id` -> `token.userId` -> `session.user.id`.
- **Gap Found (Addressed in Phase 1):** Currently, any Google OAuth user can sign in and immediately receive full workspace access (`/dashboard` and all `/api/*` routes) because `User` has no `accessStatus` gate and API routes only check `session?.user?.id`.

## 2. API Route & Server Action Audit
- **Server Actions:** `0` `"use server"` directives exist in `src/`. All mutations go through `src/app/api/**/route.ts`.
- **API Routes (65 total):**
  - 55+ routes call `auth()` and scope queries by `session.user.id`.
  - Webhook / machine / bridge routes use dedicated secrets (`GATEWAY_INTERNAL_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, `GITHUB_WEBHOOK_SECRET`, `IDE_BRIDGE_TOKEN`, `pollSecret`).
  - `/api/auth/register` returns `410 Gone`.
- **Gap Found (Addressed in Phase 1):**
  1. None of the authenticated API routes check `accessStatus === "ACTIVE"` or `LaunchConfig.mode`.
  2. `/api/machines/internal/verify` checks `revokedAt` and `capabilities` but does **not** verify whether `machine.owner` is currently approved (`ACTIVE`) or paused/revoked!
  3. `/api/capture/telegram` and `/api/ide/bridge` do not check `accessStatus` of the linked user.
  4. `src/middleware.ts` redirects any `isLoggedIn` user on `/` to `/dashboard` — in private beta, unapproved users must still be able to view `/` or see a clean `/beta-access` gate on `/dashboard` without leaking workspace data.

## 3. Caching & Source Maps
- **`Cache-Control`:** Private API routes and `/api/bootstrap` should not be publicly cached (`Cache-Control: no-store, private` on sensitive/beta-gated responses).
- **Source Maps:** `next.config.ts` does not enable `productionBrowserSourceMaps` (defaults to `false`). We will explicitly keep `productionBrowserSourceMaps: false` and set `output: "standalone"`.

## 4. Public Assets & Secrets
- `.env` and `.env.local` are ignored by `.gitignore` and untracked.
- `marketing-qa/` is untracked and excluded from release commits.
- `/dev-preview` returns `notFound()` (404) when `NODE_ENV === "production"`.
- `/dev-test-login` must also remain strictly disabled in production/preview.

## 5. Adversarial Audit Findings & Remediations (2026-12-06)
1. **[Fixed - High] Production Resend Dry-Run:** `src/lib/email/resend.ts` previously returned `ok: true` (`dry_run`) when `RESEND_API_KEY` was missing regardless of `NODE_ENV`. Fixed via `isEmailDryRunAllowed()` so `NODE_ENV === "production"` fails closed (`status: "FAILED"`, `ok: false`).
2. **[Fixed - High] Machine Gateway Active WebSocket Revocation:** `src/app/api/admin/users/[id]/access/route.ts` now calls `gatewayFetch("/internal/revoke")` for all non-revoked machines owned by a user when suspended or revoked, terminating open WebSocket sessions immediately.
3. **[Fixed - High] React Strict Mode Double-Redemption on `/waitlist/verify` & `/invite/[token]`:** Added `useRef` token guards so single-use verification/invitation links are not redeemed twice and shown as expired on Strict Mode remount.
4. **[Fixed - Medium] Pairing Completion Re-Verification:** `src/app/api/machines/pair/complete/route.ts` now calls `assertUserHasBetaAccess(token.ownerUserId)` before completing pairing.
5. **[Fixed - Medium] Private Cache Isolation & CSV Formula Injection:** Added `Cache-Control: no-store, private` to `/api/bootstrap` and `/api/user/me`; neutralized leading `=`, `+`, `-`, `@`, `\t`, `\r` in `/api/admin/waitlist?format=csv`.
6. **[Fixed - Medium] Last Active Admin Protection:** `src/app/api/admin/users/[id]/access/route.ts` blocks revoking or suspending the last remaining active administrator.
7. **[Unverified - Separate Deployment] Live Machine Gateway Deployment:** Code in `machine-gateway/src/server.js` was audited locally; live Railway/Gateway deployment remains unverified until production deployment.
