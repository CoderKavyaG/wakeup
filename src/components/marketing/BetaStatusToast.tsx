"use client";

import React, { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { ArrowRight, CheckCircle2, Loader2, LogOut, X } from "lucide-react";
import { mapAccessReasonToUi, type BetaReasonUi } from "@/lib/betaReasonUi";

export function BetaStatusToast() {
  const { data: session, status: sessionStatus } = useSession();
  const [gateUi, setGateUi] = useState<BetaReasonUi | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinResult, setJoinResult] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const betaParam = params.get("beta");
    if (betaParam !== null) {
      setGateUi(mapAccessReasonToUi(betaParam));
      params.delete("beta");
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ""
      }${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
      return;
    }

    fetch("/api/waitlist/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const notice = data?.notice as { kind?: string; message?: string } | null;
        if (!notice?.kind) return;
        if (notice.kind === "verified") {
          setGateUi({
            gateKey: "pending",
            badge: "Email Verified",
            title: "Your email is verified.",
            description: "Your Wakeup waitlist request is confirmed. You can share your referral link below to move up the queue.",
            tone: "pending",
            canJoinWaitlist: false,
          });
        } else if (notice.kind === "approved") {
          setGateUi({
            gateKey: "pending",
            badge: "Beta Approved",
            title: "You're in.",
            description: "Your Wakeup beta access has been approved. Sign in with your approved Google account to open your workspace.",
            tone: "pending",
            canJoinWaitlist: false,
          });
        } else if (notice.kind === "rejected") {
          setGateUi({
            gateKey: "paused",
            badge: "Request Reviewed",
            title: "Beta batch full",
            description: "Your Wakeup beta request has been reviewed. We aren't able to offer access at this time.",
            tone: "paused",
            canJoinWaitlist: false,
          });
        } else if (notice.kind === "verify_error") {
          setGateUi({
            gateKey: "restricted",
            badge: "Verification",
            title: "Verification link issue",
            description: notice.message || "This verification link is invalid or has expired.",
            tone: "blocked",
            canJoinWaitlist: false,
          });
        }
      })
      .catch(() => {});
  }, []);

  if (!gateUi || dismissed) return null;

  const email = session?.user?.email || "";

  async function handleQuickJoin() {
    if (!email || joining || !gateUi?.canJoinWaitlist) return;
    setJoining(true);
    setJoinResult(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: "beta_toast" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setJoinResult({
          ok: false,
          text: data?.error || "Could not join waitlist right now.",
        });
      } else {
        setJoinResult({
          ok: true,
          text:
            data?.message ||
            "Check your inbox for a confirmation link to reserve your spot.",
        });
      }
    } catch {
      setJoinResult({ ok: false, text: "Network error. Please try again." });
    } finally {
      setJoining(false);
    }
  }

  const dotColor =
    gateUi.tone === "blocked"
      ? "bg-red-500"
      : gateUi.tone === "paused"
      ? "bg-amber-500"
      : "bg-[#0E684E]";

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] max-w-md rounded-2xl border border-black/[0.12] bg-white/95 p-4 text-[#111315] shadow-[0_20px_50px_-12px_rgba(17,19,21,0.22)] backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${dotColor}`} />
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#0E684E]">
            {gateUi.badge}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setDismissed(true);
            fetch("/api/waitlist/status", { method: "DELETE" }).catch(() => {});
          }}
          aria-label="Dismiss notification"
          className="rounded-md p-1 text-[#6F746C] hover:bg-black/[0.05] hover:text-[#111315] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <h3 className="mt-1.5 text-[14.5px] font-semibold tracking-tight text-[#111315]">
        {gateUi.title}
      </h3>
      <p className="mt-1 text-[13px] leading-relaxed text-[#4C4F4A]">
        {gateUi.description}
      </p>
      {email && (
        <div className="mt-2 inline-flex max-w-full items-center rounded-md border border-black/[0.08] bg-[#F7F8F7] px-2.5 py-1 font-mono text-[11px] text-[#4C4F4A] truncate">
          Signed in as {email}
        </div>
      )}

      {joinResult && (
        <div
          className={`mt-2.5 flex items-start gap-2 rounded-xl border px-3 py-2 text-[12.5px] ${
            joinResult.ok
              ? "border-emerald-600/20 bg-emerald-50 text-[#0E684E]"
              : "border-red-600/20 bg-red-50 text-red-700"
          }`}
        >
          {joinResult.ok && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>{joinResult.text}</span>
        </div>
      )}

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        {gateUi.canJoinWaitlist && email && !joinResult?.ok && (
          <button
            type="button"
            onClick={() => void handleQuickJoin()}
            disabled={joining}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111315] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-[#1f2326] disabled:opacity-60 cursor-pointer"
          >
            {joining ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Joining...</span>
              </>
            ) : (
              <>
                <span>Join waitlist as {email.split("@")[0]}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        )}

        {sessionStatus === "authenticated" && (
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: "/" })}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#111315] transition hover:bg-[#F7F8F7] cursor-pointer"
          >
            <LogOut className="h-3 w-3" />
            <span>Switch account</span>
          </button>
        )}
      </div>
    </div>
  );
}
