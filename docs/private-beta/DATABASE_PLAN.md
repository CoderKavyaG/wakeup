# Database Plan (Additive Private-Beta Schema)

## 1. Existing User & Data Preservation
- Zero destructive changes. Existing `User`, `Project`, `Task`, `Note`, `Idea`, `Machine`, etc. remain intact.
- New `User` columns default safely:
  - `accessStatus String @default("PENDING")` (`"PENDING" | "ACTIVE" | "SUSPENDED" | "REVOKED"`)
  - `approvedAt DateTime?`
  - `approvedByUserId String?`
  - `revokedAt DateTime?`
  - `accessNote String?`
- Existing users in production automatically default to `accessStatus = "PENDING"` when the migration applies, denying workspace access during `PRIVATE_BETA` without deleting any data.

## 2. New Additive Models
1. **`LaunchConfig`**: Singleton (`id = "global"`), `mode` (`"PRIVATE_BETA" | "OPEN_REGISTRATION" | "PAUSED"`), `emergencyPaused` (`Boolean @default(false)`), `updatedAt`, `updatedByUserId`.
2. **`WaitlistLead`**: `id`, `email` (`@unique`, normalized lowercase), `status` (`"PENDING_VERIFICATION" | "CONFIRMED" | "INVITED" | "ACTIVATED" | "UNSUBSCRIBED" | "BOUNCED" | "COMPLAINED"`), `source`, `utmSource`, `utmMedium`, `utmCampaign`, `referrer`, `marketingConsent` (`Boolean @default(true)`), `tags` (`String[]`), `notes`, `confirmedAt`, `unsubscribedAt`, `bouncedAt`, `complainedAt`, `invitedAt`, `activatedUserId`, `unsubscribeTokenHash` (`@unique`), `createdAt`, `updatedAt`.
3. **`WaitlistVerificationToken`**: `id`, `leadId` (FK cascade), `tokenHash` (`@unique`), `expiresAt`, `consumedAt`, `createdAt`.
4. **`BetaInvitation`**: `id`, `email` (normalized), `tokenHash` (`@unique`), `status` (`"PENDING" | "REDEEMED" | "REVOKED" | "EXPIRED"`), `expiresAt`, `redeemedAt`, `redeemedByUserId`, `revokedAt`, `invitedByUserId`, `leadId`, `note`, `createdAt`.
5. **`EmailCampaign`**: `id`, `subject`, `bodyMarkdown`, `templateKey`, `recipientScope`, `recipientFilter` (`Json?`), `status` (`"DRAFT" | "SENDING" | "SENT" | "PARTIAL_FAILURE"`), `idempotencyKey` (`@unique`), `intendedCount`, `sentCount`, `failedCount`, `createdByUserId`, `sentAt`, `createdAt`.
6. **`EmailRecipient`**: `id`, `campaignId` (FK cascade, optional for transactional emails), `leadId`, `userId`, `email`, `templateKey`, `resendMessageId` (`@unique`), `status` (`"QUEUED" | "SENT" | "DELIVERED" | "BOUNCED" | "COMPLAINED" | "FAILED" | "SUPPRESSED"`), `errorMessage`, `sentAt`, `deliveredAt`, `createdAt`.
7. **`EmailEvent`**: `id`, `resendMessageId`, `recipientId`, `eventType`, `payload` (`Json`), `occurredAt`, `createdAt`.
8. **`AdminAuditLog`**: `id`, `actorUserId`, `actorEmail`, `action`, `targetType`, `targetId`, `summary`, `metadata` (`Json?`), `createdAt` (append-only).

## 3. Migration & Rehearsal Rules
- Create additive local Prisma migrations under `prisma/migrations/`.
- Test on isolated local DB (`wakeup_test` / temporary fresh & `db push` rehearsal DBs).
- Never run migrations against production Neon.
