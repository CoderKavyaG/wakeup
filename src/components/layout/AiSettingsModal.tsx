"use client";

import React, { useEffect, useState } from "react";
import { X, Brain, Key, Shield, Trash2, Check, Loader2 } from "lucide-react";
import { useBootstrapStore } from "@/store/useBootstrapStore";

interface AiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AiSettingsModal({ isOpen, onClose }: AiSettingsModalProps) {
  const ai = useBootstrapStore((s) => s.ai);
  const bootstrap = useBootstrapStore((s) => s.bootstrap);

  const [mode, setMode] = useState<"none" | "byok">(ai?.mode ?? "none");
  const [providerPreference, setProviderPreference] = useState<"auto" | "groq" | "openrouter">(
    ai?.providerPreference ?? "auto"
  );
  const [allowWorkspaceCode, setAllowWorkspaceCode] = useState<boolean>(
    ai?.allowWorkspaceCode ?? false
  );
  const [groqKey, setGroqKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<"groq" | "openrouter" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode(ai?.mode ?? "none");
    setProviderPreference(ai?.providerPreference ?? "auto");
    setAllowWorkspaceCode(ai?.allowWorkspaceCode ?? false);
    setGroqKey("");
    setOpenrouterKey("");
    setError(null);
    setSavedNotice(null);
  }, [isOpen, ai]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(null);

    try {
      const payload: Record<string, unknown> = {
        aiMode: mode,
        aiProviderPreference: providerPreference,
        aiAllowWorkspaceCode: allowWorkspaceCode,
      };
      if (groqKey.trim()) payload.groqApiKey = groqKey.trim();
      if (openrouterKey.trim()) payload.openrouterApiKey = openrouterKey.trim();

      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to save AI settings");
      }

      setGroqKey("");
      setOpenrouterKey("");
      await bootstrap(true);
      setSavedNotice("AI settings saved.");
    } catch (err: any) {
      setError(err.message || "Failed to save AI settings");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveKey = async (type: "groq" | "openrouter") => {
    setRemoving(type);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await fetch(`/api/auth/token?type=${type}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to remove ${type} key`);
      }
      await bootstrap(true);
      setSavedNotice(`${type === "groq" ? "Groq" : "OpenRouter"} key removed.`);
    } catch (err: any) {
      setError(err.message || "Failed to remove key");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#0f0f11] border border-white/10 rounded-xl shadow-2xl overflow-hidden">
        <div className="h-[1.5px] bg-gradient-to-r from-transparent via-primary/40 to-transparent" />

        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-primary" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-white font-mono">
              AI &amp; Intelligence Settings
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-white/50 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Close AI Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {/* Mode Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 font-mono">
                Intelligence Mode
              </span>
              <div className="flex items-center bg-black/40 p-0.5 rounded-full border border-white/5 shadow-inner">
                <button
                  type="button"
                  onClick={() => setMode("none")}
                  className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    mode === "none"
                      ? "bg-white text-black shadow-sm"
                      : "text-white/50 hover:text-white"
                  }`}
                >
                  No-AI
                </button>
                <button
                  type="button"
                  onClick={() => setMode("byok")}
                  className={`px-3 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    mode === "byok"
                      ? "bg-white text-black shadow-sm"
                      : "text-white/50 hover:text-white"
                  }`}
                >
                  Bring Your Own Key
                </button>
              </div>
            </div>
            <p className="text-xs text-white/50 leading-relaxed">
              {mode === "none"
                ? "All deterministic Wakeup features remain active with zero external AI calls. Saved keys are preserved."
                : "Uses only your configured, encrypted API keys. Never falls back to another provider."}
            </p>
          </div>

          {mode === "byok" && (
            <div className="space-y-4 pt-2 border-t border-white/[0.06]">
              {/* Provider Preference */}
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 font-mono">
                  Provider Preference
                </span>
                <div className="flex items-center bg-black/40 p-0.5 rounded-full border border-white/5 shadow-inner">
                  {(["auto", "groq", "openrouter"] as const).map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => setProviderPreference(pref)}
                      className={`px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        providerPreference === pref
                          ? "bg-white text-black shadow-sm"
                          : "text-white/50 hover:text-white"
                      }`}
                    >
                      {pref}
                    </button>
                  ))}
                </div>
              </div>

              {/* Groq Key */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-white/60 font-mono flex items-center gap-1.5">
                    <Key className="w-3 h-3 text-amber-400" />
                    Groq API Key
                  </label>
                  <div className="flex items-center gap-2">
                    {ai?.hasGroqApiKey ? (
                      <>
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
                          Saved
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveKey("groq")}
                          disabled={removing === "groq"}
                          className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="text-[9px] font-mono uppercase text-white/30">Not set</span>
                    )}
                  </div>
                </div>
                <input
                  type="password"
                  value={groqKey}
                  onChange={(e) => setGroqKey(e.target.value)}
                  placeholder={ai?.hasGroqApiKey ? "Enter new key to replace saved Groq key" : "gsk_..."}
                  className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/10 text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-white/25 font-mono"
                />
              </div>

              {/* OpenRouter Key */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-white/60 font-mono flex items-center gap-1.5">
                    <Key className="w-3 h-3 text-violet-400" />
                    OpenRouter API Key
                  </label>
                  <div className="flex items-center gap-2">
                    {ai?.hasOpenrouterApiKey ? (
                      <>
                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
                          Saved
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveKey("openrouter")}
                          disabled={removing === "openrouter"}
                          className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="text-[9px] font-mono uppercase text-white/30">Not set</span>
                    )}
                  </div>
                </div>
                <input
                  type="password"
                  value={openrouterKey}
                  onChange={(e) => setOpenrouterKey(e.target.value)}
                  placeholder={
                    ai?.hasOpenrouterApiKey
                      ? "Enter new key to replace saved OpenRouter key"
                      : "sk-or-v1-..."
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#141417] border border-white/10 text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-white/25 font-mono"
                />
              </div>
            </div>
          )}

          {/* Workspace Code Consent */}
          <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.06] flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                Workspace Code Sharing Consent
              </div>
              <p className="text-[11px] text-white/50 leading-relaxed">
                Allow sending local workspace code snippets or folder structure to your selected AI provider for Cockpit code review and context generation. `.env` and key files are always excluded.
              </p>
            </div>
            <input
              type="checkbox"
              checked={allowWorkspaceCode}
              onChange={(e) => setAllowWorkspaceCode(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#7C5CFC] cursor-pointer shrink-0"
              aria-label="Workspace Code Sharing Consent"
            />
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
              {error}
            </div>
          )}
          {savedNotice && (
            <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              {savedNotice}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs text-white/60 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
