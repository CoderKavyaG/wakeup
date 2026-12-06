"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { CheckCircle2, AlertCircle, Loader2, ShieldCheck } from "lucide-react";

export default function InviteRedeemPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { data: session, status } = useSession();
  const token = params?.token || "";
  const [state, setState] = useState<"idle" | "redeeming" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const attemptedRef = useRef<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated" || !token || attemptedRef.current === token) return;
    attemptedRef.current = token;
    fetch("/api/invites/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setState("success");
          setTimeout(() => router.replace("/dashboard"), 900);
        } else {
          setState("error");
          setErrorMsg(data?.error || "Unable to redeem this invitation.");
        }
      })
      .catch(() => {
        setState("error");
        setErrorMsg("Network error while redeeming invitation.");
      });
  }, [status, token, router]);

  return (
    <div className="min-h-screen bg-[#070709] text-white flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0d0d10] p-7 shadow-2xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Private Beta Invitation</span>
        </div>

        {status === "loading" || state === "redeeming" ? (
          <div className="mt-6 flex items-center gap-3 text-sm text-white/75">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
            <span>Activating your private-beta access...</span>
          </div>
        ) : status === "unauthenticated" ? (
          <>
            <h1 className="mt-5 text-2xl font-semibold tracking-tight">
              Accept your Wakeup invitation
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-white/65">
              Sign in with the exact Google account that received this invitation
              to activate your workspace.
            </p>
            <button
              type="button"
              onClick={() =>
                void signIn("google", { callbackUrl: `/invite/${encodeURIComponent(token)}` })
              }
              className="mt-6 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-black hover:bg-emerald-400 cursor-pointer"
            >
              Continue with Google
            </button>
          </>
        ) : state === "success" ? (
          <>
            <div className="mt-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold">Access granted</h1>
            <p className="mt-2 text-sm text-white/65">
              Redirecting you to your Wakeup workspace...
            </p>
          </>
        ) : (
          <>
            <div className="mt-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h1 className="mt-4 text-xl font-semibold">Invitation could not be redeemed</h1>
            <p className="mt-2 text-sm leading-relaxed text-white/65">
              {errorMsg}
            </p>
            {session?.user?.email && (
              <p className="mt-3 text-xs font-mono text-white/45">
                Signed in as: {session.user.email}
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <Link
                href="/beta-access"
                className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-[#141417] px-4 py-2 text-sm font-medium text-white"
              >
                Account status
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-xl border border-white/10 px-4 py-2 text-sm text-white/70"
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
