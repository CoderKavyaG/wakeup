"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Server,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Download,
  Clock,
  RefreshCw,
} from "lucide-react";

type PairStep = "not_installed" | "ready" | "expired" | "waiting_connect" | "connected";

function PairMachineContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlCode = (searchParams.get("code") || "").trim().toUpperCase();

  const [step, setStep] = useState<PairStep>(urlCode ? "ready" : "not_installed");
  const [code, setCode] = useState(urlCode);
  const [displayName, setDisplayName] = useState("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pairedMachine, setPairedMachine] = useState<{
    id: string;
    displayName: string;
    hostname: string;
  } | null>(null);

  // Check code status & pre-fill hostname if code came from Companion URL
  useEffect(() => {
    if (!urlCode) return;
    let active = true;
    fetch(`/api/machines/pair/status?code=${encodeURIComponent(urlCode)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.displayName && !displayName) setDisplayName(data.displayName);
        if (data.expiresAt) setExpiresAt(data.expiresAt);
        if (data.expired) setStep("expired");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [urlCode]);

  // Live countdown timer for pairing expiry
  useEffect(() => {
    if (!expiresAt || step !== "ready") return;
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff === 0) setStep("expired");
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, step]);

  // Poll /api/machines after approval until companion connects to Gateway
  useEffect(() => {
    if (step !== "waiting_connect" || !pairedMachine) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/machines", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const found = (data.machines || []).find((m: any) => m.id === pairedMachine.id);
        if (active && found?.online) {
          setStep("connected");
        }
      } catch {}
    };
    void poll();
    const interval = setInterval(poll, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [step, pairedMachine]);

  const handleApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/machines/pair/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          displayName: displayName.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 410 || data.code === "expired") {
        setStep("expired");
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || "Failed to pair machine");
      }
      setPairedMachine(data.machine);
      setStep("waiting_connect");
    } catch (err: any) {
      setError(err?.message || "Failed to approve pairing");
    } finally {
      setLoading(false);
    }
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen bg-[#070709] text-white flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-[#0f0f11] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-5 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-primary/50 to-transparent" />

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
            <Server className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight">
              {step === "not_installed"
                ? "Connect Your Computer"
                : step === "connected"
                ? `${pairedMachine?.displayName || "Computer"} Connected`
                : "Pair Your Computer"}
            </h1>
            <p className="text-xs text-white/50">
              {step === "not_installed"
                ? "See your running projects, processes, and active ports"
                : "Link your Wakeup Companion securely to your account"}
            </p>
          </div>
        </div>

        {/* STATE 1: Companion not installed */}
        {step === "not_installed" && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2.5 text-xs text-white/70">
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-primary/20 text-primary font-mono text-[10px] font-bold flex items-center justify-center shrink-0">1</span>
                <span>Install and start Wakeup Companion on your computer</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-primary/20 text-primary font-mono text-[10px] font-bold flex items-center justify-center shrink-0">2</span>
                <span>Generate a pairing code from the companion</span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full bg-primary/20 text-primary font-mono text-[10px] font-bold flex items-center justify-center shrink-0">3</span>
                <span>Enter the code here — your PC stays connected automatically</span>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-black/40 border border-white/[0.06] space-y-1">
              <div className="text-[9px] font-mono uppercase text-white/40 flex items-center gap-1.5">
                <Download className="w-3 h-3 text-amber-400" /> Windows Companion (Dev CLI)
              </div>
              <code className="text-[11px] font-mono text-amber-300 block select-all">
                node wakeup-agent/index.js --pair
              </code>
            </div>

            <Button
              onClick={() => setStep("ready")}
              className="w-full h-10 bg-primary hover:bg-primary/90 text-white font-semibold cursor-pointer"
            >
              Already Installed — Pair a Computer
            </Button>
          </div>
        )}

        {/* STATE 2: Waiting for pairing input */}
        {step === "ready" && (
          <form onSubmit={handleApprove} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-mono uppercase tracking-wider text-white/50">
                  Pairing Code
                </label>
                {secondsLeft !== null && (
                  <span className="text-[10px] font-mono text-amber-300 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Expires in {formatCountdown(secondsLeft)}
                  </span>
                )}
              </div>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="WKUP-XXXXXX"
                className="h-10 font-mono text-sm tracking-widest uppercase bg-black/40 border-white/10 text-white"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-mono uppercase tracking-wider text-white/50">
                Computer Name
              </label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Kavya's Windows PC"
                className="h-9 text-xs bg-black/40 border-white/10 text-white"
              />
            </div>

            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.06] flex items-start gap-2.5 text-[11px] text-white/55">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Only approve codes generated by a computer you physically control. You can revoke access anytime.
              </span>
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep("not_installed")}
                className="border-white/10 bg-white/5 hover:bg-white/10 text-white"
              >
                Back
              </Button>
              <Button
                type="submit"
                disabled={loading || !code.trim()}
                className="flex-1 h-10 bg-primary hover:bg-primary/90 text-white font-semibold cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  "Connect Computer"
                )}
              </Button>
            </div>
          </form>
        )}

        {/* STATE 3: Pairing expired */}
        {step === "expired" && (
          <div className="space-y-4 py-2 text-center">
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-1.5">
              <AlertCircle className="w-6 h-6 text-amber-400 mx-auto" />
              <div className="text-sm font-semibold text-amber-300">Pairing Code Expired</div>
              <p className="text-xs text-white/60">
                Generate a new pairing code from Wakeup Companion and enter it below.
              </p>
            </div>
            <Button
              onClick={() => {
                setCode("");
                setExpiresAt(null);
                setSecondsLeft(null);
                setError(null);
                setStep("ready");
              }}
              className="w-full bg-white text-black hover:bg-white/90 font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-2" />
              Try Again
            </Button>
          </div>
        )}

        {/* STATE 4: Approved, waiting for companion to connect */}
        {step === "waiting_connect" && (
          <div className="space-y-4 py-2">
            <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-start gap-3">
              <Loader2 className="w-5 h-5 text-sky-400 shrink-0 mt-0.5 animate-spin" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-sky-300">
                  {pairedMachine?.displayName} Paired
                </div>
                <p className="text-xs text-white/60">
                  Waiting for your computer to complete its outbound Gateway handshake...
                </p>
              </div>
            </div>
            <Button
              onClick={() => router.push("/dashboard")}
              variant="outline"
              className="w-full border-white/10 bg-white/5 hover:bg-white/10 text-white"
            >
              View Machine Control
            </Button>
          </div>
        )}

        {/* STATE 5: Connected */}
        {step === "connected" && (
          <div className="space-y-4 py-2">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-emerald-300">
                  {pairedMachine?.displayName} is Connected
                </div>
                <p className="text-xs text-white/60">
                  Your computer is online and ready to use with Wakeup.
                </p>
              </div>
            </div>
            <Button
              onClick={() => router.push("/dashboard")}
              className="w-full bg-white text-black hover:bg-white/90 font-semibold cursor-pointer"
            >
              Open Machine Control
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PairMachinePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070709]" />}>
      <PairMachineContent />
    </Suspense>
  );
}
