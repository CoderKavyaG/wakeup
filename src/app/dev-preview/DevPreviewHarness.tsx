"use client";

import React, { useEffect } from "react";
import { ProjectsWidget } from "@/components/widgets/ProjectsWidget";
import { FocusPanelWidget } from "@/components/widgets/FocusPanelWidget";
import { MachineControlWidget } from "@/components/widgets/MachineControlWidget";
import { MobileWorkspaceShell } from "@/components/mobile/MobileWorkspaceShell";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { useProjectStore } from "@/store/useProjectStore";
import { useTaskStore } from "@/store/useTaskStore";
import { useNoteStore } from "@/store/useNoteStore";

const SYNTHETIC_PROJECTS = [
  {
    id: "demo-proj-1",
    name: "Wakeup Core",
    description: "Developer workspace uniting Projects OS, Focus capture, Cockpit (Cmd+K), and Machine Control.",
    status: "active",
    phase: "in_development",
    tags: ["Next.js", "TypeScript", "Prisma"],
    folderPath: "C:\\workspace\\wakeup-core",
    githubUrl: "https://github.com/example/wakeup-core",
    liveUrl: "https://preview.example.dev",
    workspace: "main",
    type: "code",
    priority: "high",
    pinned: true,
    health: 92,
    techStack: ["Next.js 16", "React 19", "Tailwind v4"],
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-04T15:00:00Z",
  },
  {
    id: "demo-proj-2",
    name: "Machine Gateway",
    description: "Authenticated WebSocket relay enforcing Ed25519 identity and scoped capabilities.",
    status: "active",
    phase: "launched",
    tags: ["Node.js", "WebSocket", "Ed25519"],
    folderPath: "C:\\workspace\\machine-gateway",
    githubUrl: "https://github.com/example/machine-gateway",
    workspace: "main",
    type: "code",
    priority: "high",
    pinned: false,
    health: 96,
    techStack: ["Node 24", "ws", "Ed25519"],
    createdAt: "2026-11-28T10:00:00Z",
    updatedAt: "2026-12-04T14:00:00Z",
  },
  {
    id: "demo-proj-3",
    name: "Design Tokens",
    description: "Surface hierarchy, monospace micro-labels, and optical prism marketing assets.",
    status: "planning",
    phase: "sketching",
    tags: ["CSS", "Three.js"],
    workspace: "main",
    type: "experiment",
    priority: "medium",
    pinned: false,
    health: 88,
    techStack: ["Tailwind v4", "Three.js"],
    createdAt: "2026-12-02T10:00:00Z",
    updatedAt: "2026-12-04T12:00:00Z",
  },
];

const SYNTHETIC_TASKS = [
  {
    id: "demo-task-1",
    title: "Verify No-AI deterministic fallback on Focus capture",
    completed: false,
    priority: "high" as const,
    dueDate: "2026-12-05",
    projectId: "demo-proj-1",
    createdAt: "2026-12-04T09:00:00Z",
  },
  {
    id: "demo-task-2",
    title: "Review Ed25519 pairing approval and capability allowlist",
    completed: false,
    priority: "medium" as const,
    dueDate: "2026-12-05",
    projectId: "demo-proj-2",
    createdAt: "2026-12-04T10:30:00Z",
  },
  {
    id: "demo-task-3",
    title: "Audit canonical metadata across public routes",
    completed: true,
    priority: "low" as const,
    projectId: "demo-proj-1",
    createdAt: "2026-12-03T16:00:00Z",
  },
];

const SYNTHETIC_NOTES = [
  {
    id: "demo-note-1",
    content: "Workspace-code consent stays OFF by default until toggled in AI Settings.",
    projectId: "demo-proj-1",
    category: "note",
    createdAt: "2026-12-04T11:00:00Z",
  },
  {
    id: "demo-note-2",
    content: "All machine actions require paired Ed25519 key + server-side capability allowlist.",
    projectId: "demo-proj-2",
    category: "note",
    createdAt: "2026-12-04T12:15:00Z",
  },
];

const SYNTHETIC_IDEAS = [
  {
    id: "demo-idea-1",
    content: "Quick keyboard filter for stale deployments in Projects OS",
    projectId: "demo-proj-1",
    starred: true,
    status: "validated",
    createdAt: "2026-12-04T08:00:00Z",
  },
];

