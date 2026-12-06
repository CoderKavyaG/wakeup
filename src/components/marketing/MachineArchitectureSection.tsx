"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";

type CapKey = "workspace" | "ports" | "processes" | "scripts";

const CAPABILITIES: {
  id: CapKey;
  label: string;
  tag: string;
  detail: string;
  scope: string;
}[] = [
  {
    id: "workspace",
    label: "Workspace inspection",
    tag: "Registered folders",
    detail:
      "Browse files inside explicitly registered workspace directories and surface project notes or metadata directly in Cockpit.",
    scope: "Restricted to workspace directories you approve on your Windows machine.",
  },
  {
    id: "ports",
    label: "Active ports",
    tag: "Live local servers",
    detail:
      "Inspect listening local development servers right from your browser dashboard without cycling through open terminals.",
    scope: "Read-only snapshot whenever your Windows Companion is online.",
  },
  {
    id: "processes",
    label: "Process control",
    tag: "Confirmed stops",
    detail:
      "Terminate hung local development servers directly from Machine Control when restarting a local workflow.",
    scope: "Requires explicit confirmation before stopping any local process.",
  },
  {
    id: "scripts",
    label: "Scripts & tools",
    tag: "Scoped actions",
    detail:
      "Run registered project scripts or launch local tools connected to the workspace you are currently working in.",
    scope: "Runs only on your paired devices; revoke access anytime.",
  },
];

const STATIONS = [
  { name: "Browser / Cockpit", role: "Initiates workspace action" },
  { name: "Secure Relay", role: "Authenticates paired session" },
  { name: "Windows Companion", role: "Local desktop agent" },
  { name: "Your Machine", role: "Returns scoped state" },
];

export function MachineArchitectureSection() {
  const [paired, setPaired] = useState(true);
  const [capId, setCapId] = useState<CapKey>("workspace");

  const activeCap = CAPABILITIES.find((c) => c.id === capId) ?? CAPABILITIES[0];

  return (
    <section
      id="machine"
      className="scroll-mt-16 w-full border-b border-black/[0.07] bg-white"
    >
      <div className="mx-auto max-w-[1280px]">
        {/* Top Editorial Row */}
        <div className="flex flex-col justify-between gap-8 px-4 pt-20 pb-12 sm:px-8 sm:pt-24 sm:pb-14 lg:flex-row lg:items-end lg:px-10 lg:pt-28 lg:pb-16">
          <div className="max-w-2xl">
            <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
              02 · Local Machine
            </p>
            <h2 className="font-[family-name:var(--font-display)] text-[clamp(1.95rem,3.6vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[#111315]">
              Your local Windows machine, paired directly to the browser.
            </h2>
            <p className="mt-4 max-w-[52ch] text-[16px] leading-[1.65] text-[#4C4F4A]">
              Connect your local workstation to inspect registered folders, active dev ports, and running scripts—without exposing your computer to unrestricted remote access.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setPaired((v) => !v)}
            className="inline-flex items-center gap-3 self-start border-b border-black/20 pb-2 text-sm font-medium text-[#111315] transition-colors hover:border-[#0E684E] hover:text-[#0E684E] cursor-pointer lg:self-end"
          >
            <span
              className={`h-2.5 w-2.5 rounded-full transition-colors ${
                paired ? "bg-[#10B57E]" : "bg-black/25"
              }`}
            />
            <span>
              {paired ? "Paired stream active (switch to offline)" : "Offline standby (switch to paired)"}
            </span>
          </button>
        </div>

        {/* Continuous 1px Dark Architectural Trace Grid */}
        <div className="relative overflow-hidden rounded-t-2xl border-t border-x border-black/10 bg-[#0F1115] text-[#F4F4F5]">
          <div className="grid grid-cols-1 divide-y divide-white/10 sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
            {STATIONS.map((station, i) => (
              <div
                key={station.name}
                className={`relative px-6 py-7 transition-opacity duration-300 sm:px-8 sm:py-8 ${
                  paired ? "opacity-100" : "opacity-55"
                }`}
              >
                <div className="flex min-h-[18px] items-center justify-between">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      paired ? "bg-[#10B57E]" : "bg-white/25"
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`hidden text-xs leading-none text-[#62D9B2] lg:inline ${
                      i < STATIONS.length - 1 ? "opacity-100" : "opacity-0"
                    }`}
                  >
                    →
                  </span>
                </div>
                <h3 className="mt-5 font-[family-name:var(--font-display)] text-lg font-medium text-white">
                  {station.name}
                </h3>
                <p className="mt-1.5 text-sm text-white/60">{station.role}</p>
              </div>
            ))}
          </div>

          {/* Interactive Scoped Capabilities Band */}
          <div className="border-t border-white/10 bg-[#090A0D] px-5 py-10 sm:px-8 lg:px-10">
            <div
              className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-white/10"
              role="tablist"
              aria-label="Supported machine capabilities"
            >
              {CAPABILITIES.map((c) => {
                const isSelected = c.id === activeCap.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setCapId(c.id)}
                    className={`-mb-px shrink-0 whitespace-nowrap border-b-2 pb-3 text-[13.5px] font-medium transition-colors cursor-pointer sm:text-[14.5px] ${
                      isSelected
                        ? "border-[#10B57E] text-white"
                        : "border-transparent text-white/55 hover:text-white"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <div className="flex flex-wrap items-baseline gap-3">
                  <h4 className="font-[family-name:var(--font-display)] text-2xl font-medium text-white">
                    {activeCap.label}
                  </h4>
                  <span className="font-mono text-xs text-[#62D9B2]">
                    {activeCap.tag}
                  </span>
                </div>
                <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-white/65">
                  {activeCap.detail}
                </p>
              </div>

              <div className="flex items-start gap-3 border-l border-[#10B57E]/40 pl-5 text-sm leading-relaxed text-white/65 lg:col-span-5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#10B57E]" />
                <span>
                  {paired
                    ? activeCap.scope
                    : "When offline or unpaired, zero background polling occurs."}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
