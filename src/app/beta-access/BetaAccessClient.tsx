"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { Lock, LogOut, ArrowRight } from "lucide-react";

interface BetaAccessClientProps {
  email: string;
  reason?: string;
}

export function BetaAccessClient({ email, reason }: BetaAccessClientProps) {
  const isSuspended = reason === "access_suspended";
  const isRevoked = reason === "access_revoked";
  const isPaused = reason === "launch_paused";

  const heading = isSuspended
    ? "Account access suspended"
    : isRevoked
      ? "Beta access revoked"
      : isPaused
        ? "Workspace temporarily paused"
        : "Wakeup is in private beta";

  const body = isSuspended
    ? "Your access to Wakeup has been suspended by an administrator. If you believe this is a mistake, contact @goelsahhab on X."
    : isRevoked
      ? "Your private-beta access has been revoked. Your existing workspace data remains preserved."
      : isPaused
        ? "Workspace access is temporarily paused while the founder performs launch maintenance."
        : "Your Google account is signed in, but it does not yet have an active private-beta grant. Join the waitlist or redeem an invitation link sent to this email.";

  return (
    <div className="min-h-screen bg-[#070709] text-white flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0d0d10] p-7 shadow-2xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-emerald-300">
          <Lock className="h-3.5 w-3.5" />
          <span>Private Beta Gate</span>
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">
          {heading}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-white/65">{body}</p>

        <div className="mt-5 rounded-xl border border-white/[0.06] bg-[#0a0a0f] px-4 py-3">
          <div className="text-[11px] font-mono uppercase tracking-wider text-white/40">
            Signed-in account
          </div>
          <div className="mt-1 truncate font-mono text-xs text-white/85">
            {email}
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/waitlist"
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-black transition hover:bg-emerald-400"
          >
            <span>Join the waitlist</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: "/" })}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#141417] px-4 py-2.5 text-sm font-medium text-white/80 transition hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>

        <div className="mt-6 border-t border-white/[0.06] pt-4 flex items-center justify-between text-xs text-white/45">
          <Link href="/" className="hover:text-white/80 transition-colors">
            Back to home
          </Link>
          <a
            href="https://x.com/goelsahhab"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-white/80 transition-colors"
          >
            @goelsahhab
          </a>
        </div>
      </div>
    </div>
  );
}
