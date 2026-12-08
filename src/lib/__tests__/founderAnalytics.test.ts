import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildCampaignUrl,
  CAMPAIGN_PRESETS,
  classifyChannel,
  detectDeviceBrowserOs,
  extractExternalReferrerHost,
  mergeVisitorTouch,
  normalizeSource,
  parseAttributionFromInput,
} from "@/lib/analytics/attribution";
import { FUNNEL_EVENTS, sanitizeVisitorId, recordAnalyticsEvent, reconcileVisitorWithUser } from "@/lib/analytics/funnel";
import { prisma } from "@/lib/prisma";
import {
  buildFunnelStages,
  computeDeltaPct,
  computeRatePct,
} from "@/lib/analytics/adminAnalyticsQuery";
import {
  clearVercelAnalyticsCacheForTests,
  fetchVercelWebAnalytics,
  resolveDateWindow,
} from "@/lib/analytics/vercelAnalyticsApi";
import { filterAnalyticsEvent } from "@/lib/analyticsPrivacy";

test("1. UTM parsing extracts all UTM & ref fields and strips emails/control chars", () => {
  const parsed = parseAttributionFromInput({
    path: "/?utm_source=LinkedIn&utm_medium=Social&utm_campaign=Launch_Q4&utm_content=post_1&utm_term=dev_os&ref=founder",
    referrer: "https://lnkd.in/abc123",
    currentOriginHost: "wakeup.kavi.live",
  });
  assert.equal(parsed.utmSource, "LinkedIn");
  assert.equal(parsed.utmMedium, "Social");
  assert.equal(parsed.utmCampaign, "Launch_Q4");
  assert.equal(parsed.utmContent, "post_1");
  assert.equal(parsed.utmTerm, "dev_os");
  assert.equal(parsed.refCode, "founder");
  assert.equal(parsed.normalizedSource, "linkedin");
  assert.equal(parsed.channel, "organic_social");

  const emailInjected = parseAttributionFromInput({
    path: "/?utm_source=user@example.com&utm_campaign=clean_camp",
  });
  assert.equal(emailInjected.utmSource, null);
  assert.equal(emailInjected.utmCampaign, "clean_camp");
});

test("2. Source normalization maps social, search, and shortener domains accurately", () => {
  assert.equal(normalizeSource(null, "t.co"), "x");
  assert.equal(normalizeSource(null, "twitter.com"), "x");
  assert.equal(normalizeSource(null, "lnkd.in"), "linkedin");
  assert.equal(normalizeSource(null, "old.reddit.com"), "reddit");
  assert.equal(normalizeSource(null, "news.ycombinator.com"), "hackernews");
  assert.equal(normalizeSource(null, "youtu.be"), "youtube");
  assert.equal(normalizeSource(null, "l.instagram.com"), "instagram");
  assert.equal(normalizeSource("ph", null), "producthunt");
  assert.equal(normalizeSource(null, null), "direct");
});

test("3. Channel classification distinguishes organic_social, paid_social, search, email, referral, and direct", () => {
  assert.equal(classifyChannel({ normalizedSource: "linkedin", utmMedium: "social", utmCampaign: null, refCode: null, referrerHost: null }), "organic_social");
  assert.equal(classifyChannel({ normalizedSource: "x", utmMedium: "cpc", utmCampaign: null, refCode: null, referrerHost: null }), "paid_social");
  assert.equal(classifyChannel({ normalizedSource: "google", utmMedium: "organic", utmCampaign: null, refCode: null, referrerHost: null }), "organic_search");
  assert.equal(classifyChannel({ normalizedSource: "google", utmMedium: "paid", utmCampaign: null, refCode: null, referrerHost: null }), "paid_search");
  assert.equal(classifyChannel({ normalizedSource: "newsletter", utmMedium: "email", utmCampaign: null, refCode: null, referrerHost: null }), "email_newsletter");
  assert.equal(classifyChannel({ normalizedSource: "referral", utmMedium: null, utmCampaign: null, refCode: null, referrerHost: "dev.to" }), "referral");
  assert.equal(classifyChannel({ normalizedSource: "direct", utmMedium: null, utmCampaign: null, refCode: null, referrerHost: null }), "direct");
});

