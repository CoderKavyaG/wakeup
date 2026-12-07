# Wakeup — Cloudflare Durable Objects Machine Gateway & Release Hardening Runbook

## 1. Architecture & Durable Object Design

Wakeup's Machine Gateway runs on **Cloudflare Workers + SQLite-backed Durable Objects** (`cloudflare-gateway/`), replacing the Railway-hosted Node.js container while preserving the exact Ed25519 device security model and Next.js `/internal/*` contract.

- **Worker Entry (`cloudflare-gateway/src/index.ts`):**
  - `GET /health`, `GET /ready` — unauthenticated health probe (`{ ok: true, runtime: "cloudflare-workers" }`).
  - `GET /ws?deviceId=<id>` — validates `Upgrade: websocket`, enforces per-IP rate limit (30 attempts / 60s), validates `deviceId` (`/^[a-zA-Z0-9_-]{8,64}$/`), and routes deterministically to `env.MACHINE_GATEWAY_DO.idFromName(deviceId)`.
  - `GET /internal/presence`, `POST /internal/command`, `POST /internal/revoke` — requires `x-gateway-secret` verified with constant-time HMAC-SHA256 digest comparison (`constantTimeSecretEquals`), validates content-type and payload bounds, and forwards to the target machine's Durable Object.
- **Durable Object (`cloudflare-gateway/src/do.ts`):**
  - **One Durable Object per `deviceId` (`MachineGatewayDO`):** Eliminates cross-instance routing tables and Redis Pub/Sub.
  - **WebSocket Hibernation API:** Uses `ctx.acceptWebSocket(server, [deviceId])`, `serializeAttachment()` / `deserializeAttachment()`, and `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))`.
  - **State Separation:**
    - *Socket Attachment (survives hibernation):* `nonce`, `issuedAt`, `authenticated`, `deviceId`, `expectedDeviceId`, `capabilities`, `connectedAt`, `lastHeartbeatAt`, `lastDbPresenceSyncAt`, `telemetry`.
    - *DO SQLite Storage (`ctx.storage`):* Active command correlation keys (`cmd:<requestId>` -> `{ deviceId, expiresAt }`) and challenge/liveness alarms (`ctx.storage.setAlarm`).
    - *Neon PostgreSQL (authoritative):* `User`, `LaunchConfig`, `Machine` (`publicKey`, `revokedAt`, `capabilities`), queried via `${WAKEUP_API_URL}/api/machines/internal/verify`.

## 2. WebSocket Protocol & Ed25519 Authentication

1. Companion connects to `wss://<gateway-host>/ws?deviceId=<machineId>` (`wakeup-agent/gateway-client.js`).
2. DO generates a 32-byte random hex `nonce`, sets a 10s `authTimer` alarm, and sends `auth.challenge`.
3. Companion signs `nonce` using its Windows DPAPI-protected Ed25519 private key and sends `auth.response`.
4. DO validates `deviceId === expectedDeviceId`, calls `${WAKEUP_API_URL}/api/machines/internal/verify` (fail-closed on error or `revokedAt`), strictly parses the stored SPKI PEM into 44-byte DER (`parseSpkiPemToDer`), and verifies the signature via `crypto.subtle.verify("Ed25519", ...)`.
5. Capabilities are intersected (`serverCapabilities ∩ clientCapabilities`). Duplicate sockets for the same `deviceId` are closed with `4409`. Nonce is cleared (`""`) to prevent replay.

## 3. Command Lifecycle & Revocation

- **Commands (`POST /internal/command`):** Re-verifies `/api/machines/internal/verify` before every dispatch (fail-closed if revoked or unreachable). Bounded timeout (`1s–30s`, `60s` for `workspace.pickFolder`). Correlates `command.response` strictly by `requestId` + `deviceId`, ignoring expired or duplicate responses.
- **Revocation (`POST /internal/revoke`):** Wakes the target `MachineGatewayDO` even if hibernated, closes all sockets with `4403`, rejects pending commands, clears `ctx.storage`, and reports `offline` presence. Next.js `POST /api/machines/[id]/revoke` fails closed (`502`) if Gateway cannot confirm disconnect.

## 4. Companion Compatibility

