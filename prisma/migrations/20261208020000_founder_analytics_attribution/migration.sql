-- AlterTable
ALTER TABLE "SitePageView"
ADD COLUMN "browser" TEXT,
ADD COLUMN "os" TEXT,
ADD COLUMN "visitorId" TEXT,
ADD COLUMN "utmSource" TEXT,
ADD COLUMN "utmMedium" TEXT,
ADD COLUMN "utmCampaign" TEXT,
ADD COLUMN "utmContent" TEXT,
ADD COLUMN "utmTerm" TEXT,
ADD COLUMN "refCode" TEXT,
ADD COLUMN "normalizedSource" TEXT,
ADD COLUMN "channel" TEXT,
ADD COLUMN "isEntry" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AnalyticsVisitor" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "firstTouchSource" TEXT,
    "firstTouchMedium" TEXT,
    "firstTouchCampaign" TEXT,
    "firstTouchContent" TEXT,
    "firstTouchTerm" TEXT,
    "firstTouchRef" TEXT,
    "firstTouchChannel" TEXT,
    "firstReferrerHost" TEXT,
    "firstLandingPath" TEXT,
    "lastTouchSource" TEXT,
    "lastTouchMedium" TEXT,
    "lastTouchCampaign" TEXT,
    "lastTouchContent" TEXT,
    "lastTouchTerm" TEXT,
    "lastTouchRef" TEXT,
    "lastTouchChannel" TEXT,
    "lastReferrerHost" TEXT,
    "lastLandingPath" TEXT,
    "visitCount" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsVisitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsEvent" (
    "id" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "dedupeKey" TEXT,
    "visitorId" TEXT,
    "userId" TEXT,
    "path" TEXT,
    "channel" TEXT,
    "source" TEXT,
    "medium" TEXT,
    "campaign" TEXT,
    "content" TEXT,
    "term" TEXT,
    "referrerHost" TEXT,
    "landingPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignLink" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "destinationUrl" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "medium" TEXT NOT NULL,
    "campaign" TEXT NOT NULL,
    "content" TEXT,
    "term" TEXT,
    "refCode" TEXT,
    "generatedUrl" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SitePageView_visitorId_idx" ON "SitePageView"("visitorId");
CREATE INDEX "SitePageView_normalizedSource_idx" ON "SitePageView"("normalizedSource");
CREATE INDEX "SitePageView_utmCampaign_idx" ON "SitePageView"("utmCampaign");
CREATE INDEX "SitePageView_channel_idx" ON "SitePageView"("channel");

CREATE INDEX "AnalyticsVisitor_firstSeenAt_idx" ON "AnalyticsVisitor"("firstSeenAt");
CREATE INDEX "AnalyticsVisitor_lastSeenAt_idx" ON "AnalyticsVisitor"("lastSeenAt");
CREATE INDEX "AnalyticsVisitor_userId_idx" ON "AnalyticsVisitor"("userId");
CREATE INDEX "AnalyticsVisitor_firstTouchSource_idx" ON "AnalyticsVisitor"("firstTouchSource");
CREATE INDEX "AnalyticsVisitor_lastTouchSource_idx" ON "AnalyticsVisitor"("lastTouchSource");
CREATE INDEX "AnalyticsVisitor_firstTouchCampaign_idx" ON "AnalyticsVisitor"("firstTouchCampaign");
CREATE INDEX "AnalyticsVisitor_lastTouchCampaign_idx" ON "AnalyticsVisitor"("lastTouchCampaign");

CREATE UNIQUE INDEX "AnalyticsEvent_dedupeKey_key" ON "AnalyticsEvent"("dedupeKey");
CREATE INDEX "AnalyticsEvent_eventName_idx" ON "AnalyticsEvent"("eventName");
CREATE INDEX "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt");
CREATE INDEX "AnalyticsEvent_visitorId_idx" ON "AnalyticsEvent"("visitorId");
CREATE INDEX "AnalyticsEvent_userId_idx" ON "AnalyticsEvent"("userId");
CREATE INDEX "AnalyticsEvent_source_idx" ON "AnalyticsEvent"("source");
CREATE INDEX "AnalyticsEvent_campaign_idx" ON "AnalyticsEvent"("campaign");

CREATE INDEX "CampaignLink_source_idx" ON "CampaignLink"("source");
CREATE INDEX "CampaignLink_campaign_idx" ON "CampaignLink"("campaign");
CREATE INDEX "CampaignLink_createdAt_idx" ON "CampaignLink"("createdAt");
