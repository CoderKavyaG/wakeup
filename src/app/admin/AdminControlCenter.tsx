"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  Users,
  Mail,
  Sliders,
  ClipboardList,
  RefreshCw,
  Send,
  UserPlus,
  Download,
  AlertTriangle,
  BarChart3,
  Palette,
} from "lucide-react";
import { AdminOverviewView } from "./AdminOverviewView";
import { AdminAnalyticsView } from "./AdminAnalyticsView";
import { AdminEmailStudioView } from "./AdminEmailStudioView";

type AdminTab = "overview" | "analytics" | "waitlist" | "access" | "email" | "studio" | "launch" | "audit";

export function AdminControlCenter({ adminEmail }: { adminEmail: string }) {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [waitlist, setWaitlist] = useState<any[]>([]);
  const [waitlistTotal, setWaitlistTotal] = useState(0);
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [users, setUsers] = useState<any[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [scope, setScope] = useState("confirmed_waitlist");
  const [singleEmail, setSingleEmail] = useState("");
  const [previewInfo, setPreviewInfo] = useState<{ intendedCount: number; previewHtml: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchSnapshot = useCallback(async () => {
    const [ovR, wlR, uR, invR, cR] = await Promise.all([
      fetch("/api/admin/overview", { cache: "no-store" }),
      fetch(
        `/api/admin/waitlist?q=${encodeURIComponent(searchQ)}&status=${encodeURIComponent(statusFilter)}`,
        { cache: "no-store" }
      ),
      fetch("/api/admin/users", { cache: "no-store" }),
      fetch("/api/admin/invitations", { cache: "no-store" }),
      fetch("/api/admin/campaigns", { cache: "no-store" }),
    ]);
    return {
      ov: ovR.ok ? await ovR.json() : null,
      wl: wlR.ok ? await wlR.json() : null,
      u: uR.ok ? await uR.json() : null,
      inv: invR.ok ? await invR.json() : null,
      c: cR.ok ? await cR.json() : null,
    };
  }, [searchQ, statusFilter]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSnapshot();
      if (data.ov) setOverview(data.ov);
      if (data.wl) {
        setWaitlist(data.wl.leads || []);
        setWaitlistTotal(data.wl.total || 0);
      }
      if (data.u) setUsers(data.u.users || []);
      if (data.inv) setInvitations(data.inv.invitations || []);
      if (data.c) setCampaigns(data.c.campaigns || []);
    } finally {
      setLoading(false);
    }
  }, [fetchSnapshot]);

  useEffect(() => {
    let active = true;
    fetchSnapshot().then((data) => {
      if (!active) return;
      if (data.ov) setOverview(data.ov);
      if (data.wl) {
        setWaitlist(data.wl.leads || []);
        setWaitlistTotal(data.wl.total || 0);
      }
      if (data.u) setUsers(data.u.users || []);
      if (data.inv) setInvitations(data.inv.invitations || []);
      if (data.c) setCampaigns(data.c.campaigns || []);
    });
    return () => {
      active = false;
    };
  }, [fetchSnapshot]);

  async function handleUserAccess(userId: string, action: "APPROVE" | "SUSPEND" | "REVOKE" | "RESTORE") {
    const res = await fetch(`/api/admin/users/${userId}/access`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice(data?.error || "Action failed.");
    } else if (data?.gatewayRevocation && !data.gatewayRevocation.complete) {
      setNotice(
        `Updated user access (${action}), but Machine Gateway disconnect failed for ${data.gatewayRevocation.failedDeviceIds.length} device(s). Retry once Gateway is reachable.`
      );
    } else {
      setNotice(`Updated user access (${action}).`);
    }
    await loadAll();
  }

  async function handleCreateInvite(emailToInvite: string) {
    if (!emailToInvite.trim()) return;
    const res = await fetch("/api/admin/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailToInvite.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    setNotice(res.ok ? `Invitation created for ${emailToInvite.trim()}.` : data?.error || "Failed to invite.");
    setInviteEmail("");
    await loadAll();
  }

  async function handleRevokeInvite(id: string) {
    const res = await fetch(`/api/admin/invitations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "REVOKE" }),
    });
    setNotice(res.ok ? "Invitation revoked." : "Failed to revoke invitation.");
    await loadAll();
  }

  async function handleWaitlistDecision(
    leadId: string,
    leadEmail: string,
    action: "APPROVE" | "REJECT" | "RETRY_EMAIL"
  ) {
    const res = await fetch(`/api/admin/waitlist/${leadId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice(data?.error || `Waitlist ${action.toLowerCase()} failed.`);
    } else if (data.emailDelivered === false) {
      setNotice(
        `Status updated for ${leadEmail}, but email delivery failed (${data.emailError}). Use Retry Email.`
      );
    } else {
      setNotice(
        action === "APPROVE"
          ? `Approved ${leadEmail} and sent beta access email.`
          : action === "REJECT"
          ? `Reviewed ${leadEmail} (rejected) and sent update email.`
          : `Retried email delivery for ${leadEmail}.`
      );
    }
    await loadAll();
  }

  async function handleCampaignAction(mode: "preview" | "test_send" | "send") {
    const res = await fetch("/api/admin/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode,
        subject,
        bodyMarkdown,
        recipientScope: scope,
        singleEmail,
        confirmedCount: mode === "send" ? previewInfo?.intendedCount : undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNotice(data?.error || "Campaign request failed.");
      return;
    }
    if (mode === "preview") {
      setPreviewInfo({ intendedCount: data.intendedCount, previewHtml: data.previewHtml });
      setNotice(`Preview ready (${data.intendedCount} eligible recipients).`);
    } else if (mode === "test_send") {
      setNotice(`Test email queued/sent to ${adminEmail}.`);
    } else {
      setNotice(`Campaign sent (${data.campaign?.sentCount || 0} recipients).`);
      setPreviewInfo(null);
      await loadAll();
    }
  }

  async function handleInitializeLaunchConfig() {
    const res = await fetch("/api/admin/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    });
    const data = await res.json().catch(() => ({}));
    setNotice(
      res.ok
        ? data.created
          ? `Global LaunchConfig initialized (${data.launchConfig?.mode}, emergencyPaused=${data.launchConfig?.emergencyPaused}).`
          : `Global LaunchConfig already exists (${data.launchConfig?.mode}, emergencyPaused=${data.launchConfig?.emergencyPaused}); preserved without overwrite.`
        : data?.error || "LaunchConfig initialization failed."
    );
    await loadAll();
  }

  async function handleLaunchUpdate(mode: string, emergencyPaused: boolean) {
    const res = await fetch("/api/admin/launch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, emergencyPaused, confirm: true }),
    });
    const data = await res.json().catch(() => ({}));
    setNotice(
      res.ok
        ? `Launch mode set to ${data.launchConfig?.mode} (emergencyPaused=${data.launchConfig?.emergencyPaused}).`
        : data?.error || "Launch update failed."
    );
    await loadAll();
  }

  const lc = overview?.launchConfig || null;
  const lcInitialized = Boolean(lc);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#070709] text-white">
      <header className="border-b border-white/[0.06] bg-[#0a0a0f]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0d0d10] text-emerald-400">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold tracking-tight">Wakeup Founder Control</span>
                {overview && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                      !lcInitialized
                        ? "border-amber-500/30 bg-amber-500/15 text-amber-400"
                        : lc.emergencyPaused
                        ? "border-red-500/30 bg-red-500/15 text-red-400"
                        : "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        !lcInitialized
                          ? "bg-amber-400"
                          : lc.emergencyPaused
                          ? "bg-red-400"
                          : "bg-emerald-400"
                      }`}
                    />
                    {!lcInitialized
                      ? "CONFIG MISSING"
                      : lc.emergencyPaused
                      ? "PAUSED"
                      : lc.mode}
                  </span>
                )}
              </div>
              <div className="truncate text-[11px] font-mono text-white/45">{adminEmail}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d0d10] px-3 py-1.5 text-xs text-white/80 hover:border-white/20 hover:text-white cursor-pointer transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
            <Link
              href="/dashboard"
              className="rounded-lg border border-white/10 bg-[#0d0d10] px-3 py-1.5 text-xs text-white/80 hover:border-white/20 hover:text-white transition"
            >
              Workspace
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-5">
        <nav className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.06] bg-black/40 p-1 shadow-inner">
          {(
            [
              ["overview", "Overview", ShieldCheck],
              ["analytics", "Analytics", BarChart3],
              ["waitlist", "Waitlist", Users],
              ["access", "Access & Invites", UserPlus],
              ["email", "Email Center", Mail],
              ["studio", "Email Studio", Palette],
              ["launch", "Launch Control", Sliders],
              ["audit", "Audit Log", ClipboardList],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-all duration-200 ${
                tab === id
                  ? "bg-white text-black shadow-sm"
                  : "text-white/55 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {notice && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        {tab === "overview" && (
          <AdminOverviewView
            overview={overview}
            onNavigateTab={(nextTab) => setTab(nextTab)}
          />
        )}

        {tab === "analytics" && <AdminAnalyticsView />}

        {tab === "studio" && <AdminEmailStudioView />}

        {tab === "waitlist" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search email, notes, campaign..."
                className="rounded-lg border border-white/10 bg-[#0d0d10] px-3 py-2 text-xs text-white placeholder:text-white/40 w-64"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0d0d10] px-3 py-2 text-xs text-white"
              >
                <option value="">All statuses ({waitlistTotal})</option>
                <option value="PENDING_VERIFICATION">Pending Verification</option>
                <option value="CONFIRMED">Confirmed (Awaiting Review)</option>
                <option value="APPROVED">Approved</option>
                <option value="INVITED">Invited</option>
                <option value="ACTIVATED">Activated</option>
                <option value="REJECTED">Rejected</option>
                <option value="UNSUBSCRIBED">Unsubscribed</option>
                <option value="BOUNCED">Bounced</option>
              </select>
              <a
                href="/api/admin/waitlist?format=csv"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d0d10] px-3 py-2 text-xs text-white/80 hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </a>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0d0d10]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] text-white/45 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Source / Referrals</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {waitlist.map((lead) => (
                    <tr key={lead.id}>
                      <td className="px-4 py-3 font-mono">
                        <div>{lead.email}</div>
                        {lead.lastEmailError && (
                          <div className="mt-1 text-[10px] text-amber-400">
                            Email failed: {lead.lastEmailError}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            lead.status === "APPROVED" || lead.status === "ACTIVATED" || lead.status === "INVITED"
                              ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                              : lead.status === "REJECTED"
                              ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
                              : lead.status === "CONFIRMED"
                              ? "border-sky-500/30 bg-sky-500/15 text-sky-300"
                              : "border-white/15 bg-white/[0.04] text-white/60"
                          }`}
                        >
                          {lead.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-white/60">
                        <div>
                          {lead.source || "landing"} {lead.utmCampaign ? `· ${lead.utmCampaign}` : ""}
                        </div>
                        {lead.referralCount > 0 && (
                          <div className="font-mono text-[10px] text-emerald-400">
                            {lead.referralCount} verified referral{lead.referralCount === 1 ? "" : "s"}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-white/50">
                        {new Date(lead.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(lead.status === "CONFIRMED" || lead.status === "PENDING_VERIFICATION" || lead.status === "REJECTED") && (
                            <button
                              type="button"
                              onClick={() => void handleWaitlistDecision(lead.id, lead.email, "APPROVE")}
                              className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          {(lead.status === "CONFIRMED" || lead.status === "PENDING_VERIFICATION") && (
                            <button
                              type="button"
                              onClick={() => void handleWaitlistDecision(lead.id, lead.email, "REJECT")}
                              className="rounded-md bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                            >
                              Reject
                            </button>
                          )}
                          {lead.lastEmailError && (lead.status === "APPROVED" || lead.status === "INVITED" || lead.status === "REJECTED") && (
                            <button
                              type="button"
                              onClick={() => void handleWaitlistDecision(lead.id, lead.email, "RETRY_EMAIL")}
                              className="rounded-md bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                            >
                              Retry Email
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {waitlist.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-white/45">
                        No waitlist subscribers match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "access" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-4 flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Invite Google email address..."
                className="rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-xs text-white w-72"
              />
              <button
                type="button"
                onClick={() => void handleCreateInvite(inviteEmail)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-medium text-black cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Create & Send Invite</span>
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0d0d10]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] text-white/45 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Access</th>
                    <th className="px-4 py-3">Workspace</th>
                    <th className="px-4 py-3">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-mono">{u.email}</td>
                      <td className="px-4 py-3">{u.role}</td>
                      <td className="px-4 py-3">{u.accessStatus}</td>
                      <td className="px-4 py-3 text-white/55">
                        {u._count?.projects ?? 0}p · {u._count?.tasks ?? 0}t · {u._count?.machines ?? 0}m
                      </td>
                      <td className="px-4 py-3 flex flex-wrap gap-1.5">
                        {u.accessStatus !== "ACTIVE" && (
                          <button
                            type="button"
                            onClick={() => void handleUserAccess(u.id, "APPROVE")}
                            className="rounded bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-300 cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {u.accessStatus === "ACTIVE" && u.email !== adminEmail && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleUserAccess(u.id, "SUSPEND")}
                              className="rounded bg-amber-500/20 px-2 py-1 text-[11px] text-amber-300 cursor-pointer"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUserAccess(u.id, "REVOKE")}
                              className="rounded bg-rose-500/20 px-2 py-1 text-[11px] text-rose-300 cursor-pointer"
                            >
                              Revoke
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0d0d10]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] text-white/45 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Invitation Email</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Expires</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-3 font-mono">{inv.email}</td>
                      <td className="px-4 py-3">{inv.status}</td>
                      <td className="px-4 py-3 text-white/55">
                        {new Date(inv.expiresAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        {inv.status === "PENDING" && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeInvite(inv.id)}
                            className="rounded bg-rose-500/20 px-2 py-1 text-[11px] text-rose-300 cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "email" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Compose Campaign</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Email subject..."
                  className="rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-xs text-white"
                />
                <select
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value);
                    setPreviewInfo(null);
                  }}
                  className="rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-xs text-white"
                >
                  <option value="confirmed_waitlist">All eligible confirmed waitlist</option>
                  <option value="single_email">Single email address</option>
                  <option value="approved_users">Approved beta users</option>
                  <option value="all_active_users">All active users</option>
                </select>
              </div>
              {scope === "single_email" && (
                <input
                  type="email"
                  value={singleEmail}
                  onChange={(e) => setSingleEmail(e.target.value)}
                  placeholder="Recipient email..."
                  className="rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-xs text-white w-full sm:w-80"
                />
              )}
              <textarea
                rows={5}
                value={bodyMarkdown}
                onChange={(e) => setBodyMarkdown(e.target.value)}
                placeholder="Write your update..."
                className="w-full rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-xs text-white"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCampaignAction("preview")}
                  className="rounded-lg border border-white/10 bg-[#141417] px-3.5 py-2 text-xs text-white cursor-pointer"
                >
                  Preview & Count
                </button>
                <button
                  type="button"
                  onClick={() => void handleCampaignAction("test_send")}
                  className="rounded-lg border border-white/10 bg-[#141417] px-3.5 py-2 text-xs text-white cursor-pointer"
                >
                  Send Test to {adminEmail}
                </button>
                {previewInfo && (
                  <button
                    type="button"
                    onClick={() => void handleCampaignAction("send")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-medium text-black cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Confirm & Send ({previewInfo.intendedCount})</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0d0d10]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] text-white/45 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Scope</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Sent / Failed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3">{c.subject}</td>
                      <td className="px-4 py-3 text-white/60">{c.recipientScope}</td>
                      <td className="px-4 py-3">{c.status}</td>
                      <td className="px-4 py-3">
                        {c.sentCount} / {c.failedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "launch" && (
          <div className="rounded-xl border border-white/[0.06] bg-[#0d0d10] p-5 space-y-4 max-w-xl">
            <h2 className="text-sm font-semibold">Launch Mode &amp; Emergency Pause</h2>
            {!lcInitialized ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Global LaunchConfig row (&quot;global&quot;) is missing in database</span>
                </div>
                <p className="text-xs leading-relaxed text-amber-200/80">
                  All non-admin workspace access is currently failing closed with{" "}
                  <code className="font-mono">launch_config_missing</code>. Initialize the canonical global record below (idempotent; preserves any concurrent write).
                </p>
                <button
                  type="button"
                  onClick={() => void handleInitializeLaunchConfig()}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-white/90 cursor-pointer"
                >
                  <span>Initialize Private Beta (PRIVATE_BETA, unpaused)</span>
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs text-white/60">
                  Current mode: <strong className="text-white">{lc.mode}</strong> · Emergency pause:{" "}
                  <strong className="text-white">{String(lc.emergencyPaused)}</strong>
                </p>
                <div className="flex flex-wrap gap-2">
                  {(["PRIVATE_BETA", "OPEN_REGISTRATION", "PAUSED"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => void handleLaunchUpdate(mode, lc.emergencyPaused)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer ${
                        lc.mode === mode
                          ? "bg-emerald-500 text-black"
                          : "border border-white/10 bg-[#141417] text-white/80"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <div className="pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => void handleLaunchUpdate(lc.mode, !lc.emergencyPaused)}
                    className="inline-flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-200 cursor-pointer"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>
                      {lc.emergencyPaused ? "Disable Emergency Pause" : "Trigger Emergency Access Pause"}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {tab === "audit" && (
          <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#0d0d10]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] text-white/45 font-mono uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {(overview?.recentAudit || []).map((a: any) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 text-white/50">
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-mono">{a.actorEmail}</td>
                    <td className="px-4 py-3 font-mono text-emerald-300">{a.action}</td>
                    <td className="px-4 py-3">{a.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
