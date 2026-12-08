"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { filterAnalyticsEvent } from "@/lib/analyticsPrivacy";

const VISITOR_STORAGE_KEY = "wakeup_vid";
const SESSION_ENTRY_KEY = "wakeup_session_started";

export function getOrCreateClientVisitorId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replace(/-/g, "")
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(VISITOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return null;
  }
}

export function trackClientFunnelEvent(
  eventName:
    | "pricing_or_product_interest"
    | "waitlist_cta_clicked"
    | "signup_started"
    | "referral_link_copied"
    | "social_share_clicked",
  dedupeScope?: string,
  extra?: { sharePlatform?: "x" | "linkedin" }
) {
  if (typeof window === "undefined") return;
  try {
    const pathname = window.location.pathname || "/";
    const allowed = filterAnalyticsEvent({
      type: "pageview",
      url: `https://wakeup.local${pathname}`,
    });
    if (!allowed) return;

    const visitorId = getOrCreateClientVisitorId();
    const scopeKey = dedupeScope ? `wakeup_evt_${eventName}_${dedupeScope}` : null;
    if (scopeKey && window.sessionStorage.getItem(scopeKey)) {
      return;
    }
    if (scopeKey) {
      window.sessionStorage.setItem(scopeKey, "1");
    }

    const dedupeKey =
      visitorId && scopeKey
        ? `${eventName}:${visitorId}:${new Date().toISOString().slice(0, 10)}`
        : undefined;

    fetch("/api/analytics/collect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: pathname,
        search: window.location.search || "",
        referrer: document.referrer || "",
        visitorId,
        eventName,
        dedupeKey,
        ...(extra?.sharePlatform ? { sharePlatform: extra.sharePlatform } : {}),
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking telemetry
  }
}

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

    const visitorId = getOrCreateClientVisitorId();
    let isEntry = false;
    try {
      if (!window.sessionStorage.getItem(SESSION_ENTRY_KEY)) {
        window.sessionStorage.setItem(SESSION_ENTRY_KEY, "1");
        isEntry = true;
      }
    } catch {
      // Ignore storage errors
    }

    const payload = JSON.stringify({
      path: pathname,
      search: typeof window !== "undefined" ? window.location.search || "" : "",
      referrer: typeof document !== "undefined" ? document.referrer || "" : "",
      visitorId,
      isEntry,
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
