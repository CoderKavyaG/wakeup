"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Globe,
  Laptop,
  MailCheck,
  Smartphone,
  Tablet,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";

export interface DailySeriesPoint {
  date: string;
  label: string;
  views: number;
  uniqueVisitors: number;
  waitlistSignups: number;
  confirmedSignups: number;
}

export interface OverviewPayload {
  metrics?: {
    waitlistTotal?: number;
    waitlistPending?: number;
    waitlistConfirmed?: number;
    waitlistInvited?: number;
    waitlistActivated?: number;
    waitlistSuppressed?: number;
    usersTotal?: number;
    usersActive?: number;
    usersSuspendedOrRevoked?: number;
    invitesPending?: number;
    invitesExpired?: number;
    emailsSent?: number;
    emailsDelivered?: number;
    emailsBouncedOrFailed?: number;
  };
  visitorAnalytics?: {
    tableReady: boolean;
    views24h: number;
    uniqueVisitors24h: number;
    views7d: number;
    uniqueVisitors7d: number;
    views30d: number;
    uniqueVisitors30d: number;
    topPages: Array<{ path: string; views: number; uniqueVisitors: number }>;
    topReferrers: Array<{ host: string; views: number }>;
    deviceBreakdown: { desktop: number; mobile: number; tablet: number };
  };
  dailySeries?: DailySeriesPoint[];
  emailDeliverability?: {
    sent: number;
    delivered: number;
    bouncedOrFailed: number;
    deliveryRate: number;
  };
  launchConfig?: {
    mode?: string;
    emergencyPaused?: boolean;
  } | null;
  launchConfigInitialized?: boolean;
  recentAudit?: Array<{
    id: string;
    action: string;
    summary: string;
    actorEmail: string;
    createdAt: string;
  }>;
}

type ChartMode = "traffic" | "signups";