test("4. First-touch preservation keeps original acquisition source across subsequent visits", () => {
  const firstVisit = parseAttributionFromInput({
    path: "/?utm_source=linkedin&utm_medium=social&utm_campaign=launch_post",
    referrer: "https://www.linkedin.com/feed/",
  });
  const firstTouch = mergeVisitorTouch(null, firstVisit);
  assert.equal(firstTouch.firstTouchSource, "linkedin");
  assert.equal(firstTouch.firstTouchCampaign, "launch_post");
  assert.equal(firstTouch.lastTouchSource, "linkedin");

  const secondVisit = parseAttributionFromInput({
    path: "/?utm_source=reddit&utm_medium=social&utm_campaign=ama_thread",
  });
  const afterSecond = mergeVisitorTouch(firstTouch, secondVisit);
  assert.equal(afterSecond.firstTouchSource, "linkedin");
  assert.equal(afterSecond.firstTouchCampaign, "launch_post");
  assert.equal(afterSecond.lastTouchSource, "reddit");
  assert.equal(afterSecond.lastTouchCampaign, "ama_thread");
});

test("5. Direct return visit does NOT overwrite meaningful last-touch campaign attribution", () => {
  const initial = mergeVisitorTouch(
    null,
    parseAttributionFromInput({
      path: "/?utm_source=x&utm_medium=social&utm_campaign=founder_thread",
    })
  );
  const directReturn = parseAttributionFromInput({ path: "/privacy" });
  const merged = mergeVisitorTouch(initial, directReturn);
  assert.equal(merged.firstTouchSource, "x");
  assert.equal(merged.lastTouchSource, "x");
  assert.equal(merged.lastTouchCampaign, "founder_thread");
});

test("6. Internal navigation & localhost referrers are excluded from external referrer host", () => {
  assert.equal(extractExternalReferrerHost("https://wakeup.kavi.live/privacy"), null);
  assert.equal(extractExternalReferrerHost("http://localhost:3000/"), null);
  assert.equal(
    extractExternalReferrerHost("https://staging.wakeup.example/docs", "staging.wakeup.example:3000"),
    null
  );
  assert.equal(extractExternalReferrerHost("https://www.reddit.com/r/nextjs"), "reddit.com");
});

