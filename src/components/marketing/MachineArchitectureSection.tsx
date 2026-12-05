"use client";

import React, { useState } from "react";
import { ShieldCheck } from "lucide-react";

type CapKey = "workspace" | "ports" | "processes" | "scripts";

const CAPABILITIES: {
  id: CapKey;
  label: string;
  capabilityKeys: string;
  detail: string;
  scope: string;
}[] = [
  {
    id: "workspace",
    label: "Workspace inspection",
    capabilityKeys: "workspace.scan · workspace.readTopicFiles",
    detail:
      "Browse files inside explicitly registered workspace directories and surface project notes or metadata directly in Cockpit.",
    scope: "Restricted to workspace directories approved on the paired workstation.",
  },
  {
    id: "ports",
    label: "Active ports",
    capabilityKeys: "ports.list",
    detail:
      "Inspect listening local development servers right from your browser dashboard without cycling through open terminals.",
    scope: "Read-only snapshot when the Companion session is online.",
  },
  {
    id: "processes",
    label: "Process control",
    capabilityKeys: "processes.stop",
    detail:
      "Terminate hung local development servers directly from Machine Control when restarting a local workflow.",
    scope: "Requires explicit confirmation before stopping any local process.",
  },
  {
    id: "scripts",
    label: "Scripts & tools",
    capabilityKeys: "workspace.launchScript · application.launch",
    detail:
      "Run registered project scripts or launch local tools connected to the workspace you are currently working in.",
    scope: "Runs only against paired devices; any machine can be revoked anytime.",
  },
];

const STATIONS = [
  { name: "Browser / Cockpit", role: "Initiates workspace action" },
  { name: "Machine Gateway", role: "Authenticates paired session" },
  { name: "Wakeup Companion", role: "Windows agent via /pair" },
  { name: "Local Windows Machine", role: "Returns scoped state" },
];

export function MachineArchitectureSection() {
  const [paired, setPaired] = useState(true);
  const [capId, setCapId] = useState<CapKey>("workspace");

  const activeCap = CAPABILITIES.find((c) => c.id === capId) ?? CAPABILITIES[0];

  return (
    <section
      id="machine"
      className="scroll-mt-16 w-full border-b border-[#171916]/10 bg-[#ECE8DE]"
    >
      <div className="mx-auto max-w-[1320px] border-x border-[#171916]/10">
        {/* Top Editorial Row */}
        <div className="flex flex-col justify-between gap-8 px-5 py-16 sm:px-8 lg:flex-row lg:items-end lg:px-12 lg:py-20">
          <div className="max-w-2xl">
            <h2 className="font-[family-name:var(--font-display)] text-[clamp(2rem,3.9vw,3.25rem)] font-medium leading-[1.06] tracking-[-0.032em] text-[#171916]">
              Your local Windows machine, paired directly to the browser.
            </h2>
            <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-[#4C4F4A]">
              Machine Gateway and the Wakeup Companion relay scoped workspace, port, and process capabilities—never unrestricted remote shell access. Windows Companion installer builds from source via CI and requires a configured Machine Gateway.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setPaired((v) => !v)}
            className="inline-flex items-center gap-3 self-start border-b border-[#171916]/25 pb-2 text-sm font-medium text-[#171916] transition-colors hover:border-[#126B56] hover:text-[#126B56] cursor-pointer lg:self-end"
          >
            <span
              className={`h-2.5 w-2.5 rounded-full transition-colors ${
                paired ? "bg-[#10B57E]" : "bg-[#171916]/30"
              }`}
            />
            <span>
              {paired ? "Paired stream active (switch to offline)" : "Offline standby (switch to paired)"}
            </span>
          </button>
        </div>

        {/* Continuous 1px Architectural Trace Grid — Zero Rounded Cards */}
        <div className="relative border-t border-[#171916]/14 bg-[#F4F1EA]">
          <div className="grid grid-cols-1 divide-y divide-[#171916]/12 sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0">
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
                      paired ? "bg-[#10B57E]" : "bg-[#171916]/25"
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`hidden text-xs leading-none text-[#126B56] lg:inline ${
                      i < STATIONS.length - 1 ? "opacity-100" : "opacity-0"
                    }`}
                  >
                    →
                  </span>
                </div>
                <h3 className="mt-5 font-[family-name:var(--font-display)] text-lg font-medium text-[#171916]">
                  {station.name}
                </h3>
                <p className="mt-1.5 text-sm text-[#5A5D57]">{station.role}</p>
              </div>
            ))}
          </div>

          {/* Interactive Scoped Capabilities Band */}
          <div className="border-t border-[#171916]/14 px-5 py-10 sm:px-8 lg:px-12">
            {/* Clean Underline Capability Selector — single scrollable line on mobile so active underline sits flush */}
            <div
              className="flex items-center gap-x-7 overflow-x-auto border-b border-[#171916]/12"
              style={{ scrollbarWidth: "none" }}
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
                    className={`-mb-px shrink-0 whitespace-nowrap border-b-2 pb-3 text-[14px] font-medium transition-colors cursor-pointer sm:text-[14.5px] ${
                      isSelected
                        ? "border-[#126B56] text-[#171916]"
                        : "border-transparent text-[#6A6E67] hover:text-[#171916]"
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
                  <h4 className="font-[family-name:var(--font-display)] text-2xl font-medium text-[#171916]">
                    {activeCap.label}
                  </h4>
                  <code className="font-mono text-xs text-[#126B56]">
                    {activeCap.capabilityKeys}
                  </code>
                </div>
                <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-[#4C4F4A]">
                  {activeCap.detail}
                </p>
              </div>

              <div className="flex items-start gap-3 border-l border-[#171916]/15 pl-5 text-sm leading-relaxed text-[#4C4F4A] lg:col-span-5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#126B56]" />
                <span>
                  {paired
                    ? activeCap.scope
                    : "When offline or unpaired, zero background snapshot polling occurs."}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
