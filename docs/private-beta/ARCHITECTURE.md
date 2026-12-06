# Private Beta Architecture

## 1. Access Control & Launch Mode

Wakeup separates identity (Google OAuth / `User`), application authorization (`User.accessStatus` + `User.role`), and global launch policy (`LaunchConfig`):

- **`LaunchConfig` (singleton row `id = "global"`):**
  - `mode`: `"PRIVATE_BETA"` (default, fail-closed) | `"OPEN_REGISTRATION"` | `"PAUSED"`
  - `emergencyPaused`: `Boolean` (independent kill switch that blocks workspace access for non-admins even in `OPEN_REGISTRATION`)
  - If `LaunchConfig` is missing or unreadable, access evaluation **fails closed** (treats mode as `PRIVATE_BETA` + denies non-admin workspace access).
- **`User.role`:** `"user"` (default) | `"admin"`
  - Initial bootstrap admin: `codecraftkavya@gmail.com` (verified Google OAuth email).
- **`User.accessStatus`:** `"PENDING"` (default for new & existing unapproved accounts) | `"ACTIVE"` | `"SUSPENDED"` | `"REVOKED"`
  - Existing users prior to migration default to `"PENDING"` (preserving all their workspace records untouched).
  - Initial admin `codecraftkavya@gmail.com` is bootstrapped to `role = "admin"` and `accessStatus = "ACTIVE"` upon verified Google sign-in (and via server-side `INITIAL_ADMIN_EMAIL` allowlist check).

## 2. Server-Side Enforcement Chain

Every protected operation calls centralized DB-backed helpers in `src/lib/betaAccess.ts` (never trusting JWT role/status claims alone):
1. `requireBetaSession()` — validates Auth.js `session.user.id`, loads fresh `User` (`role`, `accessStatus`, `email`) + `LaunchConfig` from PostgreSQL, verifies active access, and returns `401` (unauthenticated) or `403` (`beta_access_required` / `access_suspended` / `access_revoked` / `launch_paused`).
2. `requireAdminSession()` — calls `requireBetaSession()` and additionally enforces `user.role === "admin"`, returning `403` otherwise.
3. `assertUserHasBetaAccess(userId)` — used by Machine Gateway internal verification (`/api/machines/internal/verify`) and token-authenticated integrations (`/api/capture/telegram`, `/api/github/webhooks`, `/api/ide/bridge`) so revoked/unapproved users cannot execute background/machine operations.

## 3. Waitlist & Invitation Separation

- Joining `/waitlist` creates a `WaitlistLead` + hashed `WaitlistVerificationToken` — **never** a `User` row.
- Confirming email sets `WaitlistLead.confirmedAt` and triggers the Welcome email (once, idempotently).
- Admin creates a `BetaInvitation` for a specific normalized email (`tokenHash`, `expiresAt`, `invitedByUserId`).
- Only redeeming a valid invitation (matching the signed-in user's verified Google email) or explicit admin approval transitions `User.accessStatus` to `"ACTIVE"`.

## 4. Email & Audit Infrastructure

- Single provider: **Resend** via `src/lib/email/` (`RESEND_API_KEY` server-only), supporting mock/dry-run mode when key is absent in local tests.
- Every email records `EmailCampaign` / `EmailRecipient` / `EmailEvent` (webhook-verified via Svix/Resend signature) with bounce, complaint, and unsubscribe suppression.
- Append-only `AdminAuditLog` records every admin action, access change, invitation, campaign send, and launch-mode change.
