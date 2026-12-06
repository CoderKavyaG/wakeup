# Route Access Matrix (Exhaustive Inventory)

Audited: 2026-12-06

## Route Inventory Reconciliation
- `origin/main`: **61** `route.ts` files
- `HEAD` (22 local commits): **65** `route.ts` files (+4: `capture/telegram/link`, `projects/[id]/enrich`, `projects/preview-metadata`, `urls/favicon`)
- Working tree (with Private Beta): **78** `route.ts` files (+13: 8 `/api/admin/*`, 3 `/api/waitlist*`, `/api/invites/redeem`, `/api/webhooks/resend`)
- Total HTTP method handlers: **118**

## Exhaustive API Route Matrix (78 Route Files, 118 HTTP Handlers)

| Path | Methods | Access | Auth | Beta | Admin | Tenant | Rate Limit | Public Exception | Helper Used | Regression Test |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/api/admin/campaigns` | GET, POST | Protected | Yes | Yes | Yes | Yes | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/invitations/[id]` | PATCH | Protected | Yes | Yes | Yes | Yes | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/invitations` | GET, POST | Protected | Yes | Yes | Yes | Yes | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/launch` | GET, PATCH | Protected | Yes | Yes | Yes | Yes | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/overview` | GET | Protected | Yes | Yes | Yes | N/A | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/users/[id]/access` | PATCH | Protected | Yes | Yes | Yes | Yes | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/users` | GET | Protected | Yes | Yes | Yes | N/A | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/admin/waitlist` | GET, PATCH | Protected | Yes | Yes | Yes | N/A | Middleware/No | - | `requireAdminSession()` | betaAccess.test.ts + private-beta-e2e.mjs |
| `/api/ai/classify-note` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/auth/[...nextauth]` |  | Public | No | No | No | N/A | Middleware/No | Auth.js OAuth/session | `NextAuth handlers` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/auth/github-token` | POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/auth/register` | GET, POST | Public | No | No | No | N/A | Middleware/No | Disabled registration | `Static 410 Gone` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/auth/token` | GET, POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/bootstrap` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/calendar/sync` | GET, POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/capture` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/capture/telegram/link` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/capture/telegram` | POST | Protected | Telegram Secret | Yes (linked) | No | Yes | Yes | Telegram webhook | `timingSafeEqual + assertUserHasBetaAccess` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/cockpit/feedback` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/cockpit` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/github/commits` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/github/import` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/github/issues/create` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/github` | GET | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/github/webhooks` | POST | Protected | GitHub Sig | No | No | Yes | Middleware/No | GitHub webhook | `GitHub HMAC-SHA256` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/ide/bridge` | GET, POST | Protected | IDE Token | Yes (owner) | No | Yes | Middleware/No | Local IDE bridge | `IDE_BRIDGE_TOKEN + assertUserHasBetaAccess` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/ideas` | GET, POST, PATCH, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/intelligence/[id]` | PATCH | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/intelligence` | GET, POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/invites/redeem` | POST | Protected | Yes | No | No | Yes | Middleware/No | Grants beta access | `auth() + email match` | waitlistAndEmail.test.ts + private-beta-e2e.mjs |
| `/api/layouts` | GET, POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/machine/[[...action]]` | GET, POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/machine/restart-agent` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/machine/start-agent` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/machines/[id]/command` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/[id]/revoke` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/internal/presence` | POST | Protected | Gateway Secret | No | No | N/A | Middleware/No | Internal Gateway RPC | `verifyGatewayInternalSecret()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/internal/verify` | GET | Protected | Gateway Secret | Yes (owner) | No | Yes | Middleware/No | Internal Gateway RPC | `verifyGatewayInternalSecret()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/pair/approve` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/pair/complete` | POST | Protected | Pair PollSecret | Yes (owner) | No | Yes | Yes | Companion pairing | `pollSecret + assertUserHasBetaAccess` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/pair/init` | POST | Protected | Pair PollSecret | No | No | N/A | Yes | Companion pairing | `pollSecret` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines/pair/status` | GET | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/machines` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | machineAuth.test.ts + betaAccess.test.ts |
| `/api/memory/search` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/notes` | GET, POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/enrich` | GET, POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/ideas` | GET, POST, PATCH, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/links/[linkId]` | DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/links/ping` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/links` | GET, POST, PATCH, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/media` | GET, POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]` | PATCH | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/tasks/[taskId]` | PATCH, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/tasks/reorder` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/[id]/tasks` | GET, POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/generate-context` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/health` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/intelligence` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/preview-metadata` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/reorder` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects` | GET, POST, PATCH, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/projects/sync` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/search` | POST | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/social/commit-summary` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/social/drafts` | GET, POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/social/generate` | POST | Protected | Yes | Yes | No | Yes | Yes | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/system/scan` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/system/timeline` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/tasks` | GET, POST, PATCH, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/urls/favicon` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/urls/meta` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/urls` | GET, POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/user/me` | GET | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/vercel` | GET, POST, DELETE | Protected | Yes | Yes | No | Yes | Middleware/No | - | `requireBetaSession()` | betaAccess.test.ts + mobileExperience.test.ts |
| `/api/waitlist` | POST | Public | No | No | No | Yes | Yes | Public waitlist | `Token/Validation` | waitlistAndEmail.test.ts + private-beta-e2e.mjs |
| `/api/waitlist/unsubscribe` | POST | Public | No | No | No | N/A | Middleware/No | Public waitlist | `Token/Validation` | waitlistAndEmail.test.ts + private-beta-e2e.mjs |
| `/api/waitlist/verify` | POST | Public | No | No | No | Yes | Yes | Public waitlist | `Token/Validation` | waitlistAndEmail.test.ts + private-beta-e2e.mjs |
| `/api/webhooks/resend` | POST | Protected | Svix HMAC | No | No | Yes | Middleware/No | Resend webhook | `verifyResendWebhookSignature()` | waitlistAndEmail.test.ts + private-beta-e2e.mjs |
