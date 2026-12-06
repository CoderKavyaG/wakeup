"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, Loader2 } from "lucide-react";

function UnsubscribeContent() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">(
    token ? "idle" : "error"
  );
  const [errorMsg, setErrorMsg] = useState(token ? "" : "Missing unsubscribe token.");

  async function handleConfirm() {
    setState("loading");
    try {
      const res = await fetch("/api/waitlist/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setState("done");
      } else {
        setState("error");
        setErrorMsg(data?.error || "Unable to unsubscribe with this link.");
      }
    } catch {
      setState("error");
      setErrorMsg("Network error. Please try again.");
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F8F7] text-[#111315] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-white p-8 shadow-sm">
        {state === "idle" && (
          <>
            <h1 className="text-xl font-semibold tracking-tight">
              Unsubscribe from Wakeup emails
            </h1>
            <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#4C4F4A]">
              Click below to opt out of future Wakeup waitlist and launch updates.
            </p>
            <button
              type="button"
              onClick={handleConfirm}
              className="mt-6 inline-flex items-center justify-center rounded-xl bg-[#111315] px-4 py-2.5 text-sm font-medium text-white cursor-pointer"
            >
              Confirm unsubscribe
            </button>
          </>
        )}

        {state === "loading" && (
          <div className="flex items-center gap-3 text-sm text-[#4C4F4A]">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Updating your preferences...</span>
          </div>
        )}

        {state === "done" && (
          <>
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-[#0E684E]">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">
              You have been unsubscribed
            </h1>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#4C4F4A]">
              You will no longer receive Wakeup waitlist or campaign emails.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex items-center justify-center rounded-xl border border-black/10 px-4 py-2.5 text-sm font-medium"
            >
              Return to Wakeup
            </Link>
          </>
        )}

        {state === "error" && (
          <>
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-700">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">
              Unsubscribe failed
            </h1>
            <p className="mt-2 text-[14.5px] text-[#4C4F4A]">{errorMsg}</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function WaitlistUnsubscribePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F7F8F7]" />}>
      <UnsubscribeContent />
    </Suspense>
  );
}
