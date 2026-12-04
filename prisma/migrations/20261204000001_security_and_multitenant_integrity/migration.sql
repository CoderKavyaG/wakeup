-- Remediation migration:
-- 1. Cryptographic one-time Telegram link tokens (SHA-256 hashed, short TTL, single-use)
-- 2. Per-user SavedTrend uniqueness (replaces accidental global url unique)
-- 3. Per-project Commit uniqueness (prevents cross-tenant commit hijack on shared repos)
-- 4. Task.projectId foreign key + userId/projectId indexes (cleans orphaned projectIds first)

CREATE TABLE "TelegramLinkToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramLinkToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TelegramLinkToken_tokenHash_key" ON "TelegramLinkToken"("tokenHash");
CREATE INDEX "TelegramLinkToken_userId_idx" ON "TelegramLinkToken"("userId");
CREATE INDEX "TelegramLinkToken_expiresAt_idx" ON "TelegramLinkToken"("expiresAt");
ALTER TABLE "TelegramLinkToken" ADD CONSTRAINT "TelegramLinkToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Fix SavedTrend uniqueness from global (url) to composite (userId, url)
DROP INDEX IF EXISTS "SavedTrend_userId_url_key";
CREATE UNIQUE INDEX "SavedTrend_userId_url_key" ON "SavedTrend"("userId", "url");

-- Fix Commit uniqueness from global (sha) to composite (projectId, sha)
DROP INDEX IF EXISTS "Commit_sha_key";
CREATE UNIQUE INDEX "Commit_projectId_sha_key" ON "Commit"("projectId", "sha");
CREATE INDEX "Commit_projectId_idx" ON "Commit"("projectId");

-- Enforce Task.projectId FK safely without failing on historical orphaned references
UPDATE "Task" t
SET "projectId" = NULL
WHERE t."projectId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Project" p WHERE p."id" = t."projectId");

CREATE INDEX "Task_userId_idx" ON "Task"("userId");
CREATE INDEX "Task_projectId_idx" ON "Task"("projectId");
ALTER TABLE "Task" ADD CONSTRAINT "Task_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
