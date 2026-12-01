"use client";

import React, { useState, useEffect, useMemo } from "react";
import { getAgentUrl } from "@/lib/agentClient";
import {
  useMachineConnection,
  ListeningPort,
} from "@/lib/machineConnection";
import { useLayoutStore } from "@/store/useLayoutStore";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Server,
  FolderCode,
  Folder,
  File,
  Code2,
  ExternalLink,
  Play,
  RefreshCw,
  Cpu,
  MemoryStick,
  GitBranch,
  Copy,
  Check,
  Power,
  Pin,
  PinOff,
  Search,
  Square,
  ShieldAlert,
  AlertTriangle,
  Terminal,
  RotateCw,
  Lock,
  Cloud,
} from "lucide-react";

export function MachineControlWidget() {
  const [workspacePath, setWorkspacePath] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("WAKEUP_WORKSPACE") || "";
    }
    return "";
  });
  const [draftPath, setDraftPath] = useState(workspacePath);
  const [isEditingPath, setIsEditingPath] = useState(false);

  const [pinnedPorts, setPinnedPorts] = useState<number[]>([3000, 3001]);
  const [activeViewTab, setActiveViewTab] = useState<"services" | "files">("services");
  const [portQuery, setPortQuery] = useState("");
  const [portCategoryFilter, setPortCategoryFilter] = useState<"dev_stack" | "databases" | "system" | "all">("dev_stack");
  const [subPath, setSubPath] = useState("");
  const [lazyFiles, setLazyFiles] = useState<{ name: string; isDirectory: boolean }[] | null>(null);
  const [fileQuery, setFileQuery] = useState("");
  const [copiedPort, setCopiedPort] = useState<number | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [startingAgent, setStartingAgent] = useState(false);
  const [pairingCloud, setPairingCloud] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // Safe process stop confirmation state
  const [stopTarget, setStopTarget] = useState<ListeningPort | null>(null);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);

  const { widgets, addWidget } = useLayoutStore();

  const {
    state: connState,
    mode,
    machines,
    selectedMachineId,
    snapshot,
    lastSyncedAt,
    stale,
    reconnectAttempts,
    lastError,
    reconnect,
    refreshSnapshot,
    selectMachine,
    startAgent,
    restartAgent,
    revokeMachine,
    stopProcess,
    openPath,
    launchApp,
    launchScript,
    browseWorkspace,
  } = useMachineConnection(workspacePath);

  // Auto-select first registered workspace if none chosen yet (no hardcoded local path)
  useEffect(() => {
    if (!workspacePath && snapshot?.workspaces?.length) {
      const first = snapshot.workspaces[0].path;
      setWorkspacePath(first);
      if (typeof window !== "undefined") {
        localStorage.setItem("WAKEUP_WORKSPACE", first);
      }
    }
  }, [workspacePath, snapshot?.workspaces]);

  // Scope pinned ports per selected machine
  const pinStorageKey = `WAKEUP_PINNED_PORTS_${selectedMachineId || "local"}`;
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(pinStorageKey) || localStorage.getItem("WAKEUP_PINNED_PORTS");
      if (saved) setPinnedPorts(JSON.parse(saved));
    } catch {}
  }, [pinStorageKey]);

  useEffect(() => {
    setSubPath("");
    setLazyFiles(null);
    setFileQuery("");
  }, [workspacePath, selectedMachineId]);

  useEffect(() => {
    setDraftPath(workspacePath);
  }, [workspacePath]);

  const handleOpenSubfolder = async (nextSubPath: string) => {
    setSubPath(nextSubPath);
    if (!nextSubPath) {
      setLazyFiles(null);
      return;
    }
    const items = await browseWorkspace(workspacePath, nextSubPath);
    setLazyFiles(items);
  };

  const activePorts = snapshot?.ports ?? [];

  const portCategoryCounts = useMemo(() => {
    return activePorts.reduce(
      (acc, p) => {
        const cat = p.category || "other";
        if (cat === "development" || cat === "databases" || cat === "containers") acc.dev_stack += 1;
        if (cat === "databases") acc.databases += 1;
        if (cat === "system" || cat === "other") acc.system += 1;
        acc.all += 1;
        return acc;
      },
      { dev_stack: 0, databases: 0, system: 0, all: 0 }
    );
  }, [activePorts]);

  const filteredActivePorts = useMemo(() => {
    const q = portQuery.trim().toLowerCase();
    return activePorts.filter((p) => {
      const cat = p.category || "other";
      if (portCategoryFilter === "dev_stack" && !["development", "databases", "containers"].includes(cat)) {
        return false;
      }
      if (portCategoryFilter === "databases" && cat !== "databases") return false;
      if (portCategoryFilter === "system" && cat !== "system" && cat !== "other") return false;
      if (!q) return true;
      return (
        String(p.port).includes(q) ||
        (p.processName || "").toLowerCase().includes(q) ||
        (p.framework || "").toLowerCase().includes(q) ||
        String(p.pid).includes(q)
      );
    });
  }, [activePorts, portQuery, portCategoryFilter]);

  const inactivePinnedPorts = useMemo(() => {
    const activeSet = new Set(activePorts.map((p) => p.port));
    return pinnedPorts.filter((pin) => !activeSet.has(pin));
  }, [activePorts, pinnedPorts]);

  const handleTogglePin = (port: number) => {
    const next = pinnedPorts.includes(port)
      ? pinnedPorts.filter((p) => p !== port)
      : [...pinnedPorts, port];
    setPinnedPorts(next);
    if (typeof window !== "undefined") {
      localStorage.setItem(pinStorageKey, JSON.stringify(next));
    }
  };

  const handleSaveWorkspace = async () => {
    const next = draftPath.trim();
    if (!next) return;
    setWorkspacePath(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("WAKEUP_WORKSPACE", next);
    }
    setIsEditingPath(false);
    try {
      await fetch(getAgentUrl("/register-workspace"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: next }),
      });
    } catch {}
    await refreshSnapshot();
  };

  const handlePairFromLocal = async () => {
    setPairingCloud(true);
    try {
      const res = await fetch(getAgentUrl("/pair/start"), { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.verificationPath) {
        window.open(data.verificationPath, "_blank");
      }
    } finally {
      setPairingCloud(false);
    }
  };

  const handleOpenPath = async (app: "vscode" | "explorer") => {
    if (!workspacePath) return;
    await openPath(workspacePath, app);
  };

  const handleLaunchApp = async (appName: string) => {
    await launchApp(appName);
  };

  const handleRunScript = async (script: string) => {
    if (!workspacePath) return;
    try {
      const hasTerminal = widgets.some(
        (w) => w.type === "terminal" && w.metadata?.initialCwd === workspacePath
      );
      if (!hasTerminal && mode === "local") {
        await addWidget("terminal", { initialCwd: workspacePath });
      }
      await launchScript(workspacePath, script);
    } catch {}
  };

  const handleStartAgentClick = async () => {
    setStartingAgent(true);
    setStartError(null);
    const res = await startAgent();
    if (!res.ok) {
      setStartError(res.error || "Could not start local agent.");
    }
    setStartingAgent(false);
  };

  const handleConfirmStop = async (force = false) => {
    if (!stopTarget) return;
    setStopping(true);
    setStopError(null);
    const res = await stopProcess({
      pid: stopTarget.pid,
      port: stopTarget.port,
      expectedProcessName: stopTarget.processName,
      expectedStartedAt: stopTarget.startedAt,
      force,
    });
    setStopping(false);
    if (res.ok) {
      setStopTarget(null);
    } else {
      setStopError(res.error || "Failed to stop process.");
    }
  };

  const copyPortUrl = (port: number) => {
    navigator.clipboard.writeText(`http://localhost:${port}`);
    setCopiedPort(port);
    setTimeout(() => setCopiedPort(null), 1500);
  };

  const statusMeta = (() => {
    switch (connState) {
      case "connected":
        return {
          label: stale ? "Stale" : "Connected",
          cls: stale
            ? "border-amber-500/25 text-amber-300 bg-amber-500/10"
            : "border-emerald-500/25 text-emerald-400 bg-emerald-500/10",
          dot: stale ? "bg-amber-400" : "bg-emerald-400 animate-pulse",
        };
      case "degraded":
        return {
          label: "Degraded",
          cls: "border-amber-500/25 text-amber-300 bg-amber-500/10",
          dot: "bg-amber-400",
        };
      case "discovering":
      case "synchronizing":
        return {
          label: "Syncing",
          cls: "border-sky-500/25 text-sky-300 bg-sky-500/10",
          dot: "bg-sky-400 animate-pulse",
        };
      case "reconnecting":
        return {
          label: `Reconnecting (${reconnectAttempts})`,
          cls: "border-amber-500/25 text-amber-300 bg-amber-500/10",
          dot: "bg-amber-400 animate-pulse",
        };
      case "revoked":
        return {
          label: "Revoked",
          cls: "border-red-500/25 text-red-400 bg-red-500/10",
          dot: "bg-red-500",
        };
      case "error":
        return {
          label: "Error",
          cls: "border-red-500/25 text-red-400 bg-red-500/10",
          dot: "bg-red-500",
        };
      case "unauthorized":
        return {
          label: "Unauthorized",
          cls: "border-rose-500/30 text-rose-300 bg-rose-500/10",
          dot: "bg-rose-400",
        };
      default:
        return {
          label: "Offline",
          cls: "border-rose-500/25 text-rose-400 bg-rose-500/10",
          dot: "bg-rose-400",
        };
    }
  })();

  const isLocalHost =
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

  if ((connState === "discovering" || connState === "disconnected") && !snapshot) {
    return (
      <div className="flex flex-col h-full bg-[#0f0f11] text-foreground px-4 py-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold text-white">Machine Control</h3>
          </div>
          <Badge variant="outline" className={`text-[9px] font-mono uppercase ${statusMeta.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${statusMeta.dot}`} />
            {statusMeta.label}
          </Badge>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 rounded-lg bg-white/[0.03] border border-white/[0.05] animate-pulse" />
          ))}
        </div>
        <div className="flex-1 rounded-xl bg-white/[0.02] border border-white/[0.04] animate-pulse" />
      </div>
    );
  }

  if ((connState === "offline" || connState === "unauthorized") && !snapshot) {
    return (
      <div className="flex flex-col h-full bg-[#0f0f11] text-foreground overflow-hidden">
        <div className="px-4 py-3 shrink-0 flex items-center justify-between border-b border-white/[0.04]">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold text-white">Machine Control</h3>
          </div>
          <Badge variant="outline" className={`text-[9px] font-mono uppercase ${statusMeta.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${statusMeta.dot}`} />
            {statusMeta.label}
          </Badge>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#0d0d10] overflow-y-auto">
          <div className="w-10 h-10 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 mb-3">
            {connState === "unauthorized" ? <Lock className="w-4 h-4" /> : <Terminal className="w-4 h-4" />}
          </div>
          <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-white mb-1.5">
            {connState === "unauthorized" ? "Agent Authentication Failed" : "Computer Offline"}
          </h4>
          <p className="text-[11px] text-white/50 max-w-xs leading-relaxed mb-4">
            {lastError?.message ||
              "Connect your computer with Wakeup Companion to manage projects, services, and active ports."}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
            <Button
              size="sm"
              onClick={() => window.open("/pair", "_blank")}
              className="h-7 px-3 text-xs bg-primary hover:bg-primary/90 text-white cursor-pointer"
            >
              Pair This Computer
            </Button>
            {isLocalHost && connState !== "unauthorized" && (
              <Button
                size="sm"
                onClick={handleStartAgentClick}
                disabled={startingAgent}
                className="h-7 px-3 text-xs bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer"
              >
                <Power className={`w-3 h-3 mr-1.5 ${startingAgent ? "animate-spin" : ""}`} />
                {startingAgent ? "Starting..." : "Start Local Companion"}
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void reconnect()}
              className="h-7 px-3 text-xs border-white/10 bg-white/5 hover:bg-white/10 text-white cursor-pointer"
            >
              <RefreshCw className="w-3 h-3 mr-1.5" />
              Retry
            </Button>
          </div>

          {startError && (
            <div className="text-[10px] text-rose-400 font-mono mb-3 max-w-xs">{startError}</div>
          )}

          <div className="w-full max-w-xs bg-black/40 border border-white/[0.06] rounded-lg p-2.5 text-left">
            <div className="text-[9px] font-mono uppercase text-white/35 mb-1">Pair Companion CLI</div>
            <div className="flex items-center justify-between gap-2">
              <code className="text-[10px] font-mono text-amber-300 truncate">node wakeup-agent/index.js --pair</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText("node wakeup-agent/index.js --pair");
                  setCopiedCmd(true);
                  setTimeout(() => setCopiedCmd(false), 1500);
                }}
                className="text-white/40 hover:text-white cursor-pointer shrink-0"
                title="Copy command"
              >
                {copiedCmd ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const wsFiles = (lazyFiles ?? snapshot?.workspace?.files ?? []).filter((f) =>
    !fileQuery.trim() ? true : f.name.toLowerCase().includes(fileQuery.trim().toLowerCase())
  );
  const wsGit = snapshot?.workspace?.git;
  const wsScripts = snapshot?.workspace?.npmScripts ?? {};
  const projectCount = snapshot?.workspaces.length || (snapshot?.workspace?.exists ? 1 : 0);
  const sharedPortsCount = stopTarget
    ? activePorts.filter((p) => p.pid === stopTarget.pid).length
    : 0;

  return (
    <div
      id="machine-control-widget"
      className="@container flex flex-col h-full text-foreground bg-[#0f0f11] overflow-hidden font-sans px-4 py-3"
    >
      {/* ── HEADER ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Server className="w-4 h-4 text-primary shrink-0" />
          <div className="min-w-0 flex items-center gap-2">
            <h3 className="text-sm font-semibold tracking-tight text-white truncate">Machine Control</h3>
            {machines.length > 0 && (
              <select
                value={selectedMachineId || ""}
                onChange={(e) => selectMachine(e.target.value)}
                className="h-6 px-2 rounded bg-black/40 border border-white/10 text-[10px] font-mono text-white/80 outline-none"
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#0f0f11]">
                    {m.displayName} ({m.online ? "online" : "offline"})
                  </option>
                ))}
              </select>
            )}
            <span className="text-[9px] font-mono text-white/40 hidden @[420px]:inline">
              {mode === "gateway" ? "Cloud Gateway" : "Local Dev"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {mode === "local" && machines.length === 0 && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pairingCloud}
              onClick={() => void handlePairFromLocal()}
              className="h-6 px-2 text-[9px] font-mono uppercase bg-primary/15 text-primary hover:bg-primary/25 border border-primary/30 cursor-pointer"
              title="Pair this computer with Cloud Gateway"
            >
              <Cloud className="w-3 h-3 mr-1" />
              {pairingCloud ? "Pairing..." : "Pair Cloud"}
            </Button>
          )}
          {lastSyncedAt && (
            <span className="text-[9px] font-mono text-white/30 hidden @[520px]:inline">
              {new Date(lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
          )}
          <Badge variant="outline" className={`text-[9px] font-mono uppercase flex items-center gap-1.5 ${statusMeta.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </Badge>
          <Button
            size="icon"
            variant="ghost"
            className="w-6 h-6 text-white/40 hover:text-white hover:bg-white/5"
            onClick={() => void refreshSnapshot()}
            title="Refresh snapshot"
          >
            <RefreshCw className={`w-3 h-3 ${connState === "synchronizing" ? "animate-spin" : ""}`} />
          </Button>
          {mode === "local" && (
            <Button
              size="icon"
              variant="ghost"
              className="w-6 h-6 text-white/40 hover:text-amber-300 hover:bg-white/5"
              onClick={() => void restartAgent()}
              title="Restart local companion"
            >
              <RotateCw className="w-3 h-3" />
            </Button>
          )}
        </div>
      </div>

      {/* ── OVERVIEW + VIEW TABS ── */}
      <div className="grid grid-cols-2 @[420px]:grid-cols-4 gap-2 mb-2.5 shrink-0">
        <div className="px-2.5 py-1.5 rounded-lg border border-white/[0.06] bg-white/[0.015] flex items-center justify-between">
          <span className="text-[9px] font-mono uppercase text-white/35 flex items-center gap-1">
            <Cpu className="w-3 h-3 text-sky-400" /> CPU
          </span>
          <span className="text-xs font-mono font-bold text-white">{snapshot?.machine.cpu ?? 0}%</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg border border-white/[0.06] bg-white/[0.015] flex items-center justify-between">
          <span className="text-[9px] font-mono uppercase text-white/35 flex items-center gap-1">
            <MemoryStick className="w-3 h-3 text-violet-400" /> RAM
          </span>
          <span className="text-xs font-mono font-bold text-white">{snapshot?.machine.ram ?? 0}%</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg border border-white/[0.06] bg-white/[0.015] flex items-center justify-between">
          <span className="text-[9px] font-mono uppercase text-white/35">Dev Services</span>
          <span className="text-xs font-mono font-bold text-emerald-400">{portCategoryCounts.dev_stack}</span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg border border-white/[0.06] bg-white/[0.015] flex items-center justify-between">
          <span className="text-[9px] font-mono uppercase text-white/35">Projects</span>
          <span className="text-xs font-mono font-bold text-white">{projectCount}</span>
        </div>
      </div>

      <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/5 mb-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveViewTab("services")}
          className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
            activeViewTab === "services" ? "bg-white/10 text-white" : "text-white/40 hover:text-white/75"
          }`}
        >
          Services &amp; Projects
        </button>
        <button
          type="button"
          onClick={() => setActiveViewTab("files")}
          className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
            activeViewTab === "files" ? "bg-white/10 text-white" : "text-white/40 hover:text-white/75"
          }`}
        >
          Files &amp; Diagnostics
        </button>
      </div>

      {/* ── TAB 1: SERVICES & PROJECTS (CLEAN 2-COLUMN SPLIT) ── */}
      {activeViewTab === "services" && (
        <div className="flex-1 grid grid-cols-1 @[540px]:grid-cols-2 gap-3 min-h-0 overflow-hidden">
          {/* LEFT: ACTIVE SERVICES & PORTS */}
          <div className="flex flex-col min-h-0 border border-white/[0.06] bg-white/[0.01] rounded-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-white/[0.05] space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">
                  Listening Ports ({filteredActivePorts.length})
                </span>
                <div className="relative w-28">
                  <Search className="w-3 h-3 text-white/30 absolute left-2 top-1.5" />
                  <Input
                    value={portQuery}
                    onChange={(e) => setPortQuery(e.target.value)}
                    placeholder="Filter..."
                    className="h-6 pl-6 pr-2 text-[10px] bg-black/40 border-white/10 text-white placeholder:text-white/25"
                  />
                </div>
              </div>
              <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/5">
                {([
                  { key: "dev_stack" as const, label: "Dev", count: portCategoryCounts.dev_stack },
                  { key: "databases" as const, label: "DB", count: portCategoryCounts.databases },
                  { key: "system" as const, label: "System", count: portCategoryCounts.system },
                  { key: "all" as const, label: "All", count: portCategoryCounts.all },
                ]).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setPortCategoryFilter(tab.key)}
                    className={`flex-1 py-0.5 px-1.5 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                      portCategoryFilter === tab.key
                        ? "bg-white/10 text-white"
                        : "text-white/40 hover:text-white/75"
                    }`}
                  >
                    {tab.label} <span className="font-mono text-[8px] opacity-60">{tab.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div
              className="flex-1 overflow-y-auto p-2 space-y-1.5"
              style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}
            >
              {snapshot?.portsError && (
                <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[10px] text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{snapshot.portsError}</span>
                </div>
              )}

              {filteredActivePorts.length === 0 ? (
                <div className="text-center py-8 text-[11px] text-white/30">
                  {portQuery ? "No matching active ports" : "No active services in this category"}
                </div>
              ) : (
                filteredActivePorts.map((item) => {
                  const isPinned = pinnedPorts.includes(item.port);
                  return (
                    <div
                      key={`${item.port}-${item.pid}`}
                      className="p-2.5 rounded-lg border border-white/[0.05] bg-white/[0.015] hover:border-white/15 transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                          <span className="text-xs font-mono font-bold text-white">:{item.port}</span>
                          <Badge
                            variant="outline"
                            className="text-[8px] font-mono px-1.5 py-0 h-4 border-white/10 text-white/70 bg-black/30 truncate max-w-[100px]"
                          >
                            {item.framework}
                          </Badge>
                          {item.managedByWakeup && (
                            <Badge
                              variant="outline"
                              className="text-[7px] uppercase font-mono px-1 py-0 h-4 border-emerald-500/30 text-emerald-300 bg-emerald-500/10"
                            >
                              Wakeup
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {item.browserOpenable !== false && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="w-5 h-5 text-white/40 hover:text-white"
                              onClick={() => window.open(`http://localhost:${item.port}`, "_blank")}
                              title="Open in browser"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="w-5 h-5 text-white/40 hover:text-white"
                            onClick={() => copyPortUrl(item.port)}
                            title="Copy URL"
                          >
                            {copiedPort === item.port ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className={`w-5 h-5 ${isPinned ? "text-amber-400" : "text-white/30 hover:text-white"}`}
                            onClick={() => handleTogglePin(item.port)}
                            title={isPinned ? "Unpin port" : "Pin port"}
                          >
                            {isPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                          </Button>
                          {item.protected ? (
                            <span
                              className="w-5 h-5 flex items-center justify-center text-white/20"
                              title="Protected system or agent process"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          ) : (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="w-5 h-5 text-rose-400/70 hover:text-rose-300 hover:bg-rose-500/10"
                              onClick={() => {
                                setStopError(null);
                                setStopTarget(item);
                              }}
                              title={`Stop ${item.processName || "process"} (PID ${item.pid})`}
                            >
                              <Square className="w-2.5 h-2.5 fill-current" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[9px] font-mono text-white/40">
                        <span className="truncate">
                          {item.processName || "Unknown process"} · PID {item.pid}
                        </span>
                        <span className="shrink-0">{item.bindAddress}</span>
                      </div>
                    </div>
                  );
                })
              )}

              {inactivePinnedPorts.length > 0 && (
                <div className="pt-2 mt-2 border-t border-white/[0.05] space-y-1">
                  <div className="text-[9px] font-mono uppercase text-white/30 px-1">
                    Pinned (Not Running)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inactivePinnedPorts.map((pin) => (
                      <button
                        key={pin}
                        type="button"
                        onClick={() => handleTogglePin(pin)}
                        className="px-2 py-0.5 rounded bg-black/30 border border-white/[0.06] text-[9px] font-mono text-white/40 hover:text-white/80 flex items-center gap-1 cursor-pointer"
                        title="Not running — click to unpin"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-white/20" />
                        :{pin}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: PROJECTS & QUICK LAUNCH */}
          <div className="flex flex-col min-h-0 border border-white/[0.06] bg-white/[0.01] rounded-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-white/[0.05] flex items-center justify-between gap-2 shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
                <FolderCode className="w-3.5 h-3.5 text-primary" /> Active Project
              </span>
              <div className="flex items-center gap-1">
                {workspacePath && (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="w-6 h-6 text-white/40 hover:text-[#007acc]"
                      onClick={() => void handleOpenPath("vscode")}
                      title="Open in VS Code"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="w-6 h-6 text-white/40 hover:text-white"
                      onClick={() => void handleOpenPath("explorer")}
                      title="Open folder"
                    >
                      <Folder className="w-3.5 h-3.5" />
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[10px] text-white/60 hover:text-white"
                  onClick={() => setIsEditingPath(!isEditingPath)}
                >
                  {isEditingPath ? "Cancel" : workspacePath ? "Change" : "Add Path"}
                </Button>
              </div>
            </div>

            <div
              className="flex-1 overflow-y-auto p-3 space-y-3"
              style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}
            >
              {(isEditingPath || !workspacePath) && (
                <div className="flex gap-1.5">
                  <Input
                    value={draftPath}
                    onChange={(e) => setDraftPath(e.target.value)}
                    className="h-7 text-xs font-mono bg-black/40 border-white/10 text-white"
                    placeholder="Absolute project path..."
                  />
                  <Button
                    size="sm"
                    className="h-7 px-2.5 text-xs bg-white text-black hover:bg-white/90"
                    onClick={() => void handleSaveWorkspace()}
                  >
                    Save
                  </Button>
                </div>
              )}

              {workspacePath && (
                <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.06] space-y-1.5">
                  <div className="text-xs font-mono text-white/90 truncate" title={workspacePath}>
                    {workspacePath}
                  </div>
                  {wsGit && (wsGit.branch || wsGit.commit) && (
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-white/50">
                      <span className="flex items-center gap-1 text-amber-300/85 shrink-0">
                        <GitBranch className="w-3 h-3" /> {wsGit.branch || "detached"}
                      </span>
                      <span className="truncate">{wsGit.commit}</span>
                      {wsGit.uncommitted > 0 && (
                        <span className="px-1 rounded bg-amber-500/15 text-amber-300 shrink-0">
                          {wsGit.uncommitted} mod
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {Object.keys(wsScripts).length > 0 && (
                <div>
                  <div className="text-[9px] font-mono uppercase text-white/35 mb-1.5">Dev Scripts</div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.keys(wsScripts)
                      .slice(0, 8)
                      .map((script) => (
                        <button
                          key={script}
                          type="button"
                          onClick={() => void handleRunScript(script)}
                          className="px-2 py-1 rounded bg-white/[0.04] hover:bg-primary/20 border border-white/[0.06] hover:border-primary/30 text-[10px] font-mono text-white/85 flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 text-emerald-400" />
                          {script}
                        </button>
                      ))}
                  </div>
                </div>
              )}

              {snapshot?.workspaces && snapshot.workspaces.length > 0 && (
                <div>
                  <div className="text-[9px] font-mono uppercase text-white/35 mb-1.5">
                    Registered Projects ({snapshot.workspaces.length})
                  </div>
                  <div className="space-y-1">
                    {snapshot.workspaces.map((ws) => (
                      <button
                        key={ws.path}
                        type="button"
                        onClick={() => {
                          setWorkspacePath(ws.path);
                          localStorage.setItem("WAKEUP_WORKSPACE", ws.path);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                          ws.path === workspacePath
                            ? "bg-primary/10 border-primary/30"
                            : "bg-white/[0.02] border-white/[0.05] hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-white truncate">{ws.name}</span>
                          <span className="text-[9px] font-mono text-amber-300/80 shrink-0">
                            {ws.branch || (ws.exists ? "no-git" : "missing")}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[9px] font-mono uppercase text-white/35 mb-1.5">Quick Launch</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {["VS Code", "Terminal", "Chrome", "Docker Desktop"].map((app) => (
                    <button
                      key={app}
                      type="button"
                      onClick={() => void handleLaunchApp(app)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] text-[11px] text-white/80 flex items-center justify-between transition-colors cursor-pointer"
                    >
                      <span className="truncate">{app}</span>
                      <Play className="w-2.5 h-2.5 text-white/30 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: FILES & DIAGNOSTICS ── */}
      {activeViewTab === "files" && (
        <div className="flex-1 grid grid-cols-1 @[540px]:grid-cols-2 gap-3 min-h-0 overflow-hidden">
          {/* LAZY WORKSPACE FILES */}
          <div className="flex flex-col min-h-0 border border-white/[0.06] bg-white/[0.01] rounded-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-white/[0.05] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 text-[10px] font-mono text-white/55 min-w-0 truncate">
                <button
                  type="button"
                  onClick={() => void handleOpenSubfolder("")}
                  className="hover:text-white cursor-pointer shrink-0"
                >
                  root
                </button>
                {subPath
                  .split(/[\\/]/)
                  .filter(Boolean)
                  .map((seg, idx, arr) => {
                    const target = arr.slice(0, idx + 1).join("/");
                    return (
                      <React.Fragment key={target}>
                        <span className="text-white/25">/</span>
                        <button
                          type="button"
                          onClick={() => void handleOpenSubfolder(target)}
                          className="hover:text-white cursor-pointer truncate"
                        >
                          {seg}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </div>
              <Input
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Search files..."
                className="h-6 w-28 px-2 text-[10px] bg-black/40 border-white/10 text-white placeholder:text-white/25 shrink-0"
              />
            </div>

            <div
              className="flex-1 overflow-y-auto p-2 space-y-1"
              style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}
            >
              {!workspacePath ? (
                <div className="text-center py-8 text-[11px] text-white/30">No project selected</div>
              ) : snapshot?.workspace?.error ? (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[10px] text-rose-300">
                  {snapshot.workspace.error}
                </div>
              ) : wsFiles.length === 0 ? (
                <div className="text-center py-8 text-[11px] text-white/30">
                  {fileQuery ? "No matching files" : "Empty directory"}
                </div>
              ) : (
                wsFiles.slice(0, 50).map((f) =>
                  f.isDirectory ? (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => void handleOpenSubfolder(subPath ? `${subPath}/${f.name}` : f.name)}
                      className="w-full flex items-center gap-2 px-2 py-1 rounded hover:bg-white/[0.05] text-[11px] text-white/85 text-left cursor-pointer"
                    >
                      <Folder className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                      <span className="truncate font-mono">{f.name}</span>
                    </button>
                  ) : (
                    <div
                      key={f.name}
                      className="flex items-center gap-2 px-2 py-1 rounded hover:bg-white/[0.03] text-[11px] text-white/65"
                    >
                      <File className="w-3.5 h-3.5 text-white/35 shrink-0" />
                      <span className="truncate font-mono">{f.name}</span>
                    </div>
                  )
                )
              )}
            </div>
          </div>

          {/* DIAGNOSTICS & MACHINE ACCESS */}
          <div className="flex flex-col min-h-0 border border-white/[0.06] bg-white/[0.01] rounded-xl overflow-hidden p-3 space-y-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Connection Diagnostics
            </div>
            <div className="p-3 rounded-lg bg-black/30 border border-white/[0.05] space-y-1.5 text-[10px] font-mono">
              <div className="flex justify-between text-white/60">
                <span>Transport</span>
                <span>{mode === "gateway" ? "Cloud Gateway (WSS)" : `Local Dev (${snapshot?.agent.port ?? 3131})`}</span>
              </div>
              <div className="flex justify-between text-white/60">
                <span>Companion</span>
                <span>v{snapshot?.agent.version ?? "2.0.0"}</span>
              </div>
              <div className="flex justify-between text-white/60">
                <span>Hostname</span>
                <span>{snapshot?.agent.hostname ?? "unknown"}</span>
              </div>
              <div className="flex justify-between text-white/60">
                <span>Uptime</span>
                <span>{snapshot?.agent.uptimeSec ?? 0}s</span>
              </div>
              <div className="flex justify-between text-white/60">
                <span>State</span>
                <span>{connState}</span>
              </div>
              {lastError && (
                <div className="text-rose-400 pt-1.5 border-t border-white/5">{lastError.message}</div>
              )}
            </div>

            {selectedMachineId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void revokeMachine(selectedMachineId)}
                className="border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs cursor-pointer"
              >
                Revoke Machine Access
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ── SAFE PROCESS STOP CONFIRMATION DIALOG ── */}
      <AlertDialog open={stopTarget !== null} onOpenChange={(open) => !open && setStopTarget(null)}>
        <AlertDialogContent className="bg-[#0f0f11] border border-white/10 text-white rounded-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-sm">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              Stop Process on Port :{stopTarget?.port}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-white/60 space-y-2 pt-1">
              <div className="p-2.5 rounded-lg bg-black/40 border border-white/10 font-mono text-[11px] text-white/80 space-y-1">
                <div>Process: {stopTarget?.processName || "Unknown"}</div>
                <div>PID: {stopTarget?.pid}</div>
                <div>Bind: {stopTarget?.bindAddress}:{stopTarget?.port}</div>
                {stopTarget?.executablePath && (
                  <div className="truncate">Path: {stopTarget.executablePath}</div>
                )}
              </div>
              {sharedPortsCount > 1 && (
                <div className="text-amber-300 text-[11px]">
                  Warning: PID {stopTarget?.pid} owns {sharedPortsCount} listening ports. Stopping it will close all of them.
                </div>
              )}
              {stopError && <div className="text-rose-400 text-[11px]">{stopError}</div>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={stopping}
              className="bg-white/5 border-white/10 text-white hover:bg-white/10"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={stopping}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmStop(Boolean(stopError));
              }}
              className="bg-rose-600 hover:bg-rose-500 text-white"
            >
              {stopping ? "Stopping..." : stopError ? "Force Stop" : "Graceful Stop"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
