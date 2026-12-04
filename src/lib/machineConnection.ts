"use client";

import { useEffect, useState } from "react";
import { getAgentUrl } from "@/lib/agentClient";
import { MachineCapability } from "@/lib/machineProtocol";

export type ConnectionState =
  | "disconnected"
  | "discovering"
  | "synchronizing"
  | "connected"
  | "degraded"
  | "reconnecting"
  | "offline"
  | "revoked"
  | "error"
  | "unauthorized";

export interface RegisteredMachine {
  id: string;
  displayName: string;
  platform: string;
  hostname: string;
  agentVersion: string;
  protocolVersion: number;
  capabilities: string[];
  lastSeenAt: string | null;
  online: boolean;
  presenceState: "online" | "offline";
}

export type PortCategory = "development" | "databases" | "containers" | "system" | "other";

export interface ListeningPort {
  port: number;
  protocol: "tcp";
  bindAddress: string;
  pid: number;
  processName: string | null;
  executablePath: string | null;
  commandLine: string | null;
  framework: string;
  category?: PortCategory;
  browserOpenable?: boolean;
  startedAt: string | null;
  managedByWakeup: boolean;
  protected: boolean;
}

export interface WorkspaceStatus {
  path: string;
  name: string;
  exists: boolean;
  branch: string;
  uncommitted: number;
  lastCommit: string;
  npmScripts: Record<string, string>;
}

export interface FileItem {
  name: string;
  isDirectory: boolean;
}

export interface MachineSnapshot {
  agent: {
    version: string;
    instanceId: string;
    uptimeSec: number;
    platform: string;
    hostname: string;
    port: number;
  };
  machine: {
    cpu: number;
    ram: number;
    totalMemGb: number;
    freeMemGb: number;
  };
  ports: ListeningPort[];
  portsError: string | null;
  workspaces: WorkspaceStatus[];
  workspacesError: string | null;
  workspace: {
    path: string;
    exists: boolean;
    files: FileItem[];
    git: { branch: string; commit: string; uncommitted: number; error: string | null } | null;
    npmScripts: Record<string, string>;
    error: string | null;
  };
  timestamp: string;
}

export interface ConnectionErrorInfo {
  code: "offline" | "unauthorized" | "timeout" | "server_error" | "unknown";
  message: string;
  at: string;
}

export interface MachineConnectionStore {
  state: ConnectionState;
  mode: "gateway" | "local" | "none";
  machines: RegisteredMachine[];
  selectedMachineId: string | null;
  snapshot: MachineSnapshot | null;
  lastSyncedAt: string | null;
  stale: boolean;
  reconnectAttempts: number;
  lastError: ConnectionErrorInfo | null;
}

type Listener = (store: MachineConnectionStore) => void;

const POLL_INTERVAL_MS = 8000;
const BASE_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 30000;
const MAX_AUTO_RETRIES = 4;

function isLocalhostBrowser(): boolean {
  return (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  );
}

class MachineConnectionManager {
  private store: MachineConnectionStore = {
    state: "disconnected",
    mode: "none",
    machines: [],
    selectedMachineId: null,
    snapshot: null,
    lastSyncedAt: null,
    stale: false,
    reconnectAttempts: 0,
    lastError: null,
  };

