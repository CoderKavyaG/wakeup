"use client";

import React, { useState } from "react";
import { ArrowRight, CheckCircle2, AlertCircle, Loader2, Mail } from "lucide-react";
import { trackClientFunnelEvent, getOrCreateClientVisitorId } from "@/components/AnalyticsWithPrivacy";

interface WaitlistSignupFormProps {
  source?: string;
  compact?: boolean;
  className?: string;
}

export function WaitlistSignupForm({
  source = "landing",
  compact = false,
  className = "",
}: WaitlistSignupFormProps) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [feedback, setFeedback] = useState("");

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

      setStatus("success");
      setFeedback(
        data?.message ||
          "Check your inbox for a confirmation link to complete your waitlist signup."
      );
      setEmail("");
    } catch {
      setStatus("error");
      setFeedback("Network error. Please check your connection and try again.");
    }
  }

  return (
    <div className={className}>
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
                <span>Join the waitlist</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </form>

      {status === "success" && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-600/20 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-[#0E684E] max-w-lg"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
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

      <p className="mt-2.5 text-[12px] text-[#6F746C]">
        Private beta · Joining the waitlist does not create immediate workspace access.
      </p>
    </div>
  );
}
