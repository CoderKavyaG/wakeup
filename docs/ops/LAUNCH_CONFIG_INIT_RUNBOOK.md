# Production LaunchConfig Initialization Runbook

> **Status:** Reviewed procedure — **NOT YET EXECUTED against production.**  
> **Target Table:** `"LaunchConfig"` in production Neon PostgreSQL (`DATABASE_URL`).

## Purpose

Ensure the canonical global LaunchConfig record (`id = 'global'`, `mode = 'PRIVATE_BETA'`, `emergencyPaused = false`) exists in production Neon without overwriting any existing administrator configuration or emergency pause state.

## Preconditions

1. All P1 remediation changes (`routePolicy.ts`, `betaAccess`, `launchConfig.ts`, `/admin` fixes, and migration `20261208010000_seed_global_launch_config`) are committed, pushed, and deployed cleanly to Vercel.
2. Confirm you are targeting the intended Neon production endpoint (`ep-bitter-star-.../neondb`) and NOT local `127.0.0.1/wakeup_test`.
3. Create a Neon branch/checkpoint backup before mutating production state.

## Procedure A — Preferred (via Prisma Migration + Verification)

1. Verify migration status:
   ```powershell
   npx prisma migrate status
   ```
   Confirm `20261208010000_seed_global_launch_config` is listed as pending (and no unexpected unapplied schema drift exists).

2. Apply the idempotent seed migration (`INSERT ... ON CONFLICT ("id") DO NOTHING`):
   ```powershell
   npx prisma migrate deploy
   ```

3. Verify the persisted row in read-only SQL (do NOT log secrets):
   ```powershell
   $env:LAUNCH_INIT_DB_CONFIRM="<host>/<dbname>"
   node scripts/init-launch-config.mjs --dry-run
   ```
   Confirm `Existing row count: 1` and `mode: "PRIVATE_BETA"`, `emergencyPaused: false` (or existing admin-configured mode if already set).

   > **Audit trail note:** Seeding via `prisma migrate deploy` records the execution in `_prisma_migrations` (Prisma's schema/data migration ledger) rather than `AdminAuditLog`, because it is an infrastructure migration rather than an interactive admin action. Only `scripts/init-launch-config.mjs` and `POST /api/admin/launch` write a `LAUNCH_CONFIG_INITIALIZED` row into `AdminAuditLog`.

## Procedure B — Safe Explicit CLI Initialization (Alternative / Pre-migration)

1. Inspect without writing:
   ```powershell
   $env:LAUNCH_INIT_DB_CONFIRM="<host>/<dbname>"
   node scripts/init-launch-config.mjs --dry-run
   ```
   Verify `Existing row count: 0` (and abort if count > 1).

2. Initialize only if missing:
   ```powershell
   $env:LAUNCH_INIT_DB_CONFIRM="<host>/<dbname>"
   node scripts/init-launch-config.mjs
   ```

3. Verify output shows:
   - `Created new row: true`
   - `Verified persisted row: [{"id":"global","mode":"PRIVATE_BETA","emergencyPaused":false,...}]`
   - An audit log entry `LAUNCH_CONFIG_INITIALIZED` exists in `"AdminAuditLog"`.

## Post-Initialization Verification

1. Sign into `https://wakeup.kavi.live/admin` as founder (`INITIAL_ADMIN_EMAIL`):
   - Top status badge displays `PRIVATE_BETA` (emerald, no `"CONFIG MISSING"` alert).
   - Audit Log tab displays `LAUNCH_CONFIG_INITIALIZED` (if initialized via CLI or Admin UI).
2. Sign into `https://wakeup.kavi.live/` with a separate non-admin `ACTIVE` test Google account:
   - `/dashboard` loads cleanly (does NOT return `403 launch_config_missing`).
3. Sign into `https://wakeup.kavi.live/` with a non-admin `PENDING` Google account:
   - Visiting `/` renders homepage with zero redirect loop.
   - Visiting `/dashboard` or `/beta-access` lands stably on `/beta-access` (`Wakeup is in private beta`).
