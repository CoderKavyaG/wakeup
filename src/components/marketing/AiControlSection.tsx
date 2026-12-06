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
      className="scroll-mt-16 w-full border-b border-black/[0.07] bg-[#F7F8F7]"
    >
      <div className="mx-auto grid max-w-[1280px] grid-cols-1 border-x border-black/[0.06] lg:grid-cols-2">
        {/* Left Clean Stone Editorial Ledger */}
        <div className="border-b border-black/[0.08] bg-[#F7F8F7] px-4 py-20 sm:px-8 sm:py-24 lg:border-b-0 lg:border-r lg:px-10 lg:py-28">
          <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
            03 · Intelligence &amp; Privacy
          </p>
          <h2 className="font-[family-name:var(--font-display)] text-[clamp(1.95rem,3.6vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[#111315]">
            Use AI when you want it. Never because you have to.
          </h2>
          <p className="mt-5 max-w-[48ch] text-[16px] leading-[1.65] text-[#4C4F4A]">
            Wakeup runs core project, focus, and machine workflows without an API key. Turn on BYOK only when you choose to configure your own provider credentials.
          </p>

          <dl className="mt-12 divide-y divide-black/[0.08] border-y border-black/[0.08]">
            <div className="py-5">
              <dt className="text-[15px] font-semibold text-[#111315]">
                No-AI mode is complete on its own
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-[#5A5D57]">
                Projects OS, task capture, Cockpit search, and Machine Control run without making any external AI provider calls.
              </dd>
            </div>
            <div className="py-5">
              <dt className="text-[15px] font-semibold text-[#111315]">
                User-configured BYOK credentials
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-[#5A5D57]">
                Supply your own Groq or OpenRouter key and choose your preferred provider cleanly in workspace settings.
              </dd>
            </div>
            <div className="py-5">
              <dt className="text-[15px] font-semibold text-[#111315]">
                Explicit workspace-code consent
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-[#5A5D57]">
                Local workspace code context requires an explicit user consent toggle before any BYOK AI feature can access it.
              </dd>
            </div>
          </dl>
        </div>

        {/* Right Solid Dark Obsidian Interactive Stage */}
        <div className="flex flex-col justify-between bg-[#0F1115] px-5 py-20 text-[#F4F4F5] sm:px-8 sm:py-24 lg:px-12 lg:py-28">
          <div className="flex flex-col gap-3 border-b border-white/12 pb-4 sm:flex-row sm:items-center sm:justify-between sm:pb-6">
            <div className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => setMode("none")}
                className={`border-b-2 py-2 sm:py-0 sm:-mb-6 sm:pb-6 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B57E] ${
                  !isByok
                    ? "border-[#10B57E] text-white"
                    : "border-transparent text-white/55 hover:text-white"
                }`}
              >
                No-AI mode
              </button>
              <button
                type="button"
                onClick={() => setMode("byok")}
                className={`border-b-2 py-2 sm:py-0 sm:-mb-6 sm:pb-6 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B57E] ${
                  isByok
                    ? "border-[#10B57E] text-white"
                    : "border-transparent text-white/55 hover:text-white"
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
                stroke={isByok ? "rgba(16,181,126,0.5)" : "rgba(255,255,255,0.16)"}
                strokeWidth="1"
              />
              <polygon
                points="120,26 196,158 44,158"
                stroke={isByok ? "#10B57E" : "rgba(255,255,255,0.28)"}
                strokeWidth="1.4"
                fill={isByok ? "rgba(16,181,126,0.12)" : "rgba(255,255,255,0.03)"}
                className="transition-all duration-500"
              />
              <polygon
                points={isByok ? "120,56 168,142 72,142" : "120,96 134,120 106,120"}
                stroke={isByok ? "#F4F4F5" : "#62D9B2"}
                strokeWidth="1.2"
                fill={isByok ? "rgba(16,181,126,0.22)" : "rgba(98,217,178,0.12)"}
                className="transition-all duration-500"
              />
              <circle
                cx="120"
                cy="112"
                r={isByok ? 8 : 4.5}
                fill={isByok ? "#10B57E" : "#62D9B2"}
                className="transition-all duration-500"
              />
            </svg>
          </div>

          {/* Policy State Details */}
          <div className="border-t border-white/12 pt-6">
            {!isByok ? (
              <div className="space-y-5">
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 font-mono text-[11px]">
                  <div>
                    <div className="text-white/45">Focus parser</div>
                    <div className="mt-0.5 text-[#62D9B2]">Local</div>
                  </div>
                  <div>
                    <div className="text-white/45">Projects OS</div>
                    <div className="mt-0.5 text-white/90">Active</div>
                  </div>
                  <div>
                    <div className="text-white/45">AI calls</div>
                    <div className="mt-0.5 text-white/90">0</div>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-white/70">
                  Active right after sign-in. Focus capture, Projects OS, Cockpit navigation, and Machine Control all function with no API key configured.
                </p>
              </div>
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
                        className={`-mb-px border-b-2 pb-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B57E] ${
                          provider === p.id
                            ? "border-[#10B57E] text-white"
                            : "border-transparent text-white/55 hover:text-white"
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
