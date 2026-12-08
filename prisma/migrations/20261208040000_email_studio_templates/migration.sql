-- CreateTable
CREATE TABLE "EmailTemplateVersion" (
    "id" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "name" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "triggerLabel" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "preheader" TEXT NOT NULL,
    "greeting" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "bodyMarkdown" TEXT NOT NULL,
    "founderNote" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "ctaLabel" TEXT,
    "footerNote" TEXT NOT NULL,
    "socialHandle" TEXT NOT NULL DEFAULT '@goelsahhab',
    "referralCopy" TEXT,
    "styleTokens" JSONB NOT NULL,
    "updatedByEmail" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailTemplateVersion_templateKey_version_key" ON "EmailTemplateVersion"("templateKey", "version");
CREATE INDEX "EmailTemplateVersion_templateKey_status_idx" ON "EmailTemplateVersion"("templateKey", "status");
CREATE INDEX "EmailTemplateVersion_createdAt_idx" ON "EmailTemplateVersion"("createdAt");
