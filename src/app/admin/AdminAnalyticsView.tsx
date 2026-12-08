"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Filter,
  Globe,
  Link2,
  Monitor,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  TrendingUp,
} from "lucide-react";

type RangePreset = "today" | "yesterday" | "7d" | "14d" | "30d" | "90d" | "custom";

interface KpiMetric {
  current: number;
  previous: number;
  deltaPct: number | null;
}

interface AnalyticsPayload {
  window: {
    range: string;
    since: string;
    until: string;
    previousSince: string;
    previousUntil: string;
    label: string;
  };
  filters: {
    source: string | null;
    campaign: string | null;
  };
  kpis: {
    visitors: KpiMetric;
    pageviews: KpiMetric;
    newVisitors: KpiMetric;
    returningVisitors: KpiMetric;
    waitlistSubmissions: KpiMetric;
    waitlistVerified: KpiMetric;
    signupsCompleted: KpiMetric;
    betaApproved: KpiMetric;
    activatedUsers: KpiMetric;
    visitorToWaitlistRate: number;
    waitlistVerifyRate: number;
    signupToApprovalRate: number;
    approvalToActivationRate: number;
  };
  acquisition: {
    channels: Array<{
      key: string;
      visitors: number;
      pageviews: number;
      waitlist: number;
      signups: number;
      approved: number;
      activated: number;
      conversionRate: number;
    }>;
    sources: Array<{
      key: string;
      visitors: number;
      pageviews: number;
      waitlist: number;
      signups: number;
      approved: number;
      activated: number;
      conversionRate: number;
    }>;
    mediums: Array<{ key: string; visitors: number; pageviews: number }>;
    referrers: Array<{ key: string; visitors: number; pageviews: number }>;
  };
  socialPlatforms: Array<{
    platform: string;
    label: string;
    visitors: number;
    pageviews: number;
    waitlist: number;
    signups: number;
    approved: number;
    activated: number;
    conversionRate: number;
    campaigns: Array<{
      campaign: string;
      content: string | null;
      visitors: number;
      waitlist: number;
      signups: number;
    }>;
  }>;
  campaigns: Array<{
    campaign: string;
    source: string;
    medium: string;
    content: string | null;
    visitors: number;
    pageviews: number;
    waitlist: number;
    verified: number;
    signups: number;
    approved: number;
    activated: number;
    conversionRate: number;
    trafficOnly: boolean;
  }>;
  pages: {
    topPages: Array<{ path: string; pageviews: number; uniqueVisitors: number }>;
    entryPages: Array<{ path: string; entries: number }>;
    exitPages: Array<{ path: string; exits: number }>;
  };
  geographyAndTech: {
    countries: Array<{ key: string; count: number }>;
    devices: Array<{ key: string; count: number }>;
    browsers: Array<{ key: string; count: number }>;
    oses: Array<{ key: string; count: number }>;
  };
  funnel: Array<{
    stage: string;
    label: string;
    count: number;
    conversionFromStartPct: number;
    stepConversionPct: number;
    dropOffPct: number;
  }>;
  timeSeries: Array<{
    date: string;
    visitors: number;
    pageviews: number;
    waitlist: number;
    signups: number;
    approved: number;
  }>;
  vercel: {
    configured: boolean;
    source: "vercel_web_analytics_api";
    requiredEnvVars: string[];
    error?: string;
    rateLimited?: boolean;
    cached?: boolean;
    summary?: {
      visitors: number;
      pageviews: number;
    };
    topPages?: Array<{ key: string; visitors: number; pageviews: number }>;
    referrers?: Array<{ key: string; visitors: number; pageviews: number }>;
  };
  availableFilters: {
    sources: string[];
    campaigns: string[];
  };
  waitlistBreakdown?: {
    pendingVerification: number;
    confirmedAwaitingReview: number;
    approved: number;
    rejected: number;
    activated: number;
  };
  referrals?: {
    referralVisits: number;
    referralSubmissions: number;
    referralVerified: number;
    referralCopies: number;
    xShareInitiated: number;
    linkedinShareInitiated: number;
    uniqueReferrers: number;
    referralConversionRate: number;
    topReferrers: Array<{
      email: string;
      referralCode: string | null;
      referralCount: number;
      status: string;
    }>;
  };
}

interface CampaignPreset {
  id: string;
  label: string;
  source: string;
  medium: string;
  defaultCampaign: string;
  contentPlaceholder: string;
}

