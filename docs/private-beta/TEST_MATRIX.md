# Test Matrix

## 1. Access Control Tests (`src/lib/__tests__/betaAccess.test.ts` + E2E)
- Initial admin (`codecraftkavya@gmail.com`, verified Google) granted `ACTIVE` + `admin`.
- Existing unapproved user denied in `PRIVATE_BETA` (`403`), workspace data preserved.
- New unapproved user denied in `PRIVATE_BETA` (`403`).
- Invitation redemption rejects mismatched Google email.
- Unverified email cannot become admin; JWT `role` / client `isAdmin` tampering ignored.
- `SUSPENDED` and `REVOKED` users denied immediately even with an existing JWT cookie.
- Non-admin blocked from `/admin` and `/api/admin/*` (`403`).
- Machine Gateway `/api/machines/internal/verify` denies revoked/unapproved owners.
- `OPEN_REGISTRATION` allows new verified users while keeping `SUSPENDED`/`REVOKED` blocked.
- `PAUSED` and `emergencyPaused` block non-admin workspace access; missing `LaunchConfig` fails closed.

## 2. Waitlist & Email Tests (`src/lib/__tests__/waitlistAndEmail.test.ts`)
- Valid signup, invalid email rejection, case-insensitive duplicate handling.
- Rate limiting & honeypot/bot abuse protection.
- Token hashing (raw token never stored), expiry, single-use atomic verification, no `User` created on signup.
- Welcome email triggered once on verification; unsubscribe suppresses campaigns.
- Resend adapter mock: success, failure, retry, idempotency key, webhook signature verification, bounce/complaint suppression.

## 3. Regression & E2E
- Existing 9 unit test suites (`59` tests).
- `tests/mobile-companion-acceptance.mjs` (7 viewports, 0 overflow, 0 console errors).
- `tests/cross-device-sync-acceptance.mjs` (dual browser contexts).
- `tests/private-beta-e2e.mjs` (waitlist -> verify -> admin approve/invite -> redeem -> revoke).
- `npx tsc --noEmit`, `npm run build`, `npm audit --omit=dev`, secret scan.
