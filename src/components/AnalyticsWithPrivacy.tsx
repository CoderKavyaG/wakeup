"use client";

import { Analytics } from "@vercel/analytics/next";
import { filterAnalyticsEvent } from "@/lib/analyticsPrivacy";

export function AnalyticsWithPrivacy() {
  return <Analytics beforeSend={filterAnalyticsEvent} />;
}