interface SavedCampaignLink {
  id: string;
  label: string;
  destinationUrl: string;
  source: string;
  medium: string;
  campaign: string;
  content: string | null;
  term: string | null;
  refCode: string | null;
  generatedUrl: string;
  createdAt: string;
}

const RANGE_OPTIONS: Array<{ id: RangePreset; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "7d", label: "7d" },
  { id: "14d", label: "14d" },
  { id: "30d", label: "30d" },
  { id: "90d", label: "90d" },
  { id: "custom", label: "Custom" },
];

function DeltaPill({ metric }: { metric: KpiMetric }) {
  if (metric.deltaPct === null) {
    if (metric.current > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-400">
          New
        </span>
      );
    }
    return (
      <span className="font-mono text-[9px] text-white/35">0% vs prev</span>
    );
  }
  const positive = metric.deltaPct > 0;
  const negative = metric.deltaPct < 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
        positive
          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
          : negative
          ? "border-rose-500/25 bg-rose-500/10 text-rose-400"
          : "border-white/10 bg-white/[0.03] text-white/45"
      }`}
    >
      {positive ? (
        <ArrowUpRight className="h-2.5 w-2.5" />
      ) : negative ? (
        <ArrowDownRight className="h-2.5 w-2.5" />
      ) : null}
      {positive ? "+" : ""}
      {metric.deltaPct}%
    </span>
  );
}

export function AdminAnalyticsView() {
  const [range, setRange] = useState<RangePreset>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");
  const [acqTab, setAcqTab] = useState<"channels" | "sources" | "mediums" | "referrers">("channels");
  const [pageTab, setPageTab] = useState<"top" | "entry" | "exit">("top");
  const [selectedPlatform, setSelectedPlatform] = useState<string>("linkedin");

  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Campaign Link Generator state
  const [presets, setPresets] = useState<CampaignPreset[]>([]);
  const [savedLinks, setSavedLinks] = useState<SavedCampaignLink[]>([]);
  const [linkName, setLinkName] = useState("");
  const [destUrl, setDestUrl] = useState("https://wakeup.kavi.live/");
  const [utmSource, setUtmSource] = useState("linkedin");
  const [utmMedium, setUtmMedium] = useState("social");
  const [utmCampaign, setUtmCampaign] = useState("founder_launch");
  const [utmContent, setUtmContent] = useState("");
  const [utmTerm, setUtmTerm] = useState("");
  const [refCode, setRefCode] = useState("");
  const [linkNotes, setLinkNotes] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ range });
      if (range === "custom" && customFrom && customTo) {
        qs.set("from", customFrom);
        qs.set("to", customTo);
      }
      if (sourceFilter) qs.set("source", sourceFilter);
      if (campaignFilter) qs.set("campaign", campaignFilter);

      const res = await fetch(`/api/admin/analytics?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || "Unable to load analytics.");
        return;
      }
      setData(json);
    } catch {
      setError("Network error while loading analytics.");
    } finally {
      setLoading(false);
    }
  }, [range, customFrom, customTo, sourceFilter, campaignFilter]);

  const loadCampaignLinks = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/analytics/campaigns", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = await res.json();
      setPresets(json.presets || []);
      setSavedLinks(json.links || []);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    void loadCampaignLinks();
  }, [loadCampaignLinks]);

  const previewUrl = useMemo(() => {
    try {
      const base =
        destUrl.startsWith("/") && typeof window !== "undefined"
          ? `${window.location.origin}${destUrl}`
          : destUrl.startsWith("http")
          ? destUrl
          : `https://wakeup.kavi.live/${destUrl.replace(/^\/+/, "")}`;
      const u = new URL(base);
      if (utmSource.trim()) u.searchParams.set("utm_source", utmSource.trim());
      if (utmMedium.trim()) u.searchParams.set("utm_medium", utmMedium.trim());
      if (utmCampaign.trim()) u.searchParams.set("utm_campaign", utmCampaign.trim());
      if (utmContent.trim()) u.searchParams.set("utm_content", utmContent.trim());
      if (utmTerm.trim()) u.searchParams.set("utm_term", utmTerm.trim());
      if (refCode.trim()) u.searchParams.set("ref", refCode.trim());
      return u.toString();
    } catch {
      return "";
    }
  }, [destUrl, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, refCode]);

  async function handleCopy(text: string, key: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored
    }
  }

  function applyPreset(preset: CampaignPreset) {
    setUtmSource(preset.source);
    setUtmMedium(preset.medium);
    setUtmCampaign(preset.defaultCampaign);
    setUtmContent(preset.contentPlaceholder);
    if (!linkName.trim()) {
      setLinkName(`${preset.label} — ${preset.defaultCampaign}`);
    }
  }

  async function handleSaveCampaignLink(e: React.FormEvent) {
    e.preventDefault();
    setSavingLink(true);
    setLinkNotice(null);
    try {
      const res = await fetch("/api/admin/analytics/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: linkName.trim() || `${utmSource} / ${utmCampaign}`,
          destinationUrl: destUrl,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent: utmContent || undefined,
          utmTerm: utmTerm || undefined,
          refCode: refCode || undefined,
          notes: linkNotes || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLinkNotice(json?.error || "Failed to save campaign link.");
      } else {
        setLinkNotice("Campaign link saved and audited.");
        setLinkName("");
        setLinkNotes("");
        await loadCampaignLinks();
      }
    } finally {
      setSavingLink(false);
    }
  }

  const maxDailyViews = useMemo(() => {
    if (!data?.timeSeries.length) return 1;
    return Math.max(1, ...data.timeSeries.map((d) => d.pageviews));
  }, [data]);

  const activeSocialDetail = useMemo(() => {
    if (!data?.socialPlatforms.length) return null;
    return (
      data.socialPlatforms.find((p) => p.platform === selectedPlatform) ||
      data.socialPlatforms[0]
    );
  }, [data, selectedPlatform]);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0d0d10] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full border border-white/5 bg-black/40 p-0.5 shadow-inner">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
                  range === opt.id
                    ? "bg-white text-black shadow-sm"
                    : "text-white/50 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {range === "custom" && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="From date"
                className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 font-mono text-[11px] text-white"
              />
              <span className="text-xs text-white/40">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="To date"
                className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 font-mono text-[11px] text-white"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2 py-1">
            <Filter className="h-3 w-3 text-white/40" />
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter by source"
              className="bg-transparent text-xs text-white focus:outline-none"
            >
              <option value="" className="bg-[#0d0d10]">
                All sources
              </option>
              {(data?.availableFilters.sources || []).map((s) => (
                <option key={s} value={s} className="bg-[#0d0d10]">
                  {s}
                </option>
              ))}
            </select>
          </div>

          <select
            value={campaignFilter}
            onChange={(e) => setCampaignFilter(e.target.value)}
            aria-label="Filter by campaign"
            className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
          >
            <option value="" className="bg-[#0d0d10]">
              All campaigns
            </option>
            {(data?.availableFilters.campaigns || []).map((c) => (
              <option key={c} value={c} className="bg-[#0d0d10]">
                {c}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-white/80 hover:bg-white/[0.08] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <>
          {/* Section 1: KPI Overview Cards */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white/75">
                  Executive Growth &amp; Attribution Overview
                </h2>
              </div>
              <span className="font-mono text-[10px] text-white/40">
                Window: {data.window.label} · First-party PostgreSQL telemetry
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Unique Visitors",
                  metric: data.kpis.visitors,
                  sub: `${data.kpis.newVisitors.current} new · ${data.kpis.returningVisitors.current} returning`,
                  accent: "text-white",
                },
                {
                  label: "Pageviews",
                  metric: data.kpis.pageviews,
                  sub: `${data.kpis.visitors.current > 0 ? (data.kpis.pageviews.current / data.kpis.visitors.current).toFixed(1) : "0.0"} views / visitor`,
                  accent: "text-white",
                },
                {
                  label: "Waitlist Leads",
                  metric: data.kpis.waitlistSubmissions,
                  sub: `${data.kpis.visitorToWaitlistRate}% visitor → waitlist · ${data.kpis.waitlistVerified.current} verified (${data.kpis.waitlistVerifyRate}%)`,
                  accent: "text-sky-300",
                },
                {
                  label: "Signups & Approved",
                  metric: data.kpis.signupsCompleted,
                  sub: `${data.kpis.betaApproved.current} approved (${data.kpis.signupToApprovalRate}%) · ${data.kpis.activatedUsers.current} activated (${data.kpis.approvalToActivationRate}%)`,
                  accent: "text-emerald-400",
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">
                      {card.label}
                    </span>
                    <DeltaPill metric={card.metric} />
                  </div>
                  <div className={`mt-2 font-mono text-2xl font-semibold ${card.accent}`}>
                    {card.metric.current.toLocaleString()}
                  </div>
                  <div className="mt-1 text-[11px] text-white/45">{card.sub}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 1B: Waitlist Status Breakdown & Referral Growth */}
          {data.waitlistBreakdown && data.referrals && (
            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                    Waitlist Pipeline Breakdown
                  </h3>
                  <span className="font-mono text-[10px] text-white/40">
                    Current DB state
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {[
                    ["Pending Verify", data.waitlistBreakdown.pendingVerification, "text-white/70"],
                    ["Awaiting Review", data.waitlistBreakdown.confirmedAwaitingReview, "text-sky-300"],
                    ["Approved", data.waitlistBreakdown.approved, "text-emerald-400"],
                    ["Rejected", data.waitlistBreakdown.rejected, "text-rose-300"],
                    ["Activated", data.waitlistBreakdown.activated, "text-emerald-300"],
                  ].map(([lbl, val, cls]) => (
                    <div
                      key={String(lbl)}
                      className="rounded-lg border border-white/[0.05] bg-black/30 p-2.5"
                    >
                      <div className="font-mono text-[9px] uppercase text-white/40">
                        {lbl}
                      </div>
                      <div className={`mt-1 font-mono text-lg font-semibold ${cls}`}>
                        {Number(val).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                    Referrals &amp; Social Share Initiated
                  </h3>
                  <span className="font-mono text-[10px] text-white/40">
                    Click ≠ confirmed post
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs">
                  {[
                    ["Ref Visits", data.referrals.referralVisits],
                    ["Ref Submits", data.referrals.referralSubmissions],
                    ["Ref Verified", data.referrals.referralVerified],
                    ["Copy Clicks", data.referrals.referralCopies],
                    ["X Initiated", data.referrals.xShareInitiated],
                    ["LI Initiated", data.referrals.linkedinShareInitiated],
                  ].map(([lbl, val]) => (
                    <div
                      key={String(lbl)}
                      className="rounded-lg border border-white/[0.05] bg-black/30 p-2"
                    >
                      <div className="font-mono text-[9px] uppercase text-white/40">
                        {lbl}
                      </div>
                      <div className="mt-1 font-mono text-base font-semibold text-white">
                        {Number(val).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
                {data.referrals.topReferrers.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="font-mono text-[9px] uppercase text-white/40">
                      Top Referrers ({data.referrals.referralConversionRate}% visit → verified)
                    </div>
                    {data.referrals.topReferrers.slice(0, 4).map((r) => (
                      <div
                        key={r.email}
                        className="flex items-center justify-between text-[11px] font-mono"
                      >
                        <span className="truncate text-white/80">
                          {r.email} ({r.referralCode || "—"})
                        </span>
                        <span className="text-emerald-400">
                          {r.referralCount} verified
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* Section 2: Daily Time Series + Vercel Web Analytics Status */}
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="lg:col-span-2 rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#7C5CFC]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                    Daily Traffic &amp; Conversions
                  </h3>
                </div>
                <span className="font-mono text-[10px] text-white/40">
                  Bars: Pageviews · Emerald dot: Waitlist + Signups
                </span>
              </div>

              {data.timeSeries.length === 0 ? (
                <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-white/10 bg-black/25 text-xs text-white/40">
                  No first-party traffic recorded in this date window yet.
                </div>
              ) : (
                <div className="flex h-44 items-end gap-1.5 overflow-x-auto pt-4 pb-1">
                  {data.timeSeries.map((day) => {
                    const barHeightPct = Math.max(
                      6,
                      Math.round((day.pageviews / maxDailyViews) * 100)
                    );
                    const conversions = day.waitlist + day.signups;
                    return (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.visitors} visitors, ${day.pageviews} views, ${day.waitlist} waitlist, ${day.signups} signups`}
                        className="group flex min-w-[24px] flex-1 flex-col items-center gap-1.5"
                      >
                        <div className="relative flex h-32 w-full items-end justify-center">
                          <div
                            style={{ height: `${barHeightPct}%` }}
                            className="w-full max-w-[22px] rounded-t bg-[#7C5CFC]/65 transition-all group-hover:bg-[#7C5CFC]"
                          />
                          {conversions > 0 && (
                            <span className="absolute -top-3 rounded-full bg-emerald-500/20 px-1 font-mono text-[9px] text-emerald-300">
                              +{conversions}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[9px] text-white/40">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Vercel Web Analytics Status / Data Card */}
            <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-sky-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                    Vercel Web Analytics
                  </h3>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                    data.vercel.configured && data.vercel.summary
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {data.vercel.configured && data.vercel.summary
                    ? "Connected"
                    : "Not Configured"}
                </span>
              </div>

              {!data.vercel.configured ? (
                <div className="space-y-2 rounded-lg border border-white/[0.06] bg-black/30 p-3 text-xs text-white/60">
                  <p>{data.vercel.error || "Vercel Web Analytics REST API credentials are not configured."}</p>
                  <div className="space-y-1 pt-1">
                    <div className="font-mono text-[10px] uppercase text-white/40">
                      Required Environment Variables
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {data.vercel.requiredEnvVars.map((envVar) => (
                        <code
                          key={envVar}
                          className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-amber-300"
                        >
                          {envVar}
                        </code>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-white/40">
                    First-party attribution, funnel stages, and campaign tracking remain 100% active without Vercel API credentials.
                  </p>
                </div>
              ) : data.vercel.error ? (
                <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-200">
                  Vercel API error: {data.vercel.error}
                </div>
              ) : data.vercel.summary ? (
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-white/[0.06] bg-black/30 p-2.5">
                      <div className="font-mono text-[9px] uppercase text-white/40">
                        Vercel Visits
                      </div>
                      <div className="mt-1 font-mono text-lg font-semibold text-white">
                        {data.vercel.summary.visitors.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-white/[0.06] bg-black/30 p-2.5">
                      <div className="font-mono text-[9px] uppercase text-white/40">
                        Vercel Pageviews
                      </div>
                      <div className="mt-1 font-mono text-lg font-semibold text-white">
                        {data.vercel.summary.pageviews.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  {data.vercel.topPages && data.vercel.topPages.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-mono text-[9px] uppercase text-white/40">
                        Top Vercel Pages
                      </div>
                      {data.vercel.topPages.slice(0, 4).map((p) => (
                        <div
                          key={p.key}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="truncate font-mono text-white/75">
                            {p.key}
                          </span>
                          <span className="font-mono text-white/45">{p.pageviews}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </section>
          </div>

          {/* Section 3: 13-Stage Conversion Funnel */}
          <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                  Full Conversion Funnel (13 Stages)
                </h3>
              </div>
              <span className="font-mono text-[10px] text-white/40">
                Distinct actors per milestone · drop-off calculated step-by-step
              </span>
            </div>

            <div className="space-y-2">
              {data.funnel.map((stage, idx) => (
                <div
                  key={stage.stage}
                  className="grid grid-cols-12 items-center gap-2 rounded-lg border border-white/[0.04] bg-black/25 px-3 py-2 text-xs"
                >
                  <div className="col-span-12 sm:col-span-4 flex items-center gap-2 min-w-0">
                    <span className="w-5 shrink-0 font-mono text-[10px] text-white/35">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="truncate font-medium text-white/85">
                      {stage.label}
                    </span>
                  </div>
                  <div className="col-span-8 sm:col-span-5">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        style={{
                          width: `${Math.max(
                            stage.count > 0 ? 3 : 0,
                            stage.conversionFromStartPct
                          )}%`,
                        }}
                        className="h-full rounded-full bg-gradient-to-r from-[#7C5CFC] to-emerald-400"
                      />
                    </div>
                  </div>
                  <div className="col-span-4 sm:col-span-3 flex items-center justify-end gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-white">
                      {stage.count.toLocaleString()}
                    </span>
                    <span className="text-white/45">
                      ({stage.conversionFromStartPct}%)
                    </span>
                    {idx > 0 && stage.dropOffPct > 0 && (
                      <span className="text-[10px] text-rose-400/80">
                        -{stage.dropOffPct}%
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 4: Social Platform Comparison + Drill-down */}
          <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Share2 className="h-4 w-4 text-sky-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                  Social Platform Comparison &amp; Post Drill-Down
                </h3>
              </div>
              <span className="font-mono text-[10px] text-white/40">
                Select a platform row to inspect campaign &amp; post attribution
              </span>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] font-mono text-[10px] uppercase text-white/40">
                      <th className="py-2 pr-3">Platform</th>
                      <th className="py-2 px-2">Visitors</th>
                      <th className="py-2 px-2">Waitlist</th>
                      <th className="py-2 px-2">Signups</th>
                      <th className="py-2 px-2">Approved</th>
                      <th className="py-2 px-2">Activated</th>
                      <th className="py-2 pl-2 text-right">Conv. Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {data.socialPlatforms.map((plat) => {
                      const active = plat.platform === activeSocialDetail?.platform;
                      return (
                        <tr
                          key={plat.platform}
                          onClick={() => setSelectedPlatform(plat.platform)}
                          className={`cursor-pointer transition-colors ${
                            active ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                          }`}
                        >
                          <td className="py-2 pr-3 font-medium text-white">
                            {plat.label}
                          </td>
                          <td className="py-2 px-2 font-mono text-white/80">
                            {plat.visitors}
                          </td>
                          <td className="py-2 px-2 font-mono text-sky-300">
                            {plat.waitlist}
                          </td>
                          <td className="py-2 px-2 font-mono text-emerald-300">
                            {plat.signups}
                          </td>
                          <td className="py-2 px-2 font-mono text-white/75">
                            {plat.approved}
                          </td>
                          <td className="py-2 px-2 font-mono text-white/75">
                            {plat.activated}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono text-white/60">
                            {plat.conversionRate}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-white/[0.06] bg-black/30 p-3 space-y-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/50">
                  {activeSocialDetail?.label || "Platform"} · Campaign / Post Breakdown
                </div>
                {!activeSocialDetail || activeSocialDetail.campaigns.length === 0 ? (
                  <p className="text-xs text-white/40">
                    No attributed visits or conversions for this platform in the selected window yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeSocialDetail.campaigns.map((c, i) => (
                      <div
                        key={`${c.campaign}-${c.content || i}`}
                        className="rounded border border-white/[0.05] bg-white/[0.02] px-2.5 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] text-white">
                            {c.campaign}
                          </span>
                          <span className="font-mono text-[10px] text-white/50">
                            {c.visitors} visitors
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-white/45">
                          <span className="truncate">
                            {c.content ? `content: ${c.content}` : "no utm_content"}
                          </span>
                          <span className="font-mono text-emerald-400">
                            {c.waitlist} wl · {c.signups} su
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Section 5: Traffic Acquisition Breakdown */}
          <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                Traffic Acquisition Breakdown
              </h3>
              <div className="flex items-center rounded-full border border-white/5 bg-black/40 p-0.5">
                {(
                  [
                    ["channels", "Channels"],
                    ["sources", "Sources"],
                    ["mediums", "Mediums"],
                    ["referrers", "Referrers"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAcqTab(id)}
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer transition-all ${
                      acqTab === id
                        ? "bg-white text-black"
                        : "text-white/50 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {(acqTab === "channels" || acqTab === "sources") && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] font-mono text-[10px] uppercase text-white/40">
                      <th className="py-2 pr-3">
                        {acqTab === "channels" ? "Channel" : "Normalized Source"}
                      </th>
                      <th className="py-2 px-2">Visitors</th>
                      <th className="py-2 px-2">Pageviews</th>
                      <th className="py-2 px-2">Waitlist</th>
                      <th className="py-2 px-2">Signups</th>
                      <th className="py-2 px-2">Approved</th>
                      <th className="py-2 pl-2 text-right">Conv. Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {(acqTab === "channels"
                      ? data.acquisition.channels
                      : data.acquisition.sources
                    ).map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 pr-3 font-mono text-white">{row.key}</td>
                        <td className="py-2 px-2 font-mono text-white/80">
                          {row.visitors}
                        </td>
                        <td className="py-2 px-2 font-mono text-white/60">
                          {row.pageviews}
                        </td>
                        <td className="py-2 px-2 font-mono text-sky-300">
                          {row.waitlist}
                        </td>
                        <td className="py-2 px-2 font-mono text-emerald-300">
                          {row.signups}
                        </td>
                        <td className="py-2 px-2 font-mono text-white/75">
                          {row.approved}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono text-white/60">
                          {row.conversionRate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(acqTab === "mediums" || acqTab === "referrers") && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(acqTab === "mediums"
                  ? data.acquisition.mediums
                  : data.acquisition.referrers
                ).map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-black/30 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-mono text-white/85">
                      {row.key}
                    </span>
                    <span className="font-mono text-[11px] text-white/50">
                      {row.visitors} visitors · {row.pageviews} views
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 6: Campaign Performance Table */}
          <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                  Campaign Performance &amp; Quality
                </h3>
              </div>
              <span className="font-mono text-[10px] text-white/40">
                Flags high-traffic campaigns with zero conversions
              </span>
            </div>

            {data.campaigns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 bg-black/25 p-4 text-xs text-white/45">
                No UTM-tagged campaigns recorded in this window yet. Create a tracked link below to attribute posts and outreach.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.06] font-mono text-[10px] uppercase text-white/40">
                      <th className="py-2 pr-3">Campaign</th>
                      <th className="py-2 px-2">Source / Medium</th>
                      <th className="py-2 px-2">Visitors</th>
                      <th className="py-2 px-2">Waitlist</th>
                      <th className="py-2 px-2">Signups</th>
                      <th className="py-2 px-2">Approved</th>
                      <th className="py-2 px-2">Conv. Rate</th>
                      <th className="py-2 pl-2 text-right">Quality</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {data.campaigns.map((c, idx) => (
                      <tr key={`${c.campaign}-${c.source}-${idx}`}>
                        <td className="py-2 pr-3">
                          <div className="font-mono text-white">{c.campaign}</div>
                          {c.content && (
                            <div className="font-mono text-[10px] text-white/40">
                              {c.content}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2 font-mono text-white/65">
                          {c.source} / {c.medium}
                        </td>
                        <td className="py-2 px-2 font-mono text-white">
                          {c.visitors}
                        </td>
                        <td className="py-2 px-2 font-mono text-sky-300">
                          {c.waitlist}
                        </td>
                        <td className="py-2 px-2 font-mono text-emerald-300">
                          {c.signups}
                        </td>
                        <td className="py-2 px-2 font-mono text-white/75">
                          {c.approved}
                        </td>
                        <td className="py-2 px-2 font-mono text-white/70">
                          {c.conversionRate}%
                        </td>
                        <td className="py-2 pl-2 text-right">
                          {c.trafficOnly ? (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300">
                              Traffic Only
                            </span>
                          ) : c.waitlist + c.signups > 0 ? (
                            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                              Converting
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-white/35">
                              Early
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 7: Pages & Geography / Devices */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                  Pages (Top, Entry, Exit)
                </h3>
                <div className="flex items-center rounded-full border border-white/5 bg-black/40 p-0.5">
                  {(
                    [
                      ["top", "Top"],
                      ["entry", "Entry"],
                      ["exit", "Exit"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPageTab(id)}
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase cursor-pointer ${
                        pageTab === id
                          ? "bg-white text-black"
                          : "text-white/50 hover:text-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                {pageTab === "top" &&
                  (data.pages.topPages.length === 0 ? (
                    <p className="text-xs text-white/40">No pageviews yet.</p>
                  ) : (
                    data.pages.topPages.map((p) => (
                      <div
                        key={p.path}
                        className="flex items-center justify-between rounded-lg border border-white/[0.04] bg-black/25 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-mono text-white/85">
                          {p.path}
                        </span>
                        <span className="font-mono text-[11px] text-white/55">
                          {p.pageviews} views · {p.uniqueVisitors} uniq
                        </span>
                      </div>
                    ))
                  ))}
                {pageTab === "entry" &&
                  (data.pages.entryPages.length === 0 ? (
                    <p className="text-xs text-white/40">No entry pages yet.</p>
                  ) : (
                    data.pages.entryPages.map((p) => (
                      <div
                        key={p.path}
                        className="flex items-center justify-between rounded-lg border border-white/[0.04] bg-black/25 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-mono text-white/85">
                          {p.path}
                        </span>
                        <span className="font-mono text-[11px] text-emerald-300">
                          {p.entries} entries
                        </span>
                      </div>
                    ))
                  ))}
                {pageTab === "exit" &&
                  (data.pages.exitPages.length === 0 ? (
                    <p className="text-xs text-white/40">No exit pages yet.</p>
                  ) : (
                    data.pages.exitPages.map((p) => (
                      <div
                        key={p.path}
                        className="flex items-center justify-between rounded-lg border border-white/[0.04] bg-black/25 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-mono text-white/85">
                          {p.path}
                        </span>
                        <span className="font-mono text-[11px] text-white/55">
                          {p.exits} exits
                        </span>
                      </div>
                    ))
                  ))}
              </div>
            </section>

            <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Monitor className="h-4 w-4 text-white/60" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
                  Geography, Devices, Browsers &amp; OS
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  { title: "Countries", rows: data.geographyAndTech.countries },
                  { title: "Devices", rows: data.geographyAndTech.devices },
                  { title: "Browsers", rows: data.geographyAndTech.browsers },
                  { title: "Operating Systems", rows: data.geographyAndTech.oses },
                ].map((group) => (
                  <div
                    key={group.title}
                    className="rounded-lg border border-white/[0.05] bg-black/25 p-2.5 space-y-1.5"
                  >
                    <div className="font-mono text-[9px] font-bold uppercase text-white/40">
                      {group.title}
                    </div>
                    {group.rows.length === 0 ? (
                      <div className="text-[11px] text-white/35">—</div>
                    ) : (
                      group.rows.slice(0, 5).map((r) => (
                        <div
                          key={r.key}
                          className="flex items-center justify-between text-[11px]"
                        >
                          <span className="truncate text-white/80">{r.key}</span>
                          <span className="font-mono text-white/45">{r.count}</span>
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}

      {/* Section 8: Campaign Link Generator & Saved Links */}
      <section className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#7C5CFC]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/75">
              Campaign Link Generator
            </h3>
          </div>
          <span className="font-mono text-[10px] text-white/40">
            Generate &amp; save tracked URLs for LinkedIn, X, Reddit, GitHub, and Outreach
          </span>
        </div>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-full border border-white/10 bg-black/40 px-2.5 py-1 font-mono text-[10px] text-white/75 hover:border-white/25 hover:text-white cursor-pointer"
              >
                + {preset.label}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSaveCampaignLink} className="grid gap-3 md:grid-cols-3">
          <input
            type="text"
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
            placeholder="Label (e.g. LinkedIn Launch Thread)"
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={destUrl}
            onChange={(e) => setDestUrl(e.target.value)}
            placeholder="https://wakeup.kavi.live/"
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={utmCampaign}
            onChange={(e) => setUtmCampaign(e.target.value)}
            placeholder="utm_campaign (e.g. private_beta_post_1)"
            required
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            placeholder="utm_source (linkedin, x, reddit)"
            required
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={utmMedium}
            onChange={(e) => setUtmMedium(e.target.value)}
            placeholder="utm_medium (social, newsletter)"
            required
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={utmContent}
            onChange={(e) => setUtmContent(e.target.value)}
            placeholder="utm_content (post_id or variant)"
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={utmTerm}
            onChange={(e) => setUtmTerm(e.target.value)}
            placeholder="utm_term (optional)"
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={refCode}
            onChange={(e) => setRefCode(e.target.value)}
            placeholder="ref code (optional)"
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder:text-white/35"
          />
          <input
            type="text"
            value={linkNotes}
            onChange={(e) => setLinkNotes(e.target.value)}
            placeholder="Notes (optional)"
            className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-white/35"
          />

          <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/40 px-3 py-2">
            <code className="truncate font-mono text-[11px] text-emerald-300">
              {previewUrl || "Enter a valid destination URL (https://wakeup.kavi.live/...)"}
            </code>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(previewUrl, "preview")}
                disabled={!previewUrl}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-xs text-white hover:bg-white/[0.1] cursor-pointer disabled:opacity-40"
              >
                {copiedKey === "preview" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === "preview" ? "Copied" : "Copy URL"}</span>
              </button>
              <button
                type="submit"
                disabled={savingLink || !previewUrl}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-white/90 cursor-pointer disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{savingLink ? "Saving..." : "Save Link"}</span>
              </button>
            </div>
          </div>
        </form>

        {linkNotice && (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {linkNotice}
          </div>
        )}

        {savedLinks.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">
              Saved Campaign Links ({savedLinks.length})
            </div>
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {savedLinks.map((link) => (
                <div
                  key={link.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-black/25 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">{link.label}</span>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-white/60">
                        {link.source} / {link.campaign}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[10px] text-white/45">
                      {link.generatedUrl}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy(link.generatedUrl, link.id)}
                      className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-white/80 hover:bg-white/[0.08] cursor-pointer"
                    >
                      {copiedKey === link.id ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedKey === link.id ? "Copied" : "Copy"}</span>
                    </button>
                    <a
                      href={link.generatedUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Open ${link.label}`}
                      className="rounded border border-white/10 bg-white/[0.04] p-1 text-white/60 hover:text-white"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