export function AdminOverviewView({
  overview,
  onNavigateTab,
}: {
  overview: OverviewPayload | null;
  onNavigateTab: (tab: "waitlist" | "access" | "email" | "launch" | "audit") => void;
}) {
  const [chartMode, setChartMode] = useState<ChartMode>("traffic");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const m = overview?.metrics || {};
  const va = overview?.visitorAnalytics;
  const series = useMemo(() => overview?.dailySeries || [], [overview?.dailySeries]);
  const deliv = overview?.emailDeliverability || {
    sent: m.emailsSent ?? 0,
    delivered: m.emailsDelivered ?? 0,
    bouncedOrFailed: m.emailsBouncedOrFailed ?? 0,
    deliveryRate: 100,
  };
  const recentAudit = overview?.recentAudit || [];

  const maxChartValue = useMemo(() => {
    if (series.length === 0) return 10;
    const vals = series.map((d) =>
      chartMode === "traffic"
        ? Math.max(d.views, d.uniqueVisitors)
        : Math.max(d.waitlistSignups, d.confirmedSignups)
    );
    return Math.max(4, ...vals);
  }, [series, chartMode]);

  const funnelStages = useMemo(() => {
    const total = m.waitlistTotal ?? 0;
    const confirmed = m.waitlistConfirmed ?? 0;
    const invited = (m.waitlistInvited ?? 0) + (m.waitlistActivated ?? 0);
    const active = m.usersActive ?? 0;
    const base = Math.max(1, total, active);
    return [
      {
        label: "Waitlist Leads",
        count: total,
        pct: Math.round((total / base) * 100),
        bar: "bg-white/70",
      },
      {
        label: "Confirmed Email",
        count: confirmed,
        pct: Math.round((confirmed / base) * 100),
        bar: "bg-emerald-400",
      },
      {
        label: "Invited to Beta",
        count: invited,
        pct: Math.round((invited / base) * 100),
        bar: "bg-[#7C5CFC]",
      },
      {
        label: "Active Beta Users",
        count: active,
        pct: Math.round((active / base) * 100),
        bar: "bg-sky-400",
      },
    ];
  }, [m.usersActive, m.waitlistActivated, m.waitlistConfirmed, m.waitlistInvited, m.waitlistTotal]);

  const devices = va?.deviceBreakdown || { desktop: 0, mobile: 0, tablet: 0 };
  const totalDeviceViews = Math.max(1, devices.desktop + devices.mobile + devices.tablet);
  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : series[series.length - 1];

  const showMissingLaunchConfig =
    overview !== null && (!overview.launchConfig || overview.launchConfigInitialized === false);

  return (
    <div className="space-y-4">
      {showMissingLaunchConfig && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
        >
          <div>
            <strong className="font-semibold text-amber-300">
              Configuration Error: Global LaunchConfig record is missing.
            </strong>{" "}
            <span className="text-amber-200/80">
              Non-admin workspace access is failing closed (<code className="font-mono">launch_config_missing</code>). Initialize it in Launch Control before sending invites.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab("launch")}
            className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-400/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-200 hover:bg-amber-400/25 cursor-pointer"
          >
            Open Launch Control
          </button>
        </div>
      )}
      {/* Top 4 High-Signal Cockpit KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 transition hover:border-white/15">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              Visitors (7d)
            </span>
            <Globe className="h-3.5 w-3.5 text-sky-400/80" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-white">
              {va?.uniqueVisitors7d ?? 0}
            </span>
            <span className="font-mono text-[11px] text-white/45">
              unique · {va?.views7d ?? 0} views
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-[10px] text-white/45">
            <span>24h: {va?.uniqueVisitors24h ?? 0} uniq</span>
            <span>30d: {va?.views30d ?? 0} views</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab("waitlist")}
          className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 text-left transition hover:border-white/15 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Waitlist Pipeline
            </span>
            <Users className="h-3.5 w-3.5 text-emerald-400/80" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-white">
              {m.waitlistConfirmed ?? 0}
            </span>
            <span className="font-mono text-[11px] text-white/45">
              confirmed / {m.waitlistTotal ?? 0} total
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-[10px] text-white/45">
            <span className="text-amber-400/90">Pending: {m.waitlistPending ?? 0}</span>
            <span>Suppressed: {m.waitlistSuppressed ?? 0}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("access")}
          className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 text-left transition hover:border-white/15 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
              <span className="h-2 w-2 rounded-full bg-[#7C5CFC]" />
              Beta Access
            </span>
            <UserCheck className="h-3.5 w-3.5 text-[#7C5CFC]" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-white">
              {m.usersActive ?? 0}
            </span>
            <span className="font-mono text-[11px] text-white/45">
              active · {m.invitesPending ?? 0} pending invites
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-[10px] text-white/45">
            <span>Expired: {m.invitesExpired ?? 0}</span>
            <span>Suspended: {m.usersSuspendedOrRevoked ?? 0}</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("email")}
          className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 text-left transition hover:border-white/15 cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Email Health
            </span>
            <MailCheck className="h-3.5 w-3.5 text-emerald-400/80" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-white">
              {deliv.deliveryRate}%
            </span>
            <span className="font-mono text-[11px] text-white/45">
              {deliv.delivered} / {deliv.sent} delivered
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-white/[0.05] pt-2 font-mono text-[10px] text-white/45">
            <span>Sent: {deliv.sent}</span>
            <span className={deliv.bouncedOrFailed > 0 ? "text-red-400" : "text-white/45"}>
              Issues: {deliv.bouncedOrFailed}
            </span>
          </div>
        </button>
      </div>

      {/* Main 14-Day Chart + Conversion Funnel */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* 14-Day Activity Chart */}
        <div className="lg:col-span-8 rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.05] pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-[#7C5CFC]" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white/80">
                  14-Day Website &amp; Waitlist Pulse
                </h2>
              </div>
              <p className="mt-0.5 font-mono text-[10px] text-white/45">
                {activePoint
                  ? `${activePoint.label}: ${activePoint.uniqueVisitors} unique visitors · ${activePoint.views} views · ${activePoint.waitlistSignups} signups (${activePoint.confirmedSignups} confirmed)`
                  : "Privacy-safe public traffic & conversion telemetry"}
              </p>
            </div>

            <div className="flex items-center rounded-full border border-white/5 bg-black/40 p-0.5 shadow-inner">
              {(
                [
                  ["traffic", "Traffic"],
                  ["signups", "Signups"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setChartMode(mode)}
                  className={`rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    chartMode === mode
                      ? "bg-white text-black shadow-sm"
                      : "text-white/50 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {va && !va.tableReady && (
            <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 font-mono text-[11px] text-amber-300">
              Visitor table migration pending on this database. Apply `20261208000000_site_page_views` to record live pageviews.
            </div>
          )}

          {/* Bar + Comparison Chart */}
          <div className="mt-4">
            <div className="flex h-44 items-end gap-1.5 rounded-lg border border-white/[0.04] bg-[#070709] px-3 pt-5 pb-2">
              {series.map((point, idx) => {
                const primaryVal =
                  chartMode === "traffic" ? point.views : point.waitlistSignups;
                const secondaryVal =
                  chartMode === "traffic" ? point.uniqueVisitors : point.confirmedSignups;

                const primaryHeight = Math.max(
                  primaryVal > 0 ? 8 : 3,
                  Math.round((primaryVal / maxChartValue) * 100)
                );
                const secondaryHeight = Math.max(
                  secondaryVal > 0 ? 6 : 0,
                  Math.round((secondaryVal / maxChartValue) * 100)
                );

                const isHovered = hoveredIdx === idx;

                return (
                  <div
                    key={point.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end gap-1"
                  >
                    <div className="flex h-full w-full items-end justify-center gap-0.5">
                      <div
                        style={{ height: `${primaryHeight}%` }}
                        className={`w-full max-w-[14px] rounded-t transition-all duration-200 ${
                          chartMode === "traffic"
                            ? isHovered
                              ? "bg-sky-400"
                              : "bg-sky-400/45"
                            : isHovered
                            ? "bg-[#7C5CFC]"
                            : "bg-[#7C5CFC]/55"
                        }`}
                        title={`${point.label}: ${primaryVal}`}
                      />
                      {secondaryHeight > 0 && (
                        <div
                          style={{ height: `${secondaryHeight}%` }}
                          className={`w-full max-w-[10px] rounded-t transition-all duration-200 ${
                            chartMode === "traffic"
                              ? "bg-emerald-400/80"
                              : "bg-emerald-400"
                          }`}
                          title={`${point.label}: ${secondaryVal}`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* X-axis labels */}
            <div className="mt-2 flex items-center justify-between px-1 font-mono text-[9px] text-white/40">
              <span>{series[0]?.label || ""}</span>
              <span>{series[Math.floor(series.length / 2)]?.label || ""}</span>
              <span>{series[series.length - 1]?.label || ""}</span>
            </div>

            {/* Legend */}
            <div className="mt-3 flex flex-wrap items-center gap-4 font-mono text-[10px] text-white/55">
              {chartMode === "traffic" ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-sky-400/70" />
                    Pageviews
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-emerald-400/80" />
                    Unique Visitors
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-[#7C5CFC]/80" />
                    Waitlist Signups
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-emerald-400" />
                    Confirmed
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Private Beta Funnel */}
        <div className="lg:col-span-4 rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-white/[0.05] pb-3.5">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white/80">
                  Beta Funnel
                </h2>
              </div>
              <span className="font-mono text-[10px] text-white/40">ALL-TIME</span>
            </div>

            <div className="mt-4 space-y-3.5">
              {funnelStages.map((stage) => (
                <div key={stage.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/75">{stage.label}</span>
                    <span className="font-mono text-[11px] text-white/90 tabular-nums">
                      {stage.count}{" "}
                      <span className="text-white/40">({stage.pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-black/50 border border-white/[0.04]">
                    <div
                      style={{ width: `${Math.max(stage.count > 0 ? 4 : 0, stage.pct)}%` }}
                      className={`h-full rounded-full ${stage.bar} transition-all duration-500`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/[0.05] pt-3.5">
            <button
              type="button"
              onClick={() => onNavigateTab("waitlist")}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-[11px] font-medium text-white/80 hover:border-white/20 hover:text-white cursor-pointer"
            >
              <span>Review Waitlist</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab("access")}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#7C5CFC]/30 bg-[#7C5CFC]/15 px-2.5 py-2 text-[11px] font-medium text-white hover:bg-[#7C5CFC]/25 cursor-pointer"
            >
              <span>Invite User</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Telemetry: Top Pages, Referrers & Devices, Audit Stream */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Top Pages */}
        <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4">
          <div className="flex items-center justify-between border-b border-white/[0.05] pb-2.5">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
              Top Public Pages (30d)
            </span>
            <span className="font-mono text-[10px] text-white/35">VIEWS</span>
          </div>
          <div className="mt-3 space-y-2">
            {(va?.topPages || []).length === 0 ? (
              <p className="py-4 text-center font-mono text-[11px] text-white/35">
                No pageviews recorded yet.
              </p>
            ) : (
              va!.topPages.map((p) => {
                const maxViews = va!.topPages[0]?.views || 1;
                const widthPct = Math.max(8, Math.round((p.views / maxViews) * 100));
                return (
                  <div
                    key={p.path}
                    className="relative overflow-hidden rounded-lg border border-white/[0.04] bg-black/30 px-2.5 py-2"
                  >
                    <div
                      style={{ width: `${widthPct}%` }}
                      className="pointer-events-none absolute inset-y-0 left-0 bg-sky-500/10"
                    />
                    <div className="relative flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-mono text-[11px] text-white/85">
                        {p.path}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-white/60 tabular-nums">
                        {p.views}{" "}
                        <span className="text-white/35">({p.uniqueVisitors}u)</span>
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Referrers & Devices */}
        <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between border-b border-white/[0.05] pb-2.5">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
                Referrers (30d)
              </span>
              <span className="font-mono text-[10px] text-white/35">HITS</span>
            </div>
            <div className="mt-3 space-y-1.5">
              {(va?.topReferrers || []).length === 0 ? (
                <p className="py-3 text-center font-mono text-[11px] text-white/35">
                  No referrer data yet.
                </p>
              ) : (
                va!.topReferrers.map((r) => (
                  <div
                    key={r.host}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-white/[0.03]"
                  >
                    <span className="truncate text-white/75">{r.host}</span>
                    <span className="font-mono text-[11px] text-white/60 tabular-nums">
                      {r.views}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="border-t border-white/[0.05] pt-3">
            <div className="mb-2 text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
              Device Split
            </div>
            <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
              <div className="rounded-lg border border-white/[0.05] bg-black/30 px-2.5 py-2">
                <div className="flex items-center gap-1 text-white/45">
                  <Laptop className="h-3 w-3" />
                  <span>Desktop</span>
                </div>
                <div className="mt-1 text-xs font-semibold text-white">
                  {Math.round((devices.desktop / totalDeviceViews) * 100)}%
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.05] bg-black/30 px-2.5 py-2">
                <div className="flex items-center gap-1 text-white/45">
                  <Smartphone className="h-3 w-3" />
                  <span>Mobile</span>
                </div>
                <div className="mt-1 text-xs font-semibold text-white">
                  {Math.round((devices.mobile / totalDeviceViews) * 100)}%
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.05] bg-black/30 px-2.5 py-2">
                <div className="flex items-center gap-1 text-white/45">
                  <Tablet className="h-3 w-3" />
                  <span>Tablet</span>
                </div>
                <div className="mt-1 text-xs font-semibold text-white">
                  {Math.round((devices.tablet / totalDeviceViews) * 100)}%
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Recent Admin Audit */}
        <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-white/[0.05] pb-2.5">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-white/50">
                Recent Control Actions
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab("audit")}
                className="font-mono text-[10px] text-[#7C5CFC] hover:underline cursor-pointer"
              >
                VIEW ALL
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {recentAudit.length === 0 ? (
                <p className="py-4 text-center font-mono text-[11px] text-white/35">
                  No admin actions recorded.
                </p>
              ) : (
                recentAudit.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-white/[0.04] bg-black/30 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-semibold text-emerald-400 truncate">
                        {item.action}
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-white/35">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-white/75">{item.summary}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
