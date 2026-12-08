"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Circle, Folder, GitBranch, Lightbulb, Search } from "lucide-react";
import { trackClientFunnelEvent } from "@/components/AnalyticsWithPrivacy";

type ModeView = "screenshots" | "projects" | "cockpit";

interface ShowcaseScreenshot {
  id: string;
  label: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  isMobile?: boolean;
}

const PRODUCT_SCREENSHOTS: ShowcaseScreenshot[] = [
  {
    id: "projects-shot",
    label: "Projects OS",
    src: "/images/showcase/projects-workspace.png",
    width: 1280,
    height: 800,
    alt: "Wakeup ProjectsWidget displaying active local and linked projects in the dark workspace",
    caption: "Organize active repositories, local builds, and manual projects in one registry.",
  },
  {
    id: "focus-shot",
    label: "Focus Panel",
    src: "/images/showcase/focus-panel.png",
    width: 1280,
    height: 800,
    alt: "Wakeup FocusPanelWidget showing Today's Focus tasks, @project tags, and Brain Dump capture",
    caption: "Capture daily priorities, @project links, and quick notes without leaving your keyboard.",
  },
  {
    id: "machine-shot",
    label: "Machine Control",
    src: "/images/showcase/machine-control.png",
    width: 1280,
    height: 800,
    alt: "Wakeup MachineControlWidget showing paired workstation telemetry, ports, and project quick launch",
    caption: "Inspect listening local ports and registered project folders from your browser.",
  },
  {
    id: "mobile-shot",
    label: "Mobile Companion",
    src: "/images/showcase/mobile-workspace.png",
    width: 430,
    height: 880,
    alt: "Wakeup MobileWorkspaceShell on a 390px viewport showing Focus counts, Quick Capture, and Active Projects",
    caption: "Capture tasks and check active projects from your phone.",
    isMobile: true,
  },
];

interface ItemTask {
  id: string;
  title: string;
  dueLabel?: string;
  kind: "task" | "note";
  done: boolean;
}

interface WorkspaceProject {
  id: string;
  name: string;
  phase: string;
  origin: "github" | "local" | "manual";
  originLabel: string;
  summary: string;
  ideas: string[];
  tasks: ItemTask[];
}

const SAMPLE_WORKSPACES: WorkspaceProject[] = [
  {
    id: "core",
    name: "Wakeup Core",
    phase: "In Development",
    origin: "github",
    originLabel: "Linked repository",
    summary:
      "Main workspace uniting Projects OS, Focus task triage, and keyboard Cockpit navigation.",
    ideas: [
      "Surface linked tasks and notes immediately when switching active projects",
      "Keep ordinary task capture deterministic with zero external AI dependency",
    ],
    tasks: [
      { id: "a", title: "Verify post-auth onboarding state persistence", kind: "task", done: true },
      { id: "b", title: "Confirm No-AI fallback works without provider keys", kind: "task", dueLabel: "Today", done: false },
    ],
  },
  {
    id: "companion",
    name: "Windows Companion",
    phase: "Active",
    origin: "local",
    originLabel: "Paired workstation",
    summary:
      "Background Windows agent communicating scoped workspace, port, and process state over Machine Gateway.",
    ideas: [
      "Keep fallback reconnect clean whenever gateway relay sessions refresh",
    ],
    tasks: [
      { id: "c", title: "Verify confirmation dialog before process stop", kind: "task", done: false },
      { id: "d", title: "Review Ed25519 challenge-response pairing approval", kind: "task", done: false },
    ],
  },
  {
    id: "roadmap",
    name: "Release Notes",
    phase: "Sketching",
    origin: "manual",
    originLabel: "Manual workspace",
    summary:
      "Planning project created straight inside Wakeup without requiring a remote repository.",
    ideas: [
      "Keep manual projects first-class alongside Git-backed workspaces",
    ],
    tasks: [
      { id: "e", title: "Review updated onboarding guide checklist", kind: "task", dueLabel: "Tomorrow", done: false },
    ],
  },
];

function classifyDeterministic(text: string): {
  kind: "task" | "note";
  cleanTitle: string;
  dueLabel?: string;
} {
  const lower = text.toLowerCase().trim();
  const verbs = [
    "fix", "build", "add", "update", "deploy", "review", "finish", "create",
    "write", "test", "check", "implement", "refactor", "debug", "verify", "setup",
  ];
  const isTask =
    verbs.some((w) => lower.startsWith(w) || lower.includes(` ${w} `)) ||
    lower.includes("today") ||
    lower.includes("tomorrow");

  let dueLabel: string | undefined;
  let stripped = text.trim();
  if (/\btoday\b/i.test(stripped)) {
    dueLabel = "Today";
    stripped = stripped.replace(/\btoday\b/gi, "").replace(/\s{2,}/g, " ").trim();
  } else if (/\btomorrow\b/i.test(stripped)) {
    dueLabel = "Tomorrow";
    stripped = stripped.replace(/\btomorrow\b/gi, "").replace(/\s{2,}/g, " ").trim();
  }

  return { kind: isTask ? "task" : "note", cleanTitle: stripped || text.trim(), dueLabel };
}

