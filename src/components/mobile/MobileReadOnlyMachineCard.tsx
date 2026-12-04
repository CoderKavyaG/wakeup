"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Server, Cpu, MemoryStick, RefreshCw, Monitor } from "lucide-react";
import { canUseReadOnlyMobileMachineSnapshot } from "@/lib/responsiveMode";

interface MobileMachineRecord {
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

export function MobileReadOnlyMachineCard() {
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
      if (!res.ok) throw new Error("Unable to check paired machines");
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
        if (!res.ok) throw new Error("Unable to check paired machines");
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

  return (
    <section
      aria-label="Paired Machine Status (Read-Only)"
      className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Server className="h-4 w-4 text-amber-400 shrink-0" />
          <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/80 truncate">
            Machine Status · Read-Only
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadMachines()}
          disabled={loading}
          aria-label="Refresh machine status"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.06] bg-[#141417] text-white/60 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {loading && machines.length === 0 ? (
        <div className="py-3 text-xs text-white/45 font-mono">Checking paired workstations…</div>
      ) : error ? (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      ) : machines.length === 0 ? (
        <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-white/60 space-y-1">
          <p className="font-medium text-white/85">No Windows workstation paired yet</p>
          <p className="text-[11px] text-white/45 leading-relaxed">
            Pair your Windows computer on desktop via <span className="font-mono text-white/75">/pair</span> to monitor online presence and read-only dev ports from mobile.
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-mono transition-colors cursor-pointer ${
                    m.id === activeMachine?.id
                      ? "border-[#7C5CFC]/50 bg-[#7C5CFC]/15 text-white"
                      : "border-white/10 bg-[#141417] text-white/60"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      m.online ? "bg-emerald-400" : "bg-white/30"
                    }`}
                  />
                  <span className="truncate max-w-[120px]">{m.displayName}</span>
                </button>
              ))}
            </div>
          )}

          {activeMachine && (
            <div className="rounded-lg border border-white/[0.06] bg-[#141417] p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        activeMachine.online ? "bg-emerald-400" : "bg-white/30"
                      }`}
                    />
                    <span className="text-sm font-medium text-white truncate">
                      {activeMachine.displayName}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-mono text-white/45 truncate">
                    {activeMachine.hostname} · {activeMachine.platform} · v{activeMachine.agentVersion}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider ${
                    activeMachine.online
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
                      : "border-white/10 bg-white/5 text-white/50"
                  }`}
                >
                  {activeMachine.online ? "Online" : "Offline"}
                </span>
              </div>

              {activeMachine.online && activeMachine.telemetry && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="rounded-md bg-black/40 border border-white/[0.05] px-2 py-1.5">
                    <div className="flex items-center gap-1 text-[9px] font-mono uppercase text-white/40">
                      <Cpu className="h-2.5 w-2.5 text-sky-400" />
                      <span>CPU</span>
                    </div>
                    <div className="mt-0.5 text-xs font-mono font-semibold text-white">
                      {typeof activeMachine.telemetry.cpu === "number"
                        ? `${Math.round(activeMachine.telemetry.cpu)}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-md bg-black/40 border border-white/[0.05] px-2 py-1.5">
                    <div className="flex items-center gap-1 text-[9px] font-mono uppercase text-white/40">
                      <MemoryStick className="h-2.5 w-2.5 text-violet-400" />
                      <span>RAM</span>
                    </div>
                    <div className="mt-0.5 text-xs font-mono font-semibold text-white">
                      {typeof activeMachine.telemetry.ram === "number"
                        ? `${Math.round(activeMachine.telemetry.ram)}%`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-md bg-black/40 border border-white/[0.05] px-2 py-1.5">
                    <div className="text-[9px] font-mono uppercase text-white/40">Ports</div>
                    <div className="mt-0.5 text-xs font-mono font-semibold text-emerald-400">
                      {typeof activeMachine.telemetry.activePortsCount === "number"
                        ? activeMachine.telemetry.activePortsCount
                        : "—"}
                    </div>
                  </div>
                </div>
              )}

              {canInspectSnapshot && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => void handleLoadReadOnlySnapshot()}
                    disabled={loadingSnapshot}
                    className="w-full min-h-[38px] rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-mono font-medium text-white/80 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {loadingSnapshot ? "Reading ports & workspaces…" : "Refresh read-only ports & workspaces"}
                  </button>
                </div>
              )}

              {snapshotError && (
                <p className="text-[11px] text-rose-400">{snapshotError}</p>
              )}

              {snapshotPorts && (
                <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                    Listening Ports ({snapshotPorts.length})
                  </p>
                  {snapshotPorts.length === 0 ? (
                    <p className="text-[11px] text-white/40">No active local ports reported.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {snapshotPorts.map((p) => (
                        <span
                          key={p.port}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono text-emerald-300"
                        >
                          :{p.port} · {p.framework}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {snapshotWorkspaces && snapshotWorkspaces.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-white/[0.06]">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                    Registered Workspaces ({snapshotWorkspaces.length})
                  </p>
                  <div className="space-y-1">
                    {snapshotWorkspaces.map((w) => (
                      <div
                        key={w.name}
                        className="flex items-center justify-between gap-2 text-[11px] text-white/75"
                      >
                        <span className="truncate font-medium">{w.name}</span>
                        <span className="shrink-0 font-mono text-[10px] text-white/45">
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

      <div className="flex items-center gap-1.5 text-[10px] text-white/40 pt-0.5">
        <Monitor className="h-3 w-3 shrink-0 text-white/35" />
        <span>Full process control, script runner, and terminal remain desktop-only.</span>
      </div>
    </section>
  );
}