- **Updated Client (`wakeup-agent/gateway-client.js`):** Appends `?deviceId=${encodeURIComponent(identity.machineId)}` to the `/ws` connection URL.
- **Canonical URL Defaults Updated:** `wakeup-agent/index.js`, `wakeup-companion/scripts/build-sidecar.mjs`, and `wakeup-companion/src-tauri/src/{lib,sidecar,tray}.rs` now default to `https://wakeup.kavi.live` (sidecar binary rebuilt).
- **Minimum Version / Legacy Behavior:** Companions connecting to `/ws` without `deviceId` receive `400 { error: "missing_device_id", minProtocolVersion: 1 }`. Once the final `workers.dev` / custom Gateway URL is selected during deployment, set `WAKEUP_DEFAULT_GATEWAY_URL` and rebuild the Companion installer.

## 5. Local Development & Testing

```bash
# Cloudflare Gateway unit & Worker+DO integration tests (Vitest + Miniflare)
npm --prefix cloudflare-gateway test

# Local dev server (copy .dev.vars.example -> .dev.vars first)
npm --prefix cloudflare-gateway run dev

# Next.js unit tests (80 tests including media privacy & internal API checks)
npx tsx --test src/lib/__tests__/*.test.ts

# Companion agent tests (21 tests)
node --test wakeup-agent/agent.test.js
```

## 6. Environment Variables & Secrets (Never Commit Values)

- **Cloudflare Worker (`wrangler secret put` / Cloudflare Dashboard):**
  - `WAKEUP_API_URL` = `https://wakeup.kavi.live` (already set in `wrangler.toml [vars]`)
  - `GATEWAY_INTERNAL_SECRET` = 32+ byte random hex (set via `wrangler secret put GATEWAY_INTERNAL_SECRET`)
- **Vercel (Production):**
  - `MACHINE_GATEWAY_URL` = deployed Cloudflare Worker `https://...` URL
  - `GATEWAY_INTERNAL_SECRET` = exact same 32+ byte random hex

## 7. Cost Model (Cloudflare Workers Free vs Paid)

**Measured / Code-Verified Inputs:**
- Control `ws.ping()` every 25s (handled at edge; does not wake hibernated DO).
- JSON `heartbeat` every 30s (`120 messages/hr`).
- *Unverified assumption:* `~50ms` active DO wall-clock per message at 128 MB (`0.125 GB`) and `~50` commands/machine/day (`100` frames).

| Scenario | DO Requests / Day | % of Free 100k/day | Est. Active GB-s / Day | % of Free 13k GB-s/day | Est. Monthly Cost |
| --- | --- | --- | --- | --- | --- |
| 1 machine × 8h/day | ~1,065 | 1.1% | ~6.7 | 0.05% | \$0 (Workers Free) |
| 5 machines × 8h/day | ~5,325 | 5.3% | ~33 | 0.25% | \$0 (Workers Free) |
| 10 machines × 24h/day | ~29,850 | 29.9% | ~187 | 1.4% | \$0 (Workers Free) |
| 50 machines × 24h/day | ~149,000 | **149% (exceeds Free)** | ~931 | 7.2% | **\$5/mo** (Workers Paid: 1M incl. + ~3.5M overage × \$0.15/M ≈ **\$5.52/mo**) |

*Bottleneck:* At 30s JSON heartbeats, ~35 concurrent 24/7 machines hit the 100k/day Free request limit; switching to Workers Paid (\$5/mo) or increasing `HEARTBEAT_INTERVAL_MS` to 180s–300s removes this bottleneck.

## 8. Media Privacy & Admin Access Policy

- **Private Media (`src/lib/mediaStorage.ts`, `src/app/api/projects/[id]/media/[mediaId]/route.ts`):**
  - Local dev uploads write to `.wakeup-uploads/` (outside `public/`, gitignored) with `private://...` internal refs.
  - API responses (`GET`/`POST /api/projects/[id]/media`) sanitize internal `private://`, `/uploads/`, and `.blob.vercel-storage.com/` URLs to `/api/projects/[projectId]/media/[mediaId]`.
  - `/api/projects/[id]/media/[mediaId]` enforces `requireBetaSession()`, project + item ownership, magic-byte validation (blocking SVG/HTML), `Cache-Control: no-store, private`, and `X-Content-Type-Options: nosniff`.