const SYNTHETIC_MACHINES = [
  {
    id: "demo-machine-1",
    displayName: "WORKSTATION-WIN11 (Demo)",
    platform: "win32",
    hostname: "dev-workstation-demo",
    agentVersion: "2.0.0",
    capabilities: [
      "machine.snapshot",
      "ports.list",
      "processes.stop",
      "workspace.scan",
      "workspace.readTopicFiles",
      "workspace.launchScript",
      "application.launch",
    ],
    online: true,
    lastSeenAt: "2026-12-04T18:00:00Z",
    revokedAt: null,
    createdAt: "2026-12-01T10:00:00Z",
  },
];

function installSyntheticFetchInterceptor() {
  if (typeof window === "undefined") return () => {};
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("/api/")) {
      const json = (data: unknown) =>
        new Response(JSON.stringify(data), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (url.startsWith("/api/machines")) return json({ machines: SYNTHETIC_MACHINES });
      if (url.startsWith("/api/machine/")) {
        return json({
          online: true,
          machine: {
            cpu: 18,
            ram: 42,
            platform: "win32",
            hostname: "dev-workstation-demo",
            uptime: 14820,
          },
          ports: [
            { port: 3000, pid: 14220, process: "node.exe", label: "Next.js Web", category: "dev_stack", browserOpenable: true },
            { port: 8080, pid: 18912, process: "node.exe", label: "Machine Gateway", category: "dev_stack", browserOpenable: false },
          ],
          workspaces: [],
        });
      }
      if (url.startsWith("/api/auth/token")) {
        return json({
          hasGithubToken: false,
          hasVercelToken: false,
          hasGroqApiKey: false,
          hasOpenrouterApiKey: false,
          aiMode: "none",
          aiProviderPreference: "auto",
          aiAllowWorkspaceCode: false,
        });
      }
      if (url.startsWith("/api/projects")) return json(SYNTHETIC_PROJECTS);
      if (url.startsWith("/api/tasks")) return json(SYNTHETIC_TASKS);
      if (url.startsWith("/api/notes")) return json(SYNTHETIC_NOTES);
      if (url.startsWith("/api/ideas")) return json(SYNTHETIC_IDEAS);
      return json({});
    }
    return originalFetch(input, init);
  };
  return () => {
    window.fetch = originalFetch;
  };
}

class PreviewErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { err: string | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { err: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { err: `${error.name}: ${error.message}` };
  }
  render() {
    if (this.state.err) {
      return (
        <div className="p-6 font-mono text-xs text-red-300">
          Preview error: {this.state.err}
        </div>
      );
    }
    return this.props.children;
  }
}

export function DevPreviewHarness({ view }: { view: string }) {
  const ready = useBootstrapStore((s) => s.loaded);

  useEffect(() => {
    const restoreFetch = installSyntheticFetchInterceptor();

    useBootstrapStore.setState({
      loaded: true,
      loading: false,
      userId: "demo-user-preview",
      hasGithubToken: false,
      vercel: { hasToken: false, deployments: [], projects: [], analytics: {} },
      ai: {
        mode: "none",
        providerPreference: "auto",
        allowWorkspaceCode: false,
        hasGroqApiKey: false,
        hasOpenrouterApiKey: false,
      },
      telegramLinked: false,
      ideas: SYNTHETIC_IDEAS,
    });
    useProjectStore.setState({
      projects: SYNTHETIC_PROJECTS as never[],
      loading: false,
      error: null,
    });
    useTaskStore.setState({
      tasks: SYNTHETIC_TASKS,
      loading: false,
      error: null,
    });
    useNoteStore.setState({
      notes: SYNTHETIC_NOTES,
      loading: false,
      error: null,
    });

    return restoreFetch;
  }, []);

  if (!ready) {
    return <div className="min-h-screen bg-[#070709]" />;
  }

  if (view === "mobile") {
    return (
      <div className="min-h-screen bg-[#070709] flex justify-center">
        <div className="w-[390px] max-w-full overflow-x-hidden bg-[#070709]">
          <MobileWorkspaceShell onRequestDesktop={() => {}} />
        </div>
      </div>
    );
  }

  return (
    <div className="dark min-h-screen bg-[#070709] p-6 text-[#F4F4F5]">
      <div className="mx-auto max-w-[1180px]">
        <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2 text-[11px] font-mono text-white/45">
          <span>WAKEUP WORKSPACE — SYNTHETIC FIXTURE CAPTURE ({view.toUpperCase()})</span>
          <span>NO-AI MODE · ZERO EXTERNAL CALLS</span>
        </div>
        <div className="h-[680px] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0a0f]">
          <PreviewErrorBoundary>
            {view === "focus" ? (
              <FocusPanelWidget />
            ) : view === "machine" ? (
              <MachineControlWidget />
            ) : (
              <ProjectsWidget />
            )}
          </PreviewErrorBoundary>
        </div>
      </div>
    </div>
  );
}
