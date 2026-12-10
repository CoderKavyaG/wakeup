"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  AlertCircle,
  Copy,
  Loader2,
  Mail,
  Share2,
} from "lucide-react";
import {
  trackClientFunnelEvent,
  getOrCreateClientVisitorId,
} from "@/components/AnalyticsWithPrivacy";

interface WaitlistSignupFormProps {
  source?: string;
  compact?: boolean;
  className?: string;
  inputId?: string;
  showSocialProof?: boolean;
}

const STACKED_AVATARS = [
  "/images/kavya-avatar.jpg",
  "/images/waitlist/avatar-1.jpg",
  "/images/waitlist/avatar-2.jpg",
  "/images/waitlist/avatar-3.jpg",
];

interface VerifiedWaitlistMember {
  verified: boolean;
  status: string;
  referralCode: string | null;
  referralUrl: string | null;
  referralCount: number;
  queuePosition: number | null;
  shareUrls: { x: string; linkedin: string } | null;
}

export function WaitlistSignupForm({
  source = "landing",
  compact = false,
  className = "",
  inputId,
  showSocialProof = false,
}: WaitlistSignupFormProps) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [feedback, setFeedback] = useState("");
  const [member, setMember] = useState<VerifiedWaitlistMember | null>(null);
  const [alreadyOnList, setAlreadyOnList] = useState(false);
  const [waitlistCount, setWaitlistCount] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/waitlist/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.waitlistMember?.verified) {
          setMember(data.waitlistMember);
        }
        if (typeof data?.waitlistCount === "number") {
          setWaitlistCount(data.waitlistCount);
        }
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      setStatus("error");
      setFeedback("Please enter a valid email address.");
      return;
    }

    setStatus("loading");
    setFeedback("");

    try {
      const params = new URLSearchParams(window.location.search);
      trackClientFunnelEvent("waitlist_cta_clicked", "form");
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmed,
          website,
          source,
          utmSource: params.get("utm_source") || undefined,
          utmMedium: params.get("utm_medium") || undefined,
          utmCampaign: params.get("utm_campaign") || undefined,
          utmContent: params.get("utm_content") || undefined,
          utmTerm: params.get("utm_term") || undefined,
          refCode: params.get("ref") || undefined,
          visitorId: getOrCreateClientVisitorId() || undefined,
          referrer: document.referrer || undefined,
          marketingConsent: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setFeedback(data?.error || "Unable to join the waitlist right now.");
        return;
      }

      if (data?.alreadyConfirmed && data?.waitlistMember?.verified) {
        setMember(data.waitlistMember);
        setAlreadyOnList(true);
        setStatus("idle");
        setEmail("");
        return;
      }

      setStatus("success");
      setFeedback(
        data?.message ||
          "Check your inbox for a verification link to confirm your waitlist spot."
      );
      setEmail("");
    } catch {
      setStatus("error");
      setFeedback("Network error. Please check your connection and try again.");
    }
  }

  async function handleCopyReferral() {
    if (!member?.referralUrl) return;
    try {
      await navigator.clipboard.writeText(member.referralUrl);
      setCopied(true);
      trackClientFunnelEvent("referral_link_copied", "waitlist_card");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  }

  if (member?.verified) {
    return (
      <div
        className={`w-full ${
          compact ? "max-w-md" : "max-w-lg"
        } rounded-2xl border border-black/[0.1] bg-white p-5 text-left shadow-sm ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-[#0E684E]">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-[#111315]">
              {alreadyOnList
                ? "You\u2019re already part of the waitlist."
                : "You\u2019re on the list."}
            </span>
          </div>
          {member.queuePosition !== null && (
            <span className="rounded-full border border-emerald-600/20 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#0E684E]">
              Place #{member.queuePosition}
              {member.referralCount > 0 ? ` · ${member.referralCount} referred` : ""}
            </span>
          )}
        </div>

        <p className="mt-2 text-[13.5px] leading-relaxed text-[#4C4F4A]">
          {member.status === "APPROVED" || member.status === "INVITED" || member.status === "ACTIVATED"
            ? "Your beta access is approved. Check your inbox for your workspace link or sign in with Google."
            : "We'll email you the moment your beta batch opens. Want in sooner? Share your link — every verified signup moves you up."}
        </p>

        {member.referralUrl && (
          <div className="mt-3.5 space-y-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-black/[0.1] bg-[#F7F6F1] p-1.5 pl-3">
              <input
                type="text"
                readOnly
                value={member.referralUrl}
                aria-label="Your Wakeup referral link"
                className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-[#111315] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCopyReferral()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#111315] px-3 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#1f2326] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>

            {member.shareUrls && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={member.shareUrls.x}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackClientFunnelEvent("social_share_clicked", "x", {
                      sharePlatform: "x",
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#111315] transition hover:bg-[#F7F8F7]"
                >
                  <Share2 className="h-3 w-3 text-[#0E684E]" />
                  <span>Post on X</span>
                </a>
                <a
                  href={member.shareUrls.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackClientFunnelEvent("social_share_clicked", "linkedin", {
                      sharePlatform: "linkedin",
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.12] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#111315] transition hover:bg-[#F7F8F7]"
                >
                  <Share2 className="h-3 w-3 text-[#0E684E]" />
                  <span>Post on LinkedIn</span>
                </a>
                <button
                  type="button"
                  onClick={() => setMember(null)}
                  className="ml-auto text-[11.5px] text-[#6F746C] underline underline-offset-2 hover:text-[#111315] cursor-pointer"
                >
                  Use another email
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      {status === "success" ? (
        <div
          role="status"
          className={`rounded-2xl border border-emerald-600/20 bg-white p-4 text-left shadow-sm ${
            compact ? "max-w-md" : "max-w-lg"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0E684E]" />
            <div className="space-y-1">
              <div className="text-[14.5px] font-semibold text-[#111315]">
                Check your inbox to verify your email
              </div>
              <p className="text-[13px] leading-relaxed text-[#4C4F4A]">
                {feedback} Clicking that link confirms your waitlist spot and unlocks your personal referral link.
              </p>
              <button
                type="button"
                onClick={() => setStatus("idle")}
                className="pt-1 text-[12px] font-medium text-[#0E684E] underline underline-offset-2 cursor-pointer"
              >
                Submit a different email
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="w-full">
          {/* Honeypot */}
          <input
            type="text"
            name="website"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="hidden"
          />

          <div
            className={`flex flex-col gap-2 sm:flex-row sm:items-center rounded-2xl border border-black/[0.12] bg-white p-1.5 shadow-sm focus-within:border-[#0E684E] focus-within:ring-2 focus-within:ring-[#0E684E]/15 transition ${
              compact ? "max-w-md" : "max-w-lg"
            }`}
          >
            <div className="flex flex-1 items-center gap-2.5 pl-3 pr-2">
              <Mail className="h-4 w-4 shrink-0 text-[#6F746C]" />
              <input
                id={inputId}
                type="email"
                name="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (status === "error") setStatus("idle");
                }}
                placeholder="you@domain.com"
                aria-label="Email address for Wakeup waitlist"
                disabled={status === "loading"}
                required
                style={{ colorScheme: "light" }}
                className="w-full bg-transparent py-2 text-[14.5px] text-[#111315] caret-[#111315] placeholder:text-[#8E938B] focus:outline-none [&:-webkit-autofill]:[-webkit-text-fill-color:#111315] [&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_#ffffff]"
              />
            </div>

            <button
              type="submit"
              disabled={status === "loading"}
              className="inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-xl bg-[#111315] px-5 py-2.5 text-[14px] font-medium text-white transition hover:bg-[#1f2326] disabled:opacity-60 cursor-pointer"
            >
              {status === "loading" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Joining...</span>
                </>
              ) : (
                <>
                  <span>Join Wakeup</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {status === "error" && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-rose-600/20 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700 max-w-lg"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      {showSocialProof ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5 text-[12.5px] text-[#4C4F4A]">
          <div className="flex items-center -space-x-2" aria-hidden="true">
            {STACKED_AVATARS.map((src) => (
              <Image
                key={src}
                src={src}
                alt=""
                width={26}
                height={26}
                className="h-[26px] w-[26px] rounded-full object-cover ring-2 ring-white shadow-xs"
              />
            ))}
          </div>
          <span>
            <strong className="font-semibold text-[#111315]">
              {Math.max(100, waitlistCount ?? 0).toLocaleString()}+
            </strong>{" "}
            builders already on the waitlist
          </span>
        </div>
      ) : (
        <p className="mt-2.5 text-[12px] text-[#6F746C]">
          Private beta · Enter your email to request early access.
        </p>
      )}
    </div>
  );
}
