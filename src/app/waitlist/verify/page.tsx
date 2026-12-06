"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

function VerifyContent() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [state, setState] = useState<"loading" | "verified" | "error">(
    token ? "loading" : "error"
  );
  const [errorMsg, setErrorMsg] = useState(
    token ? "" : "Missing verification token."
  );

  const attemptedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token || attemptedRef.current === token) return;
    attemptedRef.current = token;
    fetch("/api/waitlist/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setState("verified");
        } else {
          setState("error");
          setErrorMsg(data?.error || "This verification link is invalid or expired.");
        }
      })
      .catch(() => {
        setState("error");
        setErrorMsg("Network error while verifying your email.");
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#111315] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-white p-8 shadow-sm">
        {state === "loading" && (
          <div className="flex items-center gap-3 text-sm text-[#4C4F4A]">
            <Loader2 className="h-5 w-5 animate-spin text-[#0E684E]" />
            <span>Confirming your email address...</span>
          </div>
        )}

        {state === "verified" && (
          <>
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-[#0E684E]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">
              You&apos;re on the Wakeup waitlist.
            </h1>
            <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
              Your email is confirmed. Wakeup is in private beta and invitations
              are sent gradually. Follow{" "}
              <a
                href="https://x.com/goelsahhab"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#0E684E] underline underline-offset-4"
              >
                @goelsahhab
              </a>{" "}
              on X while we build.
            </p>
            <div className="mt-6">
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-xl bg-[#111315] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1f2326]"
              >
                Return to Wakeup
              </Link>
            </div>
          </>
        )}

        {state === "error" && (
          <>
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-700">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">
              Verification unsuccessful
            </h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#4C4F4A]">
              {errorMsg}
            </p>
            <div className="mt-6 flex gap-3">
              <Link
                href="/waitlist"
                className="inline-flex items-center justify-center rounded-xl bg-[#111315] px-4 py-2.5 text-sm font-medium text-white"
              >
                Request a new link
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-xl border border-black/10 px-4 py-2.5 text-sm font-medium text-[#111315]"
              >
                Home
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function WaitlistVerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F7F8F7]" />}>
      <VerifyContent />
    </Suspense>
  );
}
