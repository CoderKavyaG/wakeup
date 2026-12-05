"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  X,
  FolderPlus,
  CheckSquare,
  Command,
  GitBranch,
  Server,
  Brain,
  Sparkles,
} from "lucide-react";
import { useProjectStore } from "@/store/useProjectStore";
import { useTaskStore } from "@/store/useTaskStore";
import { useNoteStore } from "@/store/useNoteStore";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { useProjectOSStore } from "@/store/useProjectOSStore";
import { useMachineConnection } from "@/lib/machineConnection";
import {
  getCockpitExploredStorageKey,
  getGettingStartedStorageKey,
  shouldAutoShowGettingStarted,
  type GettingStartedStatus,
} from "@/lib/onboardingState";

export function OnboardingGuide() {
  const loaded = useBootstrapStore((s) => s.loaded);
  const userId = useBootstrapStore((s) => s.userId);
  const hasGithubToken = useBootstrapStore((s) => s.hasGithubToken);
  const vercel = useBootstrapStore((s) => s.vercel);
  const ai = useBootstrapStore((s) => s.ai);

  const projects = useProjectStore((s) => s.projects);
  const tasks = useTaskStore((s) => s.tasks);
  const notes = useNoteStore((s) => s.notes);
  const openProjectOS = useProjectOSStore((s) => s.open);
  const { machines } = useMachineConnection();

  const [visible, setVisible] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [cockpitExplored, setCockpitExplored] = useState(false);

  const storageKey = useMemo(() => getGettingStartedStorageKey(userId), [userId]);
  const cockpitKey = useMemo(() => getCockpitExploredStorageKey(userId), [userId]);

  useEffect(() => {
    if (!loaded || typeof window === "undefined") return;

    // Preserve legacy wakeup_onboarded="true" as completed (never remove it!)
    const legacyOnboarded = localStorage.getItem("wakeup_onboarded") === "true";
    let savedStatus = localStorage.getItem(storageKey) as GettingStartedStatus | null;
    if (!savedStatus && legacyOnboarded) {
      savedStatus = "completed";
      localStorage.setItem(storageKey, "completed");
    }

    setCockpitExplored(localStorage.getItem(cockpitKey) === "true");

    if (savedStatus === "minimized") {
      setVisible(true);
      setMinimized(true);
      return;
    }

    const shouldShow = shouldAutoShowGettingStarted({
      savedStatus,
      projectsCount: projects.length,
      tasksCount: tasks.length,
      notesCount: notes.length,
      hasGithubToken,
      hasVercelToken: !!vercel?.hasToken,
      aiMode: ai?.mode ?? "none",
      machinesCount: machines.length,
    });

    if (shouldShow) {
      setVisible(true);
      setMinimized(false);
    } else if (savedStatus === "dismissed" || savedStatus === "completed") {
      setVisible(false);
    }
  }, [
    loaded,
    storageKey,
    cockpitKey,
    projects.length,
    tasks.length,
    notes.length,
    hasGithubToken,
    vercel?.hasToken,
    ai?.mode,
    machines.length,
  ]);

  useEffect(() => {
    const handleReopen = () => {
      if (typeof window !== "undefined") {
        localStorage.setItem(storageKey, "active");
      }
      setMinimized(false);
      setVisible(true);
    };
    window.addEventListener("restart_onboarding", handleReopen);
    window.addEventListener("wakeup:open-getting-started", handleReopen);
    return () => {
      window.removeEventListener("restart_onboarding", handleReopen);
      window.removeEventListener("wakeup:open-getting-started", handleReopen);
    };
  }, [storageKey]);

  const handleDismiss = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem(storageKey, "dismissed");
      localStorage.setItem("wakeup_onboarded", "true");
    }
    setVisible(false);
  };

  const handleToggleMinimize = () => {
    const next = !minimized;
    setMinimized(next);
    if (typeof window !== "undefined") {
      localStorage.setItem(storageKey, next ? "minimized" : "active");
    }
  };

  const items = [
    {
      id: "project",
      title: "Create your first project",
      description: "Track builds, links, and tasks — no GitHub required.",
      optional: false,
      done: projects.length > 0,
      icon: FolderPlus,
      onClick: () => openProjectOS(),
    },
    {
      id: "task",
      title: "Capture your first task",
      description: "Type a task or thought in the Focus Panel.",
      optional: false,
      done: tasks.length > 0,
      icon: CheckSquare,
      onClick: () => {
        const el = document.getElementById("focus-panel-textarea") as HTMLTextAreaElement | null;
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus();
        }
      },
    },
    {
      id: "cockpit",
      title: "Explore Cockpit (⌘K)",
      description: "Search projects, jump to actions, or add widgets.",
      optional: true,
      done: cockpitExplored,
      icon: Command,
      onClick: () => {
        setCockpitExplored(true);
        if (typeof window !== "undefined") {
          localStorage.setItem(cockpitKey, "true");
        }
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));
      },
    },
    {
      id: "github",
      title: "Connect GitHub",
      description: "Sync repositories, commit history, and open issues.",
      optional: true,
      done: hasGithubToken,
      icon: GitBranch,
      onClick: () => window.dispatchEvent(new CustomEvent("wakeup:open-github-settings")),
    },
    {
      id: "machine",
      title: "Connect your machine",
      description: "Pair Wakeup Companion for live ports and local workspaces.",
      optional: true,
      done: machines.length > 0,
      icon: Server,
      onClick: () => window.open("/pair", "_blank"),
    },
    {
      id: "ai",
      title: "Configure AI",
      description: "Optional BYOK setup for code review and AI answers.",
      optional: true,
      done: ai?.mode === "byok",
      icon: Brain,
      onClick: () => window.dispatchEvent(new CustomEvent("wakeup:open-ai-settings")),
    },
  ];

  const coreDone = items.filter((i) => !i.optional && i.done).length;
  const totalDone = items.filter((i) => i.done).length;

  if (!visible) return null;

  return (
    <section
      aria-label="Getting Started"
      className="mb-4 bg-[#0f0f11] border border-white/10 rounded-xl overflow-hidden shadow-lg"
    >
      <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-white/[0.04] bg-[#0a0a0f]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-white font-mono">
                Welcome to Wakeup
              </h2>
              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-primary/10 border border-primary/20 text-primary">
                {coreDone}/2 Core · {totalDone}/{items.length} Done
              </span>
            </div>
            {!minimized && (
              <p className="text-[11px] text-white/55 truncate mt-0.5">
                Start with a project or task. Connect GitHub, machines, or AI whenever you need them.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleToggleMinimize}
            className="p-1.5 rounded-md text-white/45 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            title={minimized ? "Expand Getting Started" : "Minimize Getting Started"}
            aria-label={minimized ? "Expand Getting Started" : "Minimize Getting Started"}
          >
            {minimized ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="px-2 py-1 rounded-md text-[10px] font-mono uppercase tracking-wider text-white/45 hover:text-white hover:bg-white/5 transition-colors flex items-center gap-1 cursor-pointer"
            title="Dismiss Getting Started"
          >
            <X className="w-3 h-3" />
            <span>Dismiss</span>
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`group text-left p-3 rounded-lg border transition-all duration-150 flex items-start gap-2.5 cursor-pointer ${
                  item.done
                    ? "bg-emerald-500/[0.04] border-emerald-500/20 hover:border-emerald-500/35"
                    : "bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.04] hover:border-white/15"
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {item.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Circle className="w-4 h-4 text-white/25 group-hover:text-white/50 transition-colors" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-3 h-3 text-white/50 shrink-0" />
                    <span
                      className={`text-xs font-medium truncate ${
                        item.done ? "text-emerald-300/90 line-through" : "text-white"
                      }`}
                    >
                      {item.title}
                    </span>
                    {item.optional && !item.done && (
                      <span className="text-[8px] font-mono uppercase px-1 py-0.5 rounded bg-white/5 text-white/40 border border-white/5 shrink-0">
                        Optional
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-white/45 leading-snug mt-1">
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
