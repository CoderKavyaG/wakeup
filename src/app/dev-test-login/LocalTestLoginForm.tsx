"use client";

import React, { useState } from "react";
import { signIn } from "next-auth/react";

export function LocalTestLoginForm({
  defaultEmail,
  label,
}: {
  defaultEmail: string;
  label: string;
}) {
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await signIn("local-test", {
        email,
        password,
        redirect: false,
        callbackUrl: "/dashboard",
      });
      if (!res || res.error) {
        setError("Invalid local test credentials.");
        setLoading(false);
        return;
      }
      window.location.href = res.url || "/dashboard";
    } catch {
      setError("Failed to sign in.");
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#070709] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d0d10] p-6 space-y-4">
        <div className="space-y-1">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-400">
            Local Development Only
          </p>
          <h1 className="text-lg font-medium text-white">Test Identity Sign-In</h1>
          <p className="text-xs text-zinc-400">
            Identity: <span className="font-mono text-zinc-200">{label}</span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <label className="block font-mono text-[11px] text-zinc-400" htmlFor="test-email">
              Email
            </label>
            <input
              id="test-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-sm text-white outline-none focus:border-emerald-400/50"
            />
          </div>

          <div className="space-y-1">
            <label className="block font-mono text-[11px] text-zinc-400" htmlFor="test-password">
              Password
            </label>
            <input
              id="test-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="WAKEUP_TEST_USER_PASSWORD"
              className="w-full rounded-lg border border-white/10 bg-[#070709] px-3 py-2 text-sm text-white outline-none focus:border-emerald-400/50"
            />
          </div>

          {error && (
            <p className="text-xs text-red-400" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-500/90 hover:bg-emerald-500 text-black font-medium text-sm py-2 transition disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign in as Test User"}
          </button>
        </form>
      </div>
    </main>
  );
}
