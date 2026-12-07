"use client";

import React, { useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import { mapAccessReasonToUi } from "@/lib/betaReasonUi";

interface BetaAccessClientProps {
  email: string;
  reason?: string | null;
}

export function BetaAccessClient({ email, reason }: BetaAccessClientProps) {
  const ui = mapAccessReasonToUi(reason);
  const [joining, setJoining] = useState(false);
  const [joinResult, setJoinResult] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  async function handleOneClickWaitlist() {
    if (!ui.canJoinWaitlist || !email || joining) return;
    setJoining(true);
    setJoinResult(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: "beta_access_page" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setJoinResult({
          ok: false,
          text: data?.error || "Could not submit waitlist request right now.",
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
      setJoinResult({
        ok: false,
        text: "Network error. Please check your connection and try again.",
      });
    } finally {
      setJoining(false);
    }
  }

  const badgeStyles =
    ui.tone === "blocked"
      ? "border-red-500/25 bg-red-500/15 text-red-400"
      : ui.tone === "paused"
      ? "border-amber-500/25 bg-amber-500/15 text-amber-400"
      : "border-emerald-500/25 bg-emerald-500/15 text-emerald-400";

  return (
    <div className="min-h-screen bg-[#070709] text-white flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-xl border border-white/[0.08] bg-[#0d0d10] p-6 sm:p-7 shadow-2xl">
        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider ${badgeStyles}`}
        >
          {ui.tone === "blocked" ? (
            <ShieldAlert className="h-3.5 w-3.5" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          <span>{ui.badge}</span>
        </div>

        <h1 className="mt-5 text-xl font-semibold tracking-tight text-white">
          {ui.title}
        </h1>
        <p className="mt-2.5 text-sm leading-relaxed text-white/60">
          {ui.description}
        </p>

        <div className="mt-5 rounded-lg border border-white/[0.06] bg-black/40 px-4 py-3">
          <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-white/40">
            Signed-in account
          </div>
          <div className="mt-1 truncate font-mono text-xs text-white/90">
            {email}
          </div>
        </div>

        {joinResult && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
              joinResult.ok
                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                : "border-red-500/30 bg-red-500/15 text-red-300"
            }`}
          >
            {joinResult.ok && (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{joinResult.text}</span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          {ui.canJoinWaitlist && !joinResult?.ok && (
            <button
              type="button"
              onClick={() => void handleOneClickWaitlist()}
              disabled={joining}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-60 cursor-pointer"
            >
              {joining ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Joining waitlist...</span>
                </>
              ) : (
                <>
                  <span>Join the waitlist</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: "/" })}
            className={`inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#141417] px-4 py-2.5 text-xs font-medium text-white/80 transition hover:border-white/20 hover:text-white cursor-pointer ${
              !ui.canJoinWaitlist || joinResult?.ok ? "flex-1" : ""
            }`}
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="mt-6 border-t border-white/[0.06] pt-4 flex items-center justify-between text-xs text-white/45">
          <Link href="/" className="hover:text-white/85 transition-colors">
            Back to home
          </Link>
          <a
            href="https://x.com/goelsahhab"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white/85 transition-colors"
          >
            @goelsahhab
          </a>
        </div>
      </div>
    </div>
  );
}