  private listeners = new Set<Listener>();
  private generation = 0;
  private abortController: AbortController | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private workspacePath = "";
  private lifecycleAttached = false;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.store);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStore(): MachineConnectionStore {
    return this.store;
  }

  setWorkspacePath(path: string) {
    if (this.workspacePath === path) return;
    this.workspacePath = path;
    if (this.store.state === "connected" || this.store.state === "degraded") {
      void this.syncSnapshot();
    }
  }

  selectMachine(machineId: string) {
    if (this.store.selectedMachineId === machineId) return;
    this.emit({ selectedMachineId: machineId, snapshot: null });
    void this.connect();
  }

  private emit(patch: Partial<MachineConnectionStore>) {
    this.store = { ...this.store, ...patch };
    for (const listener of this.listeners) {
      listener(this.store);
    }
  }

  private clearTimers() {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleNextPoll() {
    this.clearTimers();
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    this.pollTimer = setTimeout(() => {
      void this.syncSnapshot();
    }, POLL_INTERVAL_MS);
  }

  private scheduleReconnect() {
    this.clearTimers();
    const attempt = this.store.reconnectAttempts + 1;
    if (attempt > MAX_AUTO_RETRIES) {
      this.emit({ state: "offline", stale: Boolean(this.store.snapshot) });
      return;
    }

    const exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, attempt - 1));
    const jitter = Math.floor(Math.random() * 500);
    const delay = exp + jitter;

    this.emit({
      state: "reconnecting",
      reconnectAttempts: attempt,
      stale: Boolean(this.store.snapshot),
    });

    this.retryTimer = setTimeout(() => {
      void this.connect();
    }, delay);
  }

  attachLifecycle() {
    if (this.lifecycleAttached || typeof window === "undefined") return;
    this.lifecycleAttached = true;

    const handleResume = () => {
      if (document.visibilityState === "hidden") {
        this.clearTimers();
        return;
      }
      this.emit({ stale: Boolean(this.store.snapshot) });
      void this.connect();
    };

    window.addEventListener("visibilitychange", handleResume);
    window.addEventListener("online", handleResume);
    window.addEventListener("pageshow", handleResume);
  }

  private async fetchSnapshotOverTransport(
    signal: AbortSignal,
    allowLocalFallback = false
  ): Promise<{
    mode: "gateway" | "local";
    snapshot: MachineSnapshot;
  }> {
    // 1. Check registered cloud machines first
    const regRes = await fetch("/api/machines", { signal, cache: "no-store" });
    if (regRes.status === 401 || regRes.status === 403) {
      const err: any = new Error("Session expired or unauthorized.");
      err.status = regRes.status;
      throw err;
    }

    if (regRes.ok) {
      const regData = await regRes.json();
      const machines: RegisteredMachine[] = regData.machines || [];
      let targetId = this.store.selectedMachineId;
      if (!targetId || !machines.some((m) => m.id === targetId)) {
        const onlineMachine = machines.find((m) => m.online) || machines[0] || null;
        targetId = onlineMachine ? onlineMachine.id : null;
      }
      this.emit({ machines, selectedMachineId: targetId });

      if (machines.length === 0 && !allowLocalFallback) {
        const err: any = new Error("No paired machine configured.");
        err.code = "no_paired_machines";
        throw err;
      }

      const targetMachine = machines.find((m) => m.id === targetId);
      if (targetMachine && targetMachine.online) {
        const cmdRes = await fetch(`/api/machines/${targetMachine.id}/command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "machine.snapshot",
            payload: { workspace: this.workspacePath },
          }),
          signal,
        });
        if (cmdRes.ok) {
          const cmdData = await cmdRes.json();
          if (cmdData.status === "success" && cmdData.result) {
            return { mode: "gateway", snapshot: cmdData.result };
          }
        } else {
          const errBody = await cmdRes.json().catch(() => ({}));
          if (errBody?.code === "machine_revoked" || cmdRes.status === 403) {
            const err: any = new Error(errBody?.error || "Machine access has been revoked.");
            err.status = 403;
            err.code = "machine_revoked";
            throw err;
          }
        }
      }
    }

    // 2. Localhost fast-path fallback for local development
    const isLocalHost =
      typeof window !== "undefined" &&
      (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

    if (!isLocalHost) {
      const err: any = new Error("Your paired computer is currently offline.");
      err.status = 503;
      throw err;
    }

    const qs = this.workspacePath ? `?workspace=${encodeURIComponent(this.workspacePath)}` : "";
    const localRes = await fetch(getAgentUrl(`/snapshot${qs}`), {
      signal,
      cache: "no-store",
    });

    if (!localRes.ok) {
      const errData = await localRes.json().catch(() => ({}));
      const err: any = new Error(errData.error || "Local Wakeup Companion is offline.");
      err.status = localRes.status;
      throw err;
    }

    const snapshot: MachineSnapshot = await localRes.json();
    return { mode: "local", snapshot };
  }

  async connect(allowLocalFallback = false): Promise<void> {
    this.attachLifecycle();
    this.clearTimers();
    this.abortController?.abort();

    const gen = ++this.generation;
    const controller = new AbortController();
    this.abortController = controller;

    this.emit({
      state: this.store.snapshot ? "synchronizing" : "discovering",
      lastError: null,
    });

    try {
      const { mode, snapshot } = await this.fetchSnapshotOverTransport(
        controller.signal,
        allowLocalFallback
      );
      if (gen !== this.generation) return;

      const hasPartialErrors = Boolean(
        snapshot.portsError || snapshot.workspacesError || snapshot.workspace?.error
      );

      this.emit({
        state: hasPartialErrors ? "degraded" : "connected",
        mode,
        snapshot,
        lastSyncedAt: snapshot.timestamp || new Date().toISOString(),
        stale: false,
        reconnectAttempts: 0,
        lastError: null,
      });

      this.scheduleNextPoll();
    } catch (err: any) {
      if (err?.name === "AbortError" || gen !== this.generation) return;
      if (err?.code === "no_paired_machines") {
        this.emit({
          state: "offline",
          mode: "none",
          snapshot: null,
          stale: false,
          reconnectAttempts: 0,
          lastError: null,
        });
        return;
      }
      if (err?.code === "machine_revoked") {
        this.emit({
          state: "revoked",
          snapshot: null,
          stale: false,
          lastError: {
            code: "unauthorized",
            message: err?.message || "Machine access has been revoked.",
            at: new Date().toISOString(),
          },
        });
        return;
      }
      if (err?.status === 401 || err?.status === 403) {
        this.emit({
          state: "unauthorized",
          stale: Boolean(this.store.snapshot),
          lastError: {
            code: "unauthorized",
            message: err.message || "Unauthorized",
            at: new Date().toISOString(),
          },
        });
        return;
      }

      this.emit({
        lastError: {
          code: err?.status === 504 ? "timeout" : "offline",
          message: err?.message || "Computer is currently offline.",
          at: new Date().toISOString(),
        },
      });
      this.scheduleReconnect();
    }
  }

  async syncSnapshot(): Promise<void> {
    await this.connect();
  }

  async manualReconnect(): Promise<void> {
    this.emit({ reconnectAttempts: 0 });
    await this.connect(true);
  }

  async startAgent(): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch("/api/machine/start-agent", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || "Failed to start agent" };
      await this.manualReconnect();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to start agent" };
    }
  }

  async restartAgent(): Promise<{ ok: boolean; error?: string }> {
    try {
      this.emit({ state: "reconnecting", reconnectAttempts: 0 });
      const res = await fetch("/api/machine/restart-agent", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return { ok: false, error: data.error || "Failed to restart agent" };
      }
      await this.manualReconnect();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Failed to restart agent" };
    }
  }

  async executeAction(
    action: "processes.stop" | "workspace.open" | "workspace.launchScript" | "application.launch",
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; status: number; error?: string; code?: string }> {
    if (this.store.mode === "gateway" && this.store.selectedMachineId) {
      const res = await fetch(`/api/machines/${this.store.selectedMachineId}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
      });
      const data = await res.json().catch(() => ({}));
      await this.syncSnapshot();
      if (res.ok && data.status === "success") return { ok: true, status: 200 };
      return {
        ok: false,
        status: res.status,
        error: data.error?.message || data.error || "Command failed",
        code: data.code,
      };
    }

    // Localhost fast-path mapping
    const localEndpointMap: Record<string, string> = {
      "processes.stop": "/processes/stop",
      "workspace.open": "/open",
      "workspace.launchScript": "/run-npm-script",
      "application.launch": "/launch",
    };
    const res = await fetch(getAgentUrl(localEndpointMap[action]), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    await this.syncSnapshot();
    if (res.ok) return { ok: true, status: res.status };
    return {
      ok: false,
      status: res.status,
      error: data.message || data.error || "Action failed",
      code: data.error,
    };
  }

  async browseWorkspace(path: string, subPath = ""): Promise<FileItem[]> {
    if (this.store.mode === "gateway" && this.store.selectedMachineId) {
      const res = await fetch(`/api/machines/${this.store.selectedMachineId}/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "workspace.read", payload: { path, subPath } }),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data?.result?.files) ? data.result.files : [];
    }

    const qs = `?path=${encodeURIComponent(path)}${subPath ? `&subPath=${encodeURIComponent(subPath)}` : ""}`;
    const res = await fetch(getAgentUrl(`/files${qs}`), { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  }

  async revokeMachine(machineId: string): Promise<boolean> {
    const res = await fetch(`/api/machines/${machineId}/revoke`, { method: "POST" });
    if (!res.ok) return false;
    this.emit({
      machines: this.store.machines.filter((m) => m.id !== machineId),
      selectedMachineId: this.store.selectedMachineId === machineId ? null : this.store.selectedMachineId,
      snapshot: this.store.selectedMachineId === machineId ? null : this.store.snapshot,
    });
    await this.manualReconnect();
    return true;
  }

  private async resolveTargetMachineId(): Promise<string | null> {
    if (this.store.selectedMachineId) {
      const selected = this.store.machines.find((m) => m.id === this.store.selectedMachineId);
      if (selected?.online) return selected.id;
    }
    const existingOnline = this.store.machines.find((m) => m.online);
    if (existingOnline) return existingOnline.id;

    try {
      const res = await fetch("/api/machines", { cache: "no-store" });
      if (!res.ok) return null;
      const data = await res.json();
      const machines: RegisteredMachine[] = Array.isArray(data.machines) ? data.machines : [];
      const online = machines.find((m) => m.online);
      if (online) {
        this.emit({ machines, selectedMachineId: this.store.selectedMachineId || online.id });
        return online.id;
      }
    } catch {}
    return null;
  }

  async runMachineCommand<T = any>(
    action: MachineCapability,
    payload: Record<string, unknown> = {},
    timeoutMs?: number
  ): Promise<{ ok: true; result: T } | { ok: false; status: number; error: string; code?: string }> {
    const machineId = await this.resolveTargetMachineId();
    if (!machineId) {
      return {
        ok: false,
        status: 503,
        error: "No online paired machine connected. Start Wakeup Companion and ensure it is online.",
        code: "machine_offline",
      };
    }

    const res = await fetch(`/api/machines/${machineId}/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload, ...(timeoutMs ? { timeoutMs } : {}) }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.status === "success") {
      return { ok: true, result: data.result as T };
    }
    return {
      ok: false,
      status: res.status,
      error: data.error?.message || data.error || "Machine command failed",
      code: data.code || data.error?.code,
    };
  }

  async registerWorkspace(path: string): Promise<{ ok: boolean; path?: string; error?: string }> {
    const v2 = await this.runMachineCommand<{ success: boolean; path: string }>("workspace.register", { path });
    if (v2.ok) return { ok: true, path: v2.result?.path || path };
    if (isLocalhostBrowser() && v2.code === "machine_offline") {
      const res = await fetch(getAgentUrl("/register-workspace"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path }),
      });
      if (res.ok) return { ok: true, path };
      const err = await res.json().catch(() => ({}));
      return { ok: false, error: err.error || "Failed to register workspace" };
    }
    return { ok: false, error: v2.error };
  }

  async scanWorkspace(path: string): Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }> {
    const v2 = await this.runMachineCommand("workspace.scan", { path });
    if (v2.ok) return { ok: true, data: v2.result };
    if (isLocalhostBrowser() && v2.code === "machine_offline") {
      const res = await fetch(getAgentUrl("/scan-project"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { ok: true, data };
      return { ok: false, status: res.status, error: data.error || "Scan failed" };
    }
    return { ok: false, status: v2.status, error: v2.error };
  }

  async pickAndScanFolder(): Promise<{ ok: true; cancelled?: boolean; data?: any } | { ok: false; status: number; error: string }> {
    const v2 = await this.runMachineCommand<any>("workspace.pickFolder", {}, 60000);
    if (v2.ok) {
      if (v2.result?.cancelled) return { ok: true, cancelled: true };
      return { ok: true, cancelled: false, data: v2.result };
    }
    if (isLocalhostBrowser() && v2.code === "machine_offline") {
      const res = await fetch(getAgentUrl("/pick-and-scan-folder"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error === "No folder selected") return { ok: true, cancelled: true };
        return { ok: false, status: res.status, error: data.error || "Folder picker failed" };
      }
      return { ok: true, cancelled: false, data };
    }
    return { ok: false, status: v2.status, error: v2.error };
  }

  async generateContext(folderPath: string): Promise<{ ok: boolean; error?: string }> {
    const reg = await this.registerWorkspace(folderPath);
    if (!reg.ok) return { ok: false, error: reg.error || "Failed to register workspace" };

    const scan = await this.scanWorkspace(folderPath);
    if (!scan.ok) return { ok: false, error: scan.error };

    const aiRes = await fetch("/api/projects/generate-context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scanned: scan.data }),
    });
    const aiData = await aiRes.json().catch(() => ({}));
    if (!aiRes.ok || !aiData.claudeMd || !aiData.agentsMd) {
      return { ok: false, error: aiData.error || "Failed to generate context files" };
    }

    const writeRes = await this.runMachineCommand("workspace.writeContext", {
      path: folderPath,
      claudeMd: aiData.claudeMd,
      agentsMd: aiData.agentsMd,
    });
    if (!writeRes.ok) {
      return { ok: false, error: writeRes.error };
    }
    return { ok: true };
  }
}

