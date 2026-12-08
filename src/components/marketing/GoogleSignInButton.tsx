"use client";

import React, { useState } from "react";
import { signIn } from "next-auth/react";
import { ArrowRight } from "lucide-react";
import { sanitizeInternalNextPath } from "@/lib/routePolicy";
import { trackClientFunnelEvent } from "@/components/AnalyticsWithPrivacy";

interface GoogleSignInButtonProps {
  label?: string;
  mobileLabel?: string;
  variant?: "dark" | "light" | "outline";
  size?: "sm" | "md" | "lg";
  showGoogleIcon?: boolean;
  className?: string;
}

export function GoogleSignInButton({
  label = "Continue with Google",
  mobileLabel,
  variant = "dark",
  size = "md",
  showGoogleIcon = true,
  className = "",
}: GoogleSignInButtonProps) {
  const [loading, setLoading] = useState(false);

  const handleSignIn = async () => {
    setLoading(true);
    trackClientFunnelEvent("signup_started", "google");
    try {
      let target = "/dashboard";
      if (typeof window !== "undefined") {
        const nextParam = new URLSearchParams(window.location.search).get("next");
        const safeTarget = sanitizeInternalNextPath(nextParam);
        if (safeTarget) {
          target = safeTarget;
        }
      }
      await signIn("google", { callbackUrl: target });
    } catch {
      setLoading(false);
    }
  };

  const sizeClasses =
    size === "sm"
      ? "px-3.5 py-2 text-[13px] gap-2"
      : size === "lg"
      ? "px-6 py-3.5 text-[15px] gap-2.5"
      : "px-5 py-2.5 text-sm gap-2.5";

  const colorClasses =
    variant === "dark"
      ? "bg-[#171916] text-[#FCFBF8] border border-[#171916] hover:bg-[#272A25] focus-visible:ring-2 focus-visible:ring-[#126B56] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F3ED]"
      : variant === "outline"
      ? "bg-white text-[#111315] border border-black/15 hover:bg-[#F7F8F7] hover:border-black/25 focus-visible:ring-2 focus-visible:ring-[#0E684E] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
      : "bg-[#FCFBF8] text-[#171916] border border-[#FCFBF8] hover:bg-[#ECEAE2] focus-visible:ring-2 focus-visible:ring-[#62D9B2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111310]";

  return (
    <button
      type="button"
      onClick={handleSignIn}
      disabled={loading}
      className={`group inline-flex select-none items-center justify-center rounded-full font-medium whitespace-nowrap transition-all duration-200 cursor-pointer disabled:opacity-60 disabled:cursor-wait shadow-[0_1px_2px_rgba(23,25,22,0.08)] hover:-translate-y-px ${sizeClasses} ${colorClasses} ${className}`}
    >
      {showGoogleIcon && (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.5c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.3z"
            fill="#4285F4"
          />
          <path
            d="M12 22c2.7 0 5-.9 6.7-2.5l-3.2-2.5c-.9.6-2.1 1-3.5 1-2.7 0-4.9-1.8-5.7-4.2H3v2.6C4.7 19.8 8.1 22 12 22z"
            fill="#34A853"
          />
          <path
            d="M6.3 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.6H3C2.3 9 2 10.5 2 12s.3 3 1 4.4l3.3-2.6z"
            fill="#FBBC05"
          />
          <path
            d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9C17 3 14.7 2 12 2 8.1 2 4.7 4.2 3 7.6l3.3 2.6C7.1 7.8 9.3 6 12 6z"
            fill="#EA4335"
          />
        </svg>
      )}
      <span>
        {loading ? (
          "Redirecting…"
        ) : mobileLabel ? (
          <>
            <span className="hidden sm:inline">{label}</span>
            <span className="sm:hidden">{mobileLabel}</span>
          </>
        ) : (
          label
        )}
      </span>
      <ArrowRight className="w-3.5 h-3.5 opacity-70 transition-transform duration-200 group-hover:translate-x-0.5" />
    </button>
  );
}
