"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Cpu, MemoryStick, Monitor, RefreshCw, Server, WifiOff } from "lucide-react";
import { canUseReadOnlyMobileMachineSnapshot } from "@/lib/responsiveMode";

export interface MobileMachineRecord {
  id: string;
  displayName: string;
  platform: string;
  hostname: string;
  agentVersion: string;
  capabilities: string[];
  lastSeenAt: string | null;
  online: boolean;
  presenceState: "online" | "offline";
  telemetry?: {
    cpu?: number;
    ram?: number;
    activePortsCount?: number;
  } | null;
}

interface ReadOnlyPort {
  port: number;
  framework: string;
  category?: string;
}

interface ReadOnlyWorkspaceSummary {
  name: string;
  branch?: string;
  uncommitted?: number;
}

type DerivedMachineStatus =
  | { kind: "unavailable"; label: string; tone: "rose" }
  | { kind: "unpaired"; label: string; tone: "neutral" }
  | { kind: "connected"; label: string; tone: "emerald" }
  | { kind: "needs_attention"; label: string; tone: "amber" }
  | { kind: "disconnected"; label: string; tone: "muted" };

function deriveMachineStatus(
  machine: MobileMachineRecord | null,
  error: string | null
): DerivedMachineStatus {
  if (error) return { kind: "unavailable", label: "Unavailable", tone: "rose" };
  if (!machine) return { kind: "unpaired", label: "Not paired", tone: "neutral" };
  if (machine.online) {
    return canUseReadOnlyMobileMachineSnapshot(machine)
      ? { kind: "connected", label: "Connected", tone: "emerald" }
      : { kind: "needs_attention", label: "Needs attention", tone: "amber" };
  }
  return { kind: "disconnected", label: "Disconnected", tone: "muted" };
}

