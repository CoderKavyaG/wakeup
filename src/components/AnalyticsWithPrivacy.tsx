"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { filterAnalyticsEvent } from "@/lib/analyticsPrivacy";

export function AnalyticsWithPrivacy() {
  const pathname = usePathname();
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;
    if (lastTrackedRef.current === pathname) return;

    const allowed = filterAnalyticsEvent({
      type: "pageview",
      url: `https://wakeup.local${pathname}`,
    });
    if (!allowed) return;

    lastTrackedRef.current = pathname;

    const payload = JSON.stringify({
      path: pathname,
      referrer: typeof document !== "undefined" ? document.referrer || "" : "",
    });

    fetch("/api/analytics/collect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return <Analytics beforeSend={filterAnalyticsEvent} />;
}