export function WorkspaceShowcase() {
  const [projects, setProjects] = useState<WorkspaceProject[]>(SAMPLE_WORKSPACES);
  const [activeId, setActiveId] = useState<string>(SAMPLE_WORKSPACES[0].id);
  const [modeView, setModeView] = useState<ModeView>("screenshots");
  const [activeShotId, setActiveShotId] = useState<string>(PRODUCT_SCREENSHOTS[0].id);
  const [draft, setDraft] = useState("");
  const [cockpitFilter, setCockpitFilter] = useState("");
  const [selectedCmd, setSelectedCmd] = useState("context");
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          trackClientFunnelEvent("pricing_or_product_interest", "workspace_section");
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const activeProject = projects.find((p) => p.id === activeId) ?? projects[0];
  const activeShot = PRODUCT_SCREENSHOTS.find((s) => s.id === activeShotId) ?? PRODUCT_SCREENSHOTS[0];

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = draft.trim();
    if (!raw) return;
    const { kind, cleanTitle, dueLabel } = classifyDeterministic(raw);
    setProjects((prev) =>
      prev.map((p) =>
        p.id !== activeProject.id
          ? p
          : {
            ...p,
            tasks: [
              { id: `d-${Date.now()}`, title: cleanTitle, dueLabel, kind, done: false },
              ...p.tasks,
            ],
          }
      )
    );
    setDraft("");
  };

  const toggleItem = (id: string) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id !== activeProject.id
          ? p
          : { ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }
      )
    );
  };

  const commands = [
    {
      id: "context",
      label: `Open context — ${activeProject.name}`,
      area: "Projects OS",
      detail: `${activeProject.summary} ${activeProject.tasks.filter((t) => !t.done).length
        } open items and ${activeProject.ideas.length} notes active.`,
    },
    {
      id: "capture",
      label: "Capture task deterministically",
      area: "Focus",
      detail:
        "Parses action verbs, notes, and dates like today or tomorrow locally—requiring zero external AI calls.",
    },
    {
      id: "machine",
      label: "Inspect paired workstation state",
      area: "Machine Control",
      detail:
        "Inspect workspace directories, active local ports, and registered scripts via Machine Gateway.",
    },
    {
      id: "switch",
      label: "Switch product workspace",
      area: "Navigation",
      detail:
        "Move between repositories and manual projects without losing the tasks or notes tied to each one.",
    },
  ].filter(
    (c) =>
      !cockpitFilter.trim() ||
      c.label.toLowerCase().includes(cockpitFilter.toLowerCase()) ||
      c.area.toLowerCase().includes(cockpitFilter.toLowerCase())
  );

  const currentCommand = commands.find((c) => c.id === selectedCmd) ?? commands[0];

  return (
    <section ref={sectionRef} id="workspace" className="scroll-mt-16 w-full border-b border-black/[0.07] bg-[#F7F8F7]">
      <div className="mx-auto max-w-[1280px]">
        {/* Top Architectural Header Strip */}
        <div className="flex flex-col justify-between gap-8 px-4 pt-20 pb-12 sm:px-8 sm:pt-24 sm:pb-14 lg:flex-row lg:items-end lg:px-10 lg:pt-28 lg:pb-16">
          <div className="max-w-2xl">
            <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-[#0E684E]">
              01 · Workspace &amp; Focus
            </p>
            <h2 className="font-[family-name:var(--font-display)] text-[clamp(1.95rem,3.6vw,3rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[#111315]">
              One surface for projects, focus capture and Cockpit.
            </h2>
            <p className="mt-4 max-w-[52ch] text-[16px] leading-[1.65] text-[#4C4F4A]">
              Keep project context, ordinary task capture, and keyboard navigation aligned—before any external AI is even enabled.
            </p>
          </div>

          {/* Clean Underline View Switch */}
          <div className="flex flex-wrap items-center gap-6 border-b border-black/12">
            <button
              type="button"
              onClick={() => setModeView("screenshots")}
              className={`-mb-px border-b-2 pb-2.5 text-[14.5px] font-medium transition-colors cursor-pointer ${modeView === "screenshots"
                ? "border-[#0E684E] text-[#111315]"
                : "border-transparent text-[#5A5D57] hover:text-[#111315]"
                }`}
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => setModeView("projects")}
              className={`-mb-px border-b-2 pb-2.5 text-[14.5px] font-medium transition-colors cursor-pointer ${modeView === "projects"
                ? "border-[#0E684E] text-[#111315]"
                : "border-transparent text-[#5A5D57] hover:text-[#111315]"
                }`}
            >
              Live Preview
            </button>
            <button
              type="button"
              onClick={() => setModeView("cockpit")}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 pb-2.5 text-[14.5px] font-medium transition-colors cursor-pointer ${modeView === "cockpit"
                ? "border-[#0E684E] text-[#111315]"
                : "border-transparent text-[#5A5D57] hover:text-[#111315]"
                }`}
            >
              <span>Cockpit</span>
              <kbd className="font-mono text-xs text-[#5A5D57]">⌘K</kbd>
            </button>
          </div>
        </div>

        {/* Deep Charcoal Wakeup Product Canvas with Consistent Horizontal Framing */}
        <div className="px-4 pb-20 sm:px-8 sm:pb-24 lg:px-10 lg:pb-28">
          <div className="overflow-hidden rounded-2xl border border-black/10 bg-[#0B0C0F] text-[#F4F4F5] shadow-[0_24px_60px_-24px_rgba(17,19,21,0.22)]">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Project Index Rail */}
            <aside
              aria-label="Workspaces"
              className="border-b border-white/10 bg-[#0C0D10] lg:col-span-4 lg:border-b-0 lg:border-r"
            >
              <div className="border-b border-white/[0.07] px-6 py-4 text-xs font-medium text-white/65">
                Workspaces
              </div>
              <div className="divide-y divide-white/[0.06]" role="tablist">
                {projects.map((p) => {
                  const isActive = p.id === activeProject.id;
                  const openCount = p.tasks.filter((t) => !t.done).length;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setActiveId(p.id);
                        setModeView("projects");
                      }}
                      className={`flex w-full items-start justify-between gap-4 px-6 py-5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2] focus-visible:ring-inset ${isActive ? "bg-white/[0.04]" : "hover:bg-white/[0.02]"
                        }`}
                    >
                      <div>
                        <div className="flex items-center gap-2.5 text-[15px] font-medium text-white">
                          <span
                            className={`h-2 w-2 rounded-full ${isActive ? "bg-[#62D9B2]" : "bg-white/35"
                              }`}
                          />
                          <span>{p.name}</span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 pl-4.5 text-xs text-white/60">
                          {p.origin === "github" ? (
                            <GitBranch className="h-3 w-3" />
                          ) : (
                            <Folder className="h-3 w-3" />
                          )}
                          <span>
                            {p.originLabel} · {p.phase}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs text-white/60">{openCount} open</span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Main Interactive Plane */}
            <div className="p-6 sm:p-10 lg:col-span-8">
              {modeView === "screenshots" ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {PRODUCT_SCREENSHOTS.map((shot) => {
                        const selected = shot.id === activeShot.id;
                        return (
                          <button
                            key={shot.id}
                            type="button"
                            onClick={() => setActiveShotId(shot.id)}
                            className={`rounded-md border px-3 py-1.5 text-xs font-mono transition-colors cursor-pointer ${selected
                              ? "border-[#62D9B2]/60 bg-[#62D9B2]/15 text-[#62D9B2]"
                              : "border-white/10 bg-white/[0.03] text-white/65 hover:text-white"
                              }`}
                          >
                            {shot.label}
                          </button>
                        );
                      })}
                    </div>
                    <span className="font-mono text-[11px] text-white/45">
                      Wakeup Desktop &amp; Mobile
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-white/10 bg-[#070709] p-2 sm:p-3">
                    <Image
                      src={activeShot.src}
                      width={activeShot.width}
                      height={activeShot.height}
                      alt={activeShot.alt}
                      className={
                        activeShot.isMobile
                          ? "mx-auto h-auto max-h-[520px] w-auto rounded-lg border border-white/10"
                          : "h-auto w-full rounded-lg border border-white/10 object-cover"
                      }
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-white/60">
                    {activeShot.caption}
                  </p>
                </div>
              ) : modeView === "projects" ? (
                <div className="space-y-8">
                  <div>
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <h3 className="font-[family-name:var(--font-display)] text-2xl font-medium tracking-tight text-white">
                        {activeProject.name}
                      </h3>
                      <span className="text-xs font-medium text-[#62D9B2]">
                        {activeProject.phase}
                      </span>
                    </div>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/60">
                      {activeProject.summary}
                    </p>
                  </div>

                  {/* Inline Hairline Focus Capture — Zero Box Borders */}
                  <div className="border-t border-white/10 pt-6">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="focus-workbench-input"
                        className="text-xs font-medium text-white/75"
                      >
                        Capture a task or note into {activeProject.name}
                      </label>
                      <span className="text-xs text-[#62D9B2]/85">
                        Deterministic parser · No API key required
                      </span>
                    </div>

                    <form
                      onSubmit={handleAdd}
                      className="flex items-center gap-3 border-b border-white/20 pb-2 focus-within:border-[#62D9B2]"
                    >
                      <input
                        id="focus-workbench-input"
                        type="text"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        placeholder="Add task… (e.g. Test auth tomorrow)"
                        className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-white placeholder:text-white/50 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="shrink-0 whitespace-nowrap rounded-sm px-2 py-1 text-sm font-medium text-[#62D9B2] transition-opacity hover:opacity-80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2]"
                      >
                        Add →
                      </button>
                    </form>

                    <div className="mt-3.5 flex flex-wrap gap-2 text-xs text-white/70">
                      {[
                        "Fix build warning today",
                        "Idea: keyboard navigation in Cockpit",
                        "Test companion handshake tomorrow",
                      ].map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          onClick={() => setDraft(sample)}
                          className="min-h-[34px] rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-left transition-colors hover:border-[#62D9B2]/50 hover:text-white cursor-pointer"
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Two Flush Ledger Columns */}
                  <div className="grid grid-cols-1 gap-8 border-t border-white/10 pt-6 sm:grid-cols-2">
                    <div>
                      <div className="mb-3 text-xs font-medium text-white/60">
                        Focus tasks &amp; notes
                      </div>
                      <ul className="divide-y divide-white/[0.07]">
                        {activeProject.tasks.slice(0, 4).map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => toggleItem(item.id)}
                              className="flex w-full items-start justify-between gap-3 py-3 text-left text-sm transition-colors hover:text-[#62D9B2] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2] focus-visible:ring-inset rounded-sm"
                            >
                              <span className="flex items-start gap-2.5">
                                {item.done ? (
                                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#62D9B2]" />
                                ) : (
                                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-white/45" />
                                )}
                                <span className={item.done ? "line-through text-white/55" : "text-white/90"}>
                                  {item.title}
                                </span>
                              </span>
                              {item.dueLabel && (
                                <span className="shrink-0 font-mono text-[11px] text-[#62D9B2]">
                                  {item.dueLabel}
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="mb-3 text-xs font-medium text-white/60">
                        Captured project context
                      </div>
                      <ul className="divide-y divide-white/[0.07]">
                        {activeProject.ideas.map((idea, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 py-3 text-sm text-white/70"
                          >
                            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#62D9B2]" />
                            <span>{idea}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                /* Inline Cockpit Palette */
                <div className="space-y-6">
                  <div className="flex items-center gap-3 border-b border-white/20 pb-3 focus-within:border-[#62D9B2]">
                    <Search className="h-4 w-4 text-white/60" />
                    <input
                      type="text"
                      value={cockpitFilter}
                      onChange={(e) => setCockpitFilter(e.target.value)}
                      placeholder="Filter Cockpit commands…"
                      aria-label="Filter Cockpit commands"
                      className="flex-1 bg-transparent text-sm text-white placeholder:text-white/50 focus:outline-none"
                    />
                    <kbd className="font-mono text-xs text-white/60">⌘K</kbd>
                  </div>

                  <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
                    <div className="divide-y divide-white/[0.06]">
                      {commands.map((cmd) => {
                        const isSel = currentCommand?.id === cmd.id;
                        return (
                          <button
                            key={cmd.id}
                            type="button"
                            onClick={() => setSelectedCmd(cmd.id)}
                            className={`flex w-full items-center justify-between gap-3 py-3.5 text-left text-sm transition-colors cursor-pointer ${isSel ? "text-white font-medium" : "text-white/55 hover:text-white"
                              }`}
                          >
                            <span>{cmd.label}</span>
                            <span className="text-xs text-[#62D9B2]">{cmd.area}</span>
                          </button>
                        );
                      })}
                    </div>

                    {currentCommand && (
                      <div className="border-t border-white/10 pt-4 sm:border-t-0 sm:border-l sm:pl-8 sm:pt-0">
                        <div className="text-xs font-medium text-[#62D9B2]">
                          {currentCommand.area}
                        </div>
                        <h4 className="mt-2 font-[family-name:var(--font-display)] text-xl font-medium text-white">
                          {currentCommand.label}
                        </h4>
                        <p className="mt-3 text-sm leading-relaxed text-white/65">
                          {currentCommand.detail}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
}
