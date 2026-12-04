"use client";

import React, { useState } from "react";

type ModeOption = "none" | "byok";
type ProviderOption = "auto" | "groq" | "openrouter";

export function AiControlSection() {
  const [mode, setMode] = useState<ModeOption>("none");
  const [provider, setProvider] = useState<ProviderOption>("auto");
  const [consent, setConsent] = useState(false);

  const isByok = mode === "byok";

  return (
    <section
      id="privacy"
      className="scroll-mt-16 w-full border-b border-[#171916]/10 bg-[#F4F1EA]"
    >
      <div className="mx-auto grid max-w-[1320px] grid-cols-1 border-x border-[#171916]/10 lg:grid-cols-2">
        {/* Left Warm Stone Editorial Ledger */}
        <div className="border-b border-[#171916]/12 bg-[#F7F5EE] px-5 py-16 sm:px-8 lg:border-b-0 lg:border-r lg:px-12 lg:py-24">
          <h2 className="font-[family-name:var(--font-display)] text-[clamp(2rem,3.9vw,3.15rem)] font-medium leading-[1.06] tracking-[-0.032em] text-[#171916]">
            Use AI when you want it. Never because you have to.
          </h2>
          <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-[#4C4F4A]">
            Wakeup runs core project, focus, and machine workflows without an API key. Turn on BYOK only when you choose to configure your own provider credentials.
          </p>

          <dl className="mt-12 divide-y divide-[#171916]/12 border-y border-[#171916]/12">
            <div className="py-5">
              <dt className="text-[15px] font-semibold text-[#171916]">
                No-AI mode is complete on its own
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-[#5A5D57]">
                Projects OS, deterministic task capture, Cockpit search, and Machine Control run without making any external AI provider calls.
              </dd>
            </div>
            <div className="py-5">
              <dt className="text-[15px] font-semibold text-[#171916]">
                User-configured BYOK credentials
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-[#5A5D57]">
                Supply your own Groq or OpenRouter key and choose your preferred provider cleanly in workspace settings.
              </dd>
            </div>
            <div className="py-5">
              <dt className="text-[15px] font-semibold text-[#171916]">
                Explicit workspace-code consent
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-[#5A5D57]">
                Local workspace code context requires an explicit user consent toggle before any BYOK AI feature can access it.
              </dd>
            </div>
          </dl>
        </div>

        {/* Right Forest-Obsidian Optical Aperture Interactive Stage */}
        <div className="flex flex-col justify-between bg-[#151815] px-5 py-16 text-[#FCFBF8] sm:px-8 lg:px-12 lg:py-24">
          <div className="flex flex-col gap-3 border-b border-white/12 pb-4 sm:flex-row sm:items-center sm:justify-between sm:pb-6">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setMode("none")}
                className={`border-b-2 py-2 sm:py-0 sm:-mb-6 sm:pb-6 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2] ${
                  !isByok
                    ? "border-[#62D9B2] text-white"
                    : "border-transparent text-white/60 hover:text-white"
                }`}
              >
                No-AI mode
              </button>
              <button
                type="button"
                onClick={() => setMode("byok")}
                className={`border-b-2 py-2 sm:py-0 sm:-mb-6 sm:pb-6 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2] ${
                  isByok
                    ? "border-[#62D9B2] text-white"
                    : "border-transparent text-white/60 hover:text-white"
                }`}
              >
                BYOK mode
              </button>
            </div>

            <span className="font-mono text-xs text-[#62D9B2]">
              {isByok ? "User key · Explicit consent" : "External AI calls: 0"}
            </span>
          </div>

          {/* Geometric Optical Aperture SVG Diagram */}
          <div className="my-10 flex items-center justify-center">
            <svg
              width="240"
              height="220"
              viewBox="0 0 240 220"
              fill="none"
              aria-hidden="true"
              className="overflow-visible"
            >
              <circle
                cx="120"
                cy="110"
                r="92"
                stroke={isByok ? "rgba(98,217,178,0.45)" : "rgba(255,255,255,0.14)"}
                strokeWidth="1"
              />
              <polygon
                points="120,26 196,158 44,158"
                stroke={isByok ? "#62D9B2" : "rgba(255,255,255,0.22)"}
                strokeWidth="1.4"
                fill={isByok ? "rgba(16,181,126,0.12)" : "rgba(255,255,255,0.02)"}
                className="transition-all duration-500"
              />
              <polygon
                points={isByok ? "120,56 168,142 72,142" : "120,96 134,120 106,120"}
                stroke={isByok ? "#FCFBF8" : "rgba(255,255,255,0.35)"}
                strokeWidth="1.2"
                fill={isByok ? "rgba(98,217,178,0.24)" : "rgba(255,255,255,0.06)"}
                className="transition-all duration-500"
              />
              <circle
                cx="120"
                cy="112"
                r={isByok ? 8 : 4}
                fill={isByok ? "#62D9B2" : "rgba(255,255,255,0.35)"}
                className="transition-all duration-500"
              />
            </svg>
          </div>

          {/* Policy State Details (No Nested Cards) */}
          <div className="border-t border-white/12 pt-6">
            {!isByok ? (
              <p className="text-sm leading-relaxed text-white/70">
                Active right after Google sign-in. Deterministic Focus capture, Projects OS, Cockpit navigation, and paired Machine Control all function with no API key configured.
              </p>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <span className="text-sm font-medium text-white">
                    Provider preference
                  </span>
                  <div className="flex items-center gap-5 border-b border-white/15">
                    {(
                      [
                        { id: "auto", label: "Auto" },
                        { id: "groq", label: "Groq" },
                        { id: "openrouter", label: "OpenRouter" },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setProvider(p.id)}
                        className={`-mb-px border-b-2 pb-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2] ${
                          provider === p.id
                            ? "border-[#62D9B2] text-white"
                            : "border-transparent text-white/60 hover:text-white"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-white">
                      Workspace-code consent
                    </div>
                    <div className="text-xs text-white/65">
                      {consent
                        ? "Opted in: BYOK features may inspect approved local workspace code."
                        : "Locked: workspace source files are not shared with external providers."}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Toggle workspace-code consent"
                    aria-checked={consent}
                    onClick={() => setConsent((v) => !v)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                      consent ? "bg-[#10B57E]" : "bg-white/20"
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                        consent ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
