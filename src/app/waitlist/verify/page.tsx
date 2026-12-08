"use client";

import React, { Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";

function VerifyContent() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") || "";
  const attemptedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      router.replace("/");
      return;
    }
    if (attemptedRef.current === token) return;
    attemptedRef.current = token;

    fetch("/api/waitlist/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(() => {
        router.replace("/");
      })
      .catch(() => {
        router.replace("/");
      });
  }, [token, router]);

  return (
    <div className="min-h-screen bg-[#F5F3ED] text-[#111315] flex items-center justify-center px-4 py-12">
      <div className="flex items-center gap-3 rounded-2xl border border-black/[0.08] bg-white px-6 py-4 text-sm text-[#4C4F4A] shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-[#0E684E]" />
        <span>Verifying your email and returning you to Wakeup...</span>
      </div>
    </div>
  );
}

export default function WaitlistVerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F5F3ED]" />}>
      <VerifyContent />
    </Suspense>
  );
}