export const machineConnection = new MachineConnectionManager();

export function useMachineConnection(workspacePath?: string) {
  const [store, setStore] = useState<MachineConnectionStore>(() => machineConnection.getStore());

  useEffect(() => {
    const unsub = machineConnection.subscribe(setStore);
    if (workspacePath !== undefined) {
      machineConnection.setWorkspacePath(workspacePath);
    }
    if (machineConnection.getStore().state === "disconnected") {
      void machineConnection.connect();
    }
    return unsub;
  }, []);

  useEffect(() => {
    if (workspacePath !== undefined) {
      machineConnection.setWorkspacePath(workspacePath);
    }
  }, [workspacePath]);

  return {
    ...store,
    reconnect: () => machineConnection.manualReconnect(),
    refreshSnapshot: () => machineConnection.syncSnapshot(),
    selectMachine: (id: string) => machineConnection.selectMachine(id),
    startAgent: () => machineConnection.startAgent(),
    restartAgent: () => machineConnection.restartAgent(),
    revokeMachine: (id: string) => machineConnection.revokeMachine(id),
    stopProcess: (params: {
      pid: number;
      port?: number;
      expectedProcessName?: string | null;
      expectedStartedAt?: string | null;
      force?: boolean;
      confirmed?: boolean;
    }) => machineConnection.executeAction("processes.stop", params),
    openPath: (path: string, app: "vscode" | "explorer") =>
      machineConnection.executeAction("workspace.open", { path, app }),
    launchApp: (app: string) => machineConnection.executeAction("application.launch", { app }),
    launchScript: (path: string, script: string) =>
      machineConnection.executeAction("workspace.launchScript", { path, script }),
    browseWorkspace: (path: string, subPath?: string) =>
      machineConnection.browseWorkspace(path, subPath),
  };
}