export function MobileReadOnlyMachineCard({
  compact = false,
  onOpenMachineTab,
}: {
  compact?: boolean;
  onOpenMachineTab?: () => void;
}) {
  const [machines, setMachines] = useState<MobileMachineRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [snapshotPorts, setSnapshotPorts] = useState<ReadOnlyPort[] | null>(null);
  const [snapshotWorkspaces, setSnapshotWorkspaces] = useState<ReadOnlyWorkspaceSummary[] | null>(null);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);

  const applyMachineList = useCallback((list: MobileMachineRecord[]) => {
    setMachines(list);
    setSelectedId((prev) => {
      if (prev && list.some((m) => m.id === prev)) return prev;
      const onlineFirst = list.find((m) => m.online) || list[0] || null;
      return onlineFirst ? onlineFirst.id : null;
    });
  }, []);

  const loadMachines = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/machines", { cache: "no-store" });
      if (res.status === 401) {
        throw new Error("Session expired. Sign in again to check paired machines.");
      }
      if (!res.ok) throw new Error("Machine relay unavailable right now.");
      const data = await res.json();
      const list = Array.isArray(data.machines) ? (data.machines as MobileMachineRecord[]) : [];
      applyMachineList(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load machine status");
    } finally {
      setLoading(false);
    }
  }, [applyMachineList]);

  useEffect(() => {
    let active = true;
    fetch("/api/machines", { cache: "no-store" })
      .then((res) => {
        if (res.status === 401) {
          throw new Error("Session expired. Sign in again to check paired machines.");
        }
        if (!res.ok) throw new Error("Machine relay unavailable right now.");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data.machines) ? (data.machines as MobileMachineRecord[]) : [];
        applyMachineList(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load machine status");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyMachineList]);

  const activeMachine = machines.find((m) => m.id === selectedId) || machines[0] || null;
  const canInspectSnapshot = canUseReadOnlyMobileMachineSnapshot(activeMachine);
  const status = deriveMachineStatus(activeMachine, error);

  const handleLoadReadOnlySnapshot = async () => {
    if (!activeMachine || !canInspectSnapshot) return;
    setLoadingSnapshot(true);
    setSnapshotError(null);
    try {
      const res = await fetch(`/api/machines/${encodeURIComponent(activeMachine.id)}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "machine.snapshot", payload: {} }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        throw new Error("Session expired. Please sign in again.");
      }
      if (!res.ok || data.status !== "success" || !data.result) {
        throw new Error(data.error || "Machine snapshot unavailable");
      }
      const ports = Array.isArray(data.result.ports) ? data.result.ports : [];
      const workspaces = Array.isArray(data.result.workspaces) ? data.result.workspaces : [];
      setSnapshotPorts(
        ports
          .slice(0, 8)
          .map((p: { port: number; framework?: string; category?: string }) => ({
            port: p.port,
            framework: p.framework || "Process",
            category: p.category,
          }))
      );
      setSnapshotWorkspaces(
        workspaces.slice(0, 6).map((w: { name: string; branch?: string; uncommitted?: number }) => ({
          name: w.name,
          branch: w.branch,
          uncommitted: w.uncommitted,
        }))
      );
    } catch (err) {
      setSnapshotError(err instanceof Error ? err.message : "Could not read machine snapshot");
    } finally {
      setLoadingSnapshot(false);
    }
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={onOpenMachineTab}
        className="w-full rounded-xl border border-white/[0.06] bg-[#0d0d10] px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors hover:border-white/15 cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              status.tone === "emerald"
                ? "bg-emerald-400"
                : status.tone === "amber"
                  ? "bg-amber-400"
                  : status.tone === "rose"
                    ? "bg-rose-400"
                    : "bg-white/30"
            }`}
          />
          <div className="min-w-0">
            <div className="text-sm font-medium text-white truncate">
              {loading
                ? "Checking paired machine…"
                : activeMachine
                  ? activeMachine.displayName
                  : "Local Machine"}
            </div>
            <div className="text-xs text-white/50 truncate">
              {loading
                ? "Fetching presence state"
                : error
                  ? "Relay unavailable"
                  : activeMachine
                    ? `Paired · ${status.label}`
                    : "Not paired yet — inspect setup"}
            </div>
          </div>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-[#7C5CFC]">Machine →</span>
      </button>
    );
  }

  const badgeCls =
    status.tone === "emerald"
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
      : status.tone === "amber"
        ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
        : status.tone === "rose"
          ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
          : "border-white/10 bg-white/5 text-white/60";

  return (
    <section
      aria-label="Paired Machine Status (Read-Only)"
      className="space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Server className="h-4 w-4 text-emerald-400 shrink-0" />
          <h2 className="text-sm font-semibold text-white truncate">
            Machine Status
          </h2>
          <span className="rounded-full border border-white/10 bg-[#0d0d10] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white/55">
            Read-Only
          </span>
        </div>
        <button
          type="button"
          onClick={() => void loadMachines()}
          disabled={loading}
          aria-label="Refresh machine status"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#0f0f11] text-white/70 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {loading && machines.length === 0 ? (
        <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2.5">
          <div className="h-4 w-36 rounded bg-white/[0.05] animate-pulse" />
          <div className="h-3 w-52 rounded bg-white/[0.04] animate-pulse" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>Unavailable</span>
          </div>
          <p className="text-xs leading-relaxed text-rose-200/80">{error}</p>
        </div>
      ) : machines.length === 0 ? (
        <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <WifiOff className="h-4 w-4 text-white/45 shrink-0" />
            <span>No Windows workstation paired</span>
          </div>
          <p className="text-xs text-white/55 leading-relaxed">
            Run <code className="font-mono text-white/80">node wakeup-agent/index.js --pair</code> on your Windows machine and approve the code on desktop via{" "}
            <code className="font-mono text-white/80">/pair</code> to monitor live presence, ports, and workspace branches here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {machines.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {machines.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(m.id);
                    setSnapshotPorts(null);
                    setSnapshotWorkspaces(null);
                    setSnapshotError(null);
                  }}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono transition-colors cursor-pointer ${
                    m.id === activeMachine?.id
                      ? "border-[#7C5CFC]/50 bg-[#7C5CFC]/15 text-white"
                      : "border-white/10 bg-[#0f0f11] text-white/60"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      m.online ? "bg-emerald-400" : "bg-white/30"
                    }`}
                  />
                  <span className="truncate max-w-[140px]">{m.displayName}</span>
                </button>
              ))}
            </div>
          )}

          {activeMachine && (
            <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        status.tone === "emerald"
                          ? "bg-emerald-400"
                          : status.tone === "amber"
                            ? "bg-amber-400"
                            : "bg-white/30"
                      }`}
                    />
                    <span className="text-base font-semibold text-white truncate">
                      {activeMachine.displayName}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-mono text-white/50 truncate">
                    {activeMachine.hostname} · {activeMachine.platform} · v{activeMachine.agentVersion}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider ${badgeCls}`}
                >
                  {status.label}
                </span>
              </div>

              {status.kind === "needs_attention" && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90 leading-relaxed">
                  Workstation is online, but the <code className="font-mono">machine.snapshot</code> read-only capability is not currently advertised by this agent session. Restart or update the desktop companion to restore port &amp; workspace snapshots.
                </div>
              )}

              {status.kind === "disconnected" && (
                <div className="rounded-lg border border-white/[0.06] bg-[#141417] px-3 py-2.5 text-xs text-white/55 leading-relaxed">
                  This workstation is paired cleanly, but currently disconnected.{" "}
                  {activeMachine.lastSeenAt
                    ? `Last seen ${new Date(activeMachine.lastSeenAt).toLocaleString()}.`
                    : "Start the Windows Companion on desktop to stream live telemetry."}
                </div>
              )}

              {activeMachine.online && activeMachine.telemetry && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-[#141417] border border-white/[0.05] px-3 py-2">
                    <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-white/45">
                      <Cpu className="h-3 w-3 text-sky-400" />
                      <span>CPU</span>
                    </div>
                    <div className="mt-1 text-sm font-mono font-semibold text-white">
                      {typeof activeMachine.telemetry.cpu === "number"
                        ? `${Math.round(activeMachine.telemetry.cpu)}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#141417] border border-white/[0.05] px-3 py-2">
                    <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-white/45">
                      <MemoryStick className="h-3 w-3 text-violet-400" />
                      <span>RAM</span>
                    </div>
                    <div className="mt-1 text-sm font-mono font-semibold text-white">
                      {typeof activeMachine.telemetry.ram === "number"
                        ? `${Math.round(activeMachine.telemetry.ram)}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#141417] border border-white/[0.05] px-3 py-2">
                    <div className="text-[10px] font-mono uppercase text-white/45">Ports</div>
                    <div className="mt-1 text-sm font-mono font-semibold text-emerald-400">
                      {typeof activeMachine.telemetry.activePortsCount === "number"
                        ? activeMachine.telemetry.activePortsCount
                        : "—"}
                    </div>
                  </div>
                </div>
              )}

              {canInspectSnapshot && (
                <button
                  type="button"
                  onClick={() => void handleLoadReadOnlySnapshot()}
                  disabled={loadingSnapshot}
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-[#141417] px-3.5 py-2 text-xs font-medium text-white hover:border-white/20 hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loadingSnapshot ? "Reading ports & workspaces…" : "Load live ports & workspace snapshot"}
                </button>
              )}

              {snapshotError && (
                <p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {snapshotError}
                </p>
              )}

              {snapshotPorts && (
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                    Listening Ports ({snapshotPorts.length})
                  </p>
                  {snapshotPorts.length === 0 ? (
                    <p className="text-xs text-white/45">No active local ports reported.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {snapshotPorts.map((p) => (
                        <span
                          key={p.port}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-mono text-emerald-300"
                        >
                          :{p.port} · {p.framework}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {snapshotWorkspaces && snapshotWorkspaces.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                    Registered Workspaces ({snapshotWorkspaces.length})
                  </p>
                  <div className="divide-y divide-white/[0.05]">
                    {snapshotWorkspaces.map((w) => (
                      <div
                        key={w.name}
                        className="flex items-center justify-between gap-2 py-2 text-xs text-white/80"
                      >
                        <span className="truncate font-medium">{w.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-white/50">
                          {w.branch || "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl border border-white/[0.06] bg-[#0a0a0f] p-3.5 flex items-start gap-2.5 text-xs text-white/55 leading-relaxed">
        <Monitor className="h-4 w-4 shrink-0 text-white/40 mt-0.5" />
        <span>
          Mobile Machine status is intentionally read-only for security. Stopping processes, launching workspace scripts, registering folders, and managing pairing keys remain desktop-only.
        </span>
      </div>
    </section>
  );
}