test("7. Campaign URL generator builds clean URLs for presets and custom UTM fields", () => {
  assert.ok(CAMPAIGN_PRESETS.length >= 6);
  const res = buildCampaignUrl({
    destinationUrl: "https://wakeup.kavi.live/waitlist",
    source: "linkedin",
    medium: "social",
    campaign: "beta_launch",
    content: "post_hero",
    refCode: "kavi",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    const parsed = new URL(res.url);
    assert.equal(parsed.origin, "https://wakeup.kavi.live");
    assert.equal(parsed.pathname, "/waitlist");
    assert.equal(parsed.searchParams.get("utm_source"), "linkedin");
    assert.equal(parsed.searchParams.get("utm_campaign"), "beta_launch");
    assert.equal(parsed.searchParams.get("utm_content"), "post_hero");
    assert.equal(parsed.searchParams.get("ref"), "kavi");
  }
});

test("8. Campaign URL generator rejects javascript:, non-HTTP, and untrusted external origins", () => {
  const jsAttempt = buildCampaignUrl({
    destinationUrl: "javascript:alert(1)",
    source: "x",
    medium: "social",
    campaign: "test",
  });
  assert.equal(jsAttempt.ok, false);

  const externalAttempt = buildCampaignUrl({
    destinationUrl: "https://evil.example.com/phish",
    source: "x",
    medium: "social",
    campaign: "test",
  });
  assert.equal(externalAttempt.ok, false);
});

test("9. Device, browser, and OS detection classifies common user-agents", () => {
  const winChrome = detectDeviceBrowserOs(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
  );
  assert.deepEqual(winChrome, { deviceType: "desktop", browser: "Chrome", os: "Windows" });

  const iphoneSafari = detectDeviceBrowserOs(
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1"
  );
  assert.deepEqual(iphoneSafari, { deviceType: "mobile", browser: "Safari", os: "iOS" });
});

test("10. Visitor ID sanitization rejects invalid or injected strings", () => {
  assert.equal(sanitizeVisitorId("abc123def456ghi789"), "abc123def456ghi789");
  assert.equal(sanitizeVisitorId("short"), null);
  assert.equal(sanitizeVisitorId("bad<script>id123456"), null);
  assert.equal(sanitizeVisitorId(null), null);
});

test("11. 13-stage funnel math computes conversionFromStartPct, stepConversionPct, and dropOffPct", () => {
  const stages = buildFunnelStages({
    [FUNNEL_EVENTS.LANDING_PAGE_VIEW]: 100,
    [FUNNEL_EVENTS.PRODUCT_INTEREST]: 60,
    [FUNNEL_EVENTS.WAITLIST_CTA_CLICKED]: 30,
    [FUNNEL_EVENTS.WAITLIST_SUBMITTED]: 15,
    [FUNNEL_EVENTS.WAITLIST_VERIFIED]: 12,
  });
  assert.equal(stages.length, 13);
  assert.equal(stages[0].count, 100);
  assert.equal(stages[0].conversionFromStartPct, 100);
  assert.equal(stages[1].count, 60);
  assert.equal(stages[1].stepConversionPct, 60);
  assert.equal(stages[1].dropOffPct, 40);
  assert.equal(stages[3].count, 15);
  assert.equal(stages[4].stepConversionPct, 80);
  assert.equal(stages[12].count, 0);
});

test("12. Empty dataset & KPI delta/rate math handle zero denominators safely", () => {
  assert.equal(computeDeltaPct(0, 0), 0);
  assert.equal(computeDeltaPct(5, 0), null);
  assert.equal(computeDeltaPct(15, 10), 50);
  assert.equal(computeDeltaPct(5, 10), -50);
  assert.equal(computeRatePct(3, 0), 0);
  assert.equal(computeRatePct(1, 4), 25);

  const emptyFunnel = buildFunnelStages({});
  assert.equal(emptyFunnel.length, 13);
  assert.ok(emptyFunnel.every((s) => s.count === 0 && s.conversionFromStartPct === 0));
});

test("13. Privacy filtering blocks private, admin, and token-bearing routes", () => {
  assert.ok(filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/" }));
  assert.ok(filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/privacy" }));
  assert.equal(filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/admin" }), null);
  assert.equal(filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/dashboard" }), null);
  assert.equal(filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/invite/secret" }), null);
  assert.equal(filterAnalyticsEvent({ type: "pageview", url: "https://wakeup.kavi.live/waitlist/verify?token=abc" }), null);
});

test("14. Date window resolution computes deterministic ranges and equal-length previous periods", () => {
  const fixedNow = new Date("2026-12-08T15:30:00.000Z");
  const w7 = resolveDateWindow({ range: "7d", now: fixedNow });
  const dur = w7.until.getTime() - w7.since.getTime();
  const prevDur = w7.prevUntil.getTime() - w7.prevSince.getTime();
  assert.equal(Math.round(dur / 86_400_000), 7);
  assert.equal(dur, prevDur);

  const custom = resolveDateWindow({
    range: "custom",
    from: "2026-12-01",
    to: "2026-12-05",
    now: fixedNow,
  });
  assert.equal(custom.since.toISOString().slice(0, 10), "2026-12-01");
  assert.equal(custom.until.toISOString().slice(0, 10), "2026-12-05");
});

test("15. Vercel Web Analytics returns configured:false with required env vars when unconfigured", async () => {
  clearVercelAnalyticsCacheForTests();
  const res = await fetchVercelWebAnalytics({
    since: new Date("2026-12-01T00:00:00.000Z"),
    until: new Date("2026-12-08T00:00:00.000Z"),
    env: {},
  });
  assert.equal(res.configured, false);
  assert.ok(res.requiredEnvVars.includes("VERCEL_ACCESS_TOKEN"));
  assert.ok(res.requiredEnvVars.includes("VERCEL_PROJECT_ID"));
  assert.equal(res.summary, undefined);
});

test("16. Vercel Web Analytics parses count & aggregate responses and serves cached result within TTL", async () => {
  clearVercelAnalyticsCacheForTests();
  let calls = 0;
  const mockFetch: typeof fetch = async (input) => {
    calls += 1;
    const url = String(input);
    if (url.includes("/visits/count")) {
      return new Response(JSON.stringify({ visitors: 420, pageviews: 980 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({ data: [{ key: "/", visitors: 300, pageviews: 500 }] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const params = {
    since: new Date("2026-12-01T00:00:00.000Z"),
    until: new Date("2026-12-08T00:00:00.000Z"),
    fetchImpl: mockFetch,
    env: { VERCEL_ACCESS_TOKEN: "tok", VERCEL_PROJECT_ID: "prj_123" },
  };
  const first = await fetchVercelWebAnalytics(params);
  assert.equal(first.configured, true);
  assert.equal(first.summary?.visitors, 420);
  assert.equal(first.summary?.pageviews, 980);
  assert.equal(first.topPages?.[0].key, "/");
  const callsAfterFirst = calls;

  const second = await fetchVercelWebAnalytics(params);
  assert.equal(second.summary?.visitors, 420);
  assert.equal(second.cached, true);
  assert.equal(calls, callsAfterFirst);
});

test("17. Vercel Web Analytics handles HTTP 429 rate-limit cleanly without throwing", async () => {
  clearVercelAnalyticsCacheForTests();
  const mockFetch: typeof fetch = async () =>
    new Response("Too Many Requests", { status: 429 });

  const res = await fetchVercelWebAnalytics({
    since: new Date("2026-12-01T00:00:00.000Z"),
    until: new Date("2026-12-08T00:00:00.000Z"),
    fetchImpl: mockFetch,
    env: { VERCEL_ACCESS_TOKEN: "tok", VERCEL_PROJECT_ID: "prj_123" },
  });
  assert.equal(res.configured, true);
  assert.equal(res.rateLimited, true);
  assert.ok(res.error);
  assert.equal(res.summary, undefined);
});

test("18. Vercel Web Analytics handles network timeout / AbortError cleanly", async () => {
  clearVercelAnalyticsCacheForTests();
  const mockFetch: typeof fetch = async () => {
    const err = new Error("The operation was aborted");
    err.name = "AbortError";
    throw err;
  };

  const res = await fetchVercelWebAnalytics({
    since: new Date("2026-12-01T00:00:00.000Z"),
    until: new Date("2026-12-08T00:00:00.000Z"),
    fetchImpl: mockFetch,
    env: { VERCEL_ACCESS_TOKEN: "tok", VERCEL_PROJECT_ID: "prj_123" },
  });
  assert.equal(res.configured, true);
  assert.ok(res.error);
  assert.equal(res.summary, undefined);
});

test("19. Admin Analytics API routes enforce requireAdminSession and no-store cache headers", () => {
  const analyticsRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/analytics/route.ts"),
    "utf8"
  );
  const campaignsRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/analytics/campaigns/route.ts"),
    "utf8"
  );
  assert.match(analyticsRoute, /requireAdminSession\(\)/);
  assert.match(analyticsRoute, /no-store, private/);
  assert.match(campaignsRoute, /requireAdminSession\(\)/);
  assert.match(campaignsRoute, /no-store, private/);
});

test("20. First-party analytics collection route enforces rate limiting and privacy boundary", () => {
  const collectRoute = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/analytics/collect/route.ts"),
    "utf8"
  );
  assert.match(collectRoute, /checkDistributedRateLimit/);
  assert.match(collectRoute, /filterAnalyticsEvent/);
  assert.match(collectRoute, /status:\s*429/);
});

test("21. Waitlist & auth analytics instrumentation fails open on DB errors without throwing", async () => {
  const origUpsert = prisma.analyticsEvent.upsert;
  const origUpdateMany = prisma.analyticsVisitor.updateMany;
  try {
    (prisma.analyticsEvent as { upsert: unknown }).upsert = async () => {
      throw new Error("Simulated analytics DB outage");
    };
    (prisma.analyticsVisitor as { updateMany: unknown }).updateMany = async () => {
      throw new Error("Simulated analytics DB outage");
    };

    await assert.doesNotReject(
      recordAnalyticsEvent({
        eventName: FUNNEL_EVENTS.WAITLIST_SUBMITTED,
        dedupeKey: "waitlist_submitted:test-fail-open",
        path: "/waitlist",
      })
    );
    await assert.doesNotReject(
      reconcileVisitorWithUser("valid_visitor_id_1234", "user_123")
    );
  } finally {
    (prisma.analyticsEvent as { upsert: unknown }).upsert = origUpsert;
    (prisma.analyticsVisitor as { updateMany: unknown }).updateMany = origUpdateMany;
  }
});
