-- CreateTable
CREATE TABLE "SitePageView" (
    "id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "referrerHost" TEXT,
    "deviceType" TEXT NOT NULL DEFAULT 'desktop',
    "visitorHash" TEXT NOT NULL,
    "country" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SitePageView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SitePageView_createdAt_idx" ON "SitePageView"("createdAt");

-- CreateIndex
CREATE INDEX "SitePageView_path_idx" ON "SitePageView"("path");

-- CreateIndex
CREATE INDEX "SitePageView_visitorHash_idx" ON "SitePageView"("visitorHash");
