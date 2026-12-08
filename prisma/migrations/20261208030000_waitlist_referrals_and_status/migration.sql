-- AlterTable
ALTER TABLE "WaitlistLead"
ADD COLUMN "referralCode" TEXT,
ADD COLUMN "referredByLeadId" TEXT,
ADD COLUMN "referralCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "approvedAt" TIMESTAMP(3),
ADD COLUMN "rejectedAt" TIMESTAMP(3),
ADD COLUMN "lastEmailError" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistLead_referralCode_key" ON "WaitlistLead"("referralCode");
CREATE INDEX "WaitlistLead_referredByLeadId_idx" ON "WaitlistLead"("referredByLeadId");