- **Admin Area (`/admin`, `/api/admin/*`):**
  - Server-side `AdminLayout` + `requireAdminSession()` on every `/api/admin/*` endpoint; founder bootstrap restricted to verified Google OAuth `codecraftkavya@gmail.com` (`email_verified === true`); last-admin protection, CSV formula neutralization, and append-only `AdminAuditLog`.

## 9. Deployment & Rollback Procedure (Pending Owner Approval)

1. **External Infrastructure & Secrets:** Deploy `cloudflare-gateway/` (`wrangler deploy`), set `GATEWAY_INTERNAL_SECRET`, create a Private Vercel Blob store (`--access private`), confirm Resend `wakeup.kavi.live` = `Verified` + fresh `RESEND_API_KEY` & `RESEND_WEBHOOK_SECRET`, and configure all Vercel production environment variables.
2. **Gateway Pre-Flight:** Verify `GET https://<worker-url>/health` returns `200 { ok: true }` and `/internal/presence` returns `403` without `x-gateway-secret`.
3. **Neon Backup Checkpoint:** Create a Neon branch/backup checkpoint in Neon Console before running any migration command.
4. **Target Database Safety Check:** Verify your shell `DATABASE_URL` points to the intended production Neon host/database (never a local or wrong DB) without printing credentials (`node -e "const u=new URL(process.env.DATABASE_URL); console.log(u.hostname, u.pathname)"`).
5. **Neon Migration Sequence (BEFORE Git Push):**
   - Confirm `20261203000000_baseline` (24 tables, 253 columns) and `20261203000001_backfill_ai_mode` (`unbackfilledAiModeCount === 0`) postconditions are verified.
   - Mark ONLY those two verified migrations applied:
     - `npx prisma migrate resolve --applied 20261203000000_baseline`
     - `npx prisma migrate resolve --applied 20261203000001_backfill_ai_mode`
   - Do **NOT** resolve `20261204000001_security_and_multitenant_integrity`.
   - Run `npx prisma migrate deploy` to execute `20261204000001_security_and_multitenant_integrity` AND `20261206111101_private_beta_waitlist_admin`.
   - Run `npx prisma migrate status` and confirm `"Database schema is up to date!"` before pushing.
6. **Push & Auto-Deploy:** Run `git push origin main` so Vercel deploys against the already-migrated Neon schema.
7. **Founder Bootstrap & `PRIVATE_BETA`:** Sign in at `https://wakeup.kavi.live` via verified Google OAuth as `codecraftkavya@gmail.com` and save `LaunchConfig` (`PRIVATE_BETA`, `emergencyPaused=false`) in `/admin`.
8. **Live Integration Verification:**
   - Rebuild Companion installer with final `WAKEUP_DEFAULT_GATEWAY_URL=wss://<worker-url>`, pair via `/pair`, and test command routing, duplicate `4409`, reconnect backoff, and `4403` revocation against `https://wakeup.kavi.live`.
   - Upload a test PNG and verify `/api/projects/[id]/media/[mediaId]` returns `200` for owner, `401` unauthenticated, and direct `*.private.blob.vercel-storage.com` CDN URL is rejected unauthenticated.
   - Only send a controlled test email after explicit owner approval (never send bulk campaigns unapproved).
9. **Rollback:** Deploy `machine-gateway/Dockerfile` to Render Starter (\$7/mo) and update `MACHINE_GATEWAY_URL` in Vercel + Companion `gatewayUrl` without altering DPAPI device identities.

## 10. Release Checklist

| Item | Scope | Status |
| --- | --- | --- |
| Cloudflare Worker + DO implementation & tests | Local | **PASS** (pending final test run verification) |
| Companion `/ws?deviceId=` & `wakeup.kavi.live` defaults + sidecar rebuild | Local | **PASS** |
| Internal `/api/machines/internal/*` validation | Local | **PASS** |
| Private workspace media proxy & `.wakeup-uploads/` isolation | Local | **PASS** |
| Next.js unit tests & TypeScript check | Local | **PASS** |
| Cloudflare `wrangler deploy` & secret provisioning | Production | **BLOCKED** (awaiting owner approval) |
| Vercel env vars, Neon migration & Google OAuth live test | Production | **BLOCKED** (awaiting owner approval) |
