"use client";

import React, { useMemo, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { Project, useProjectStore } from "@/store/useProjectStore";
import { Task, useTaskStore } from "@/store/useTaskStore";
import { useNoteStore } from "@/store/useNoteStore";
import {
  detectDeterministicInputType,
  extractMentionedProject,
  parseDeterministicDate,
  parseDeterministicPriority,
  toLocalDateString,
} from "@/lib/deterministicCapture";
import { getGettingStartedStorageKey } from "@/lib/onboardingState";
import { MobileReadOnlyMachineCard } from "./MobileReadOnlyMachineCard";
import { MobileProjectDetailSheet } from "./MobileProjectDetailSheet";
import { AiSettingsModal } from "../layout/AiSettingsModal";
import {
  Brain,
  Check,
  CheckSquare,
  Circle,
  Edit3,
  FolderGit2,
  Home,
  Lightbulb,
  LogOut,
  Monitor,
  NotebookPen,
  Plus,
  PlusCircle,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";

type MobileTab = "home" | "focus" | "projects" | "capture";
type FocusSubTab = "tasks" | "notes" | "ideas";
type TaskFilter = "open" | "today" | "done";
type CaptureKind = "auto" | "task" | "idea" | "note";

interface MobileWorkspaceShellProps {
  onRequestDesktop: () => void;
}

function phaseBadge(phase?: string) {
  switch (phase) {
    case "launched":
      return { label: "Launched", cls: "bg-emerald-500/15 border-emerald-500/30 text-emerald-400" };
    case "in_development":
      return { label: "In Dev", cls: "bg-sky-500/15 border-sky-500/25 text-sky-300" };
    case "sketching":
      return { label: "Planning", cls: "bg-amber-500/15 border-amber-500/25 text-amber-300" };
    default:
      return { label: "Idea", cls: "bg-violet-500/15 border-violet-500/25 text-violet-300" };
  }
}

function priorityDot(priority?: string) {
  if (priority === "high") return "bg-rose-400";
  if (priority === "medium") return "bg-amber-400";
  return "bg-white/35";
}

export function MobileWorkspaceShell({ onRequestDesktop }: MobileWorkspaceShellProps) {
  const { data: session } = useSession();
  const loaded = useBootstrapStore((s) => s.loaded);
  const userId = useBootstrapStore((s) => s.userId);
  const ai = useBootstrapStore((s) => s.ai);
  const derived = useBootstrapStore((s) => s.derived);
  const ideas = useBootstrapStore((s) => s.ideas);
  const addIdea = useBootstrapStore((s) => s.addIdea);
  const toggleIdeaStar = useBootstrapStore((s) => s.toggleIdeaStar);
  const deleteIdea = useBootstrapStore((s) => s.deleteIdea);

  const { projects, addProject } = useProjectStore();
  const { tasks, addTask, updateTask, toggleTask, deleteTask } = useTaskStore();
  const { notes, addNote, deleteNote } = useNoteStore();

  const [tab, setTab] = useState<MobileTab>("home");
  const [focusSubTab, setFocusSubTab] = useState<FocusSubTab>("tasks");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("open");
  const [projectFilterId, setProjectFilterId] = useState<string>("all");
  const [projectSearch, setProjectSearch] = useState("");
  const [phaseFilter, setPhaseFilter] = useState<string>("all");

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [isAiSettingsOpen, setIsAiSettingsOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);

  // Onboarding guide state synchronized with localStorage keys
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("wakeup_onboarded") === "true";
  });

  // Home quick inline capture
  const [homeDraft, setHomeDraft] = useState("");
  const [homeSaving, setHomeSaving] = useState(false);
  const [homeBanner, setHomeBanner] = useState<string | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);

  // Dedicated Capture Tab state
  const [captureKind, setCaptureKind] = useState<CaptureKind>("auto");
  const [captureText, setCaptureText] = useState("");
  const [captureProjectId, setCaptureProjectId] = useState<string>("");
  const [captureDueDate, setCaptureDueDate] = useState<string>(() => toLocalDateString());
  const [capturePriority, setCapturePriority] = useState<"low" | "medium" | "high">("medium");
  const [captureSaving, setCaptureSaving] = useState(false);
  const [captureResultBanner, setCaptureResultBanner] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  // Focus task editor modal
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPriority, setEditPriority] = useState<"low" | "medium" | "high">("medium");
  const [editDueDate, setEditDueDate] = useState("");
  const [editProjectId, setEditProjectId] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Focus inline new note / idea inputs
  const [inlineFocusInput, setInlineFocusInput] = useState("");
  const [inlineSaving, setInlineSaving] = useState(false);
  const [inlineFocusError, setInlineFocusError] = useState<string | null>(null);

  // New Project sheet
  const [isNewProjectOpen, setIsNewProjectOpen] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjPhase, setNewProjPhase] = useState<"idea" | "sketching" | "in_development" | "launched">("in_development");
  const [newProjGithub, setNewProjGithub] = useState("");
  const [newProjLive, setNewProjLive] = useState("");
  const [creatingProj, setCreatingProj] = useState(false);
  const [newProjError, setNewProjError] = useState<string | null>(null);

  const todayStr = toLocalDateString();
  const storageKey = getGettingStartedStorageKey(userId);
  const isStorageDismissed =
    typeof window !== "undefined" &&
    (localStorage.getItem(storageKey) === "dismissed" ||
      localStorage.getItem(storageKey) === "completed");
  const showOnboardingCard =
    loaded &&
    !onboardingDismissed &&
    !isStorageDismissed &&
    (projects.length === 0 || tasks.length === 0);

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    if (typeof window !== "undefined") {
      localStorage.setItem(storageKey, "dismissed");
      localStorage.setItem("wakeup_onboarded", "true");
    }
  };

  const todayAndPendingTasks = useMemo(() => {
    const todayIncomplete = tasks.filter((t) => !t.completed && t.dueDate === todayStr);
    if (todayIncomplete.length > 0) return todayIncomplete;
    return tasks.filter((t) => !t.completed);
  }, [tasks, todayStr]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (projectFilterId !== "all" && t.projectId !== projectFilterId) return false;
      if (taskFilter === "open") return !t.completed;
      if (taskFilter === "today") return !t.completed && t.dueDate === todayStr;
      return t.completed;
    });
  }, [tasks, projectFilterId, taskFilter, todayStr]);

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (phaseFilter !== "all" && (p.phase || "idea") !== phaseFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.summary || "").toLowerCase().includes(q)
      );
    });
  }, [projects, projectSearch, phaseFilter]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const aiMode = ai?.mode ?? "none";
  const detectedCaptureType = detectDeterministicInputType(captureText);
  const resolvedAutoKind = detectedCaptureType === "task" ? "task" : "note";
  const effectiveCaptureKind: "task" | "idea" | "note" =
    captureKind === "auto" ? resolvedAutoKind : captureKind;

  const userInitial = session?.user?.name
    ? session.user.name[0].toUpperCase()
    : session?.user?.email
      ? session.user.email[0].toUpperCase()
      : "W";

  const handleQuickHomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = homeDraft.trim();
    if (!raw || homeSaving) return;
    setHomeSaving(true);
    setHomeError(null);
    setHomeBanner(null);
    try {
      const { cleanedText, matchedProject } = extractMentionedProject(raw, projects);
      const text = cleanedText || raw;
      const detected = detectDeterministicInputType(text);
      if (detected === "task") {
        const { date, stripped } = parseDeterministicDate(text);
        const saved = await addTask({
          title: stripped || text,
          priority: parseDeterministicPriority(text),
          dueDate: date ? toLocalDateString(date) : todayStr,
          projectId: matchedProject?.id,
        });
        if (!saved) {
          throw new Error(useTaskStore.getState().error || "Failed to save task");
        }
        setHomeBanner(matchedProject ? `Saved task to ${matchedProject.name}` : "Saved task");
      } else {
        const savedNote = await addNote(text, matchedProject?.id);
        if (!savedNote) {
          throw new Error(useNoteStore.getState().error || "Failed to save note");
        }
        setHomeBanner(matchedProject ? `Saved note to ${matchedProject.name}` : "Saved note");
      }
      setHomeDraft("");
      window.setTimeout(() => setHomeBanner(null), 2400);
    } catch (err) {
      setHomeError(err instanceof Error ? err.message : "Failed to save item");
    } finally {
      setHomeSaving(false);
    }
  };

  const handleDedicatedCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = captureText.trim();
    if (!raw || captureSaving) return;
    setCaptureSaving(true);
    setCaptureError(null);
    setCaptureResultBanner(null);

    try {
      const { cleanedText, matchedProject } = extractMentionedProject(raw, projects);
      const targetProjId = captureProjectId || matchedProject?.id || "";
      const targetProjName =
        projects.find((p) => p.id === targetProjId)?.name || matchedProject?.name || null;
      const finalText = cleanedText || raw;

      if (effectiveCaptureKind === "task") {
        const { date, stripped } = parseDeterministicDate(finalText);
        const cleanTitle = stripped
          .replace(/\b(urgent|high priority|low priority)\b/gi, "")
          .replace(/\s{2,}/g, " ")
          .trim();
        const due = date ? toLocalDateString(date) : captureDueDate || undefined;
        const prio =
          capturePriority !== "medium"
            ? capturePriority
            : parseDeterministicPriority(finalText);
        const saved = await addTask({
          title: cleanTitle || finalText,
          priority: prio,
          dueDate: due,
          projectId: targetProjId || undefined,
        });
        if (!saved) {
          throw new Error(useTaskStore.getState().error || "Failed to save task");
        }
        setCaptureResultBanner(
          targetProjName ? `Saved task under ${targetProjName}` : "Saved task to Focus"
        );
      } else if (effectiveCaptureKind === "idea") {
        await addIdea(finalText, targetProjId || null);
        setCaptureResultBanner(
          targetProjName ? `Saved idea to ${targetProjName}` : "Saved idea"
        );
      } else {
        const savedNote = await addNote(finalText, targetProjId || undefined);
        if (!savedNote) {
          throw new Error(useNoteStore.getState().error || "Failed to save note");
        }
        setCaptureResultBanner(
          targetProjName ? `Saved note to ${targetProjName}` : "Saved note"
        );
      }

      setCaptureText("");
      setCapturePriority("medium");
    } catch (err) {
      setCaptureError(err instanceof Error ? err.message : "Failed to save item");
    } finally {
      setCaptureSaving(false);
    }
  };

  const handleInlineFocusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inlineFocusInput.trim();
    if (!raw || inlineSaving) return;
    setInlineSaving(true);
    setInlineFocusError(null);
    try {
      const { cleanedText, matchedProject } = extractMentionedProject(raw, projects);
      const projId =
        projectFilterId !== "all" ? projectFilterId : matchedProject?.id || undefined;
      const text = cleanedText || raw;

      if (focusSubTab === "tasks") {
        const { date, stripped } = parseDeterministicDate(text);
        const saved = await addTask({
          title: stripped || text,
          priority: parseDeterministicPriority(text),
          dueDate: date ? toLocalDateString(date) : taskFilter === "today" ? todayStr : undefined,
          projectId: projId,
        });
        if (!saved) {
          throw new Error(useTaskStore.getState().error || "Failed to add task");
        }
      } else if (focusSubTab === "notes") {
        const savedNote = await addNote(text, projId);
        if (!savedNote) {
          throw new Error(useNoteStore.getState().error || "Failed to add note");
        }
      } else {
        await addIdea(text, projId || null);
      }
      setInlineFocusInput("");
    } catch (err) {
      setInlineFocusError(err instanceof Error ? err.message : "Failed to save item");
    } finally {
      setInlineSaving(false);
    }
  };

  const openTaskEditor = (task: Task) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditPriority(task.priority || "medium");
    setEditDueDate(task.dueDate || "");
    setEditProjectId(task.projectId || "");
    setEditError(null);
  };

  const handleSaveEditedTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask || !editTitle.trim() || editSaving) return;
    setEditSaving(true);
    setEditError(null);
    try {
      await updateTask(editingTask.id, {
        title: editTitle.trim(),
        priority: editPriority,
        dueDate: editDueDate || undefined,
        projectId: editProjectId || undefined,
      });
      setEditingTask(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to update task");
    } finally {
      setEditSaving(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim() || creatingProj) return;
    setCreatingProj(true);
    setNewProjError(null);
    try {
      await addProject({
        name: newProjName.trim(),
        description: newProjDesc.trim(),
        status: newProjPhase === "launched" ? "completed" : "active",
        phase: newProjPhase,
        tags: [],
        githubUrl: newProjGithub.trim() || undefined,
        liveUrl: newProjLive.trim() || undefined,
      });
      setNewProjName("");
      setNewProjDesc("");
      setNewProjGithub("");
      setNewProjLive("");
      setIsNewProjectOpen(false);
    } catch (err) {
      setNewProjError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setCreatingProj(false);
    }
  };

  const projectNameFor = (projectId?: string | null) => {
    if (!projectId) return null;
    return projects.find((p) => p.id === projectId)?.name || null;
  };

  return (
    <div className="min-h-dvh w-full bg-[#070709] text-[#F4F4F5] flex flex-col overflow-x-hidden">
      {/* Compact Sticky Top Header */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-white/[0.06] bg-[#0a0a0f]/95 backdrop-blur-md px-4 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-[#141413] border border-white/10 flex items-center justify-center shrink-0">
            <svg width="18" height="18" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <path
                d="M16 22L23.4 43L32 27.5L40.6 43L48 22"
                stroke="#10B57E"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tracking-tight text-white truncate">
                {session?.user?.name || "Wakeup"}
              </span>
            </div>
            <p className="text-[10px] font-mono uppercase tracking-wider text-white/45">
              Mobile Companion
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsAiSettingsOpen(true)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer transition-colors ${
              aiMode === "byok"
                ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
                : "border-white/10 bg-[#141417] text-white/70 hover:text-white"
            }`}
          >
            <Brain className="h-3 w-3" />
            <span>{aiMode === "byok" ? "AI: BYOK" : "No-AI"}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAccountMenuOpen((v) => !v)}
            aria-label="Account and display options"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141417] text-xs font-mono font-bold text-white cursor-pointer"
          >
            {userInitial}
          </button>
        </div>
      </header>

      {/* Account / Desktop Escape Hatch Drawer */}
      {isAccountMenuOpen && (
        <div className="border-b border-white/[0.08] bg-[#0f0f11] px-4 py-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-white/70">
            <span className="truncate font-mono">{session?.user?.email || "Signed in"}</span>
            <button
              type="button"
              onClick={() => setIsAccountMenuOpen(false)}
              className="p-1 text-white/50 hover:text-white cursor-pointer"
              aria-label="Close account options"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setIsAccountMenuOpen(false);
                onRequestDesktop();
              }}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#141417] px-3 text-xs font-medium text-white/85 cursor-pointer"
            >
              <Monitor className="h-3.5 w-3.5 text-[#7C5CFC]" />
              <span>Desktop grid</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut({ callbackUrl: "/" })}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4 pb-24 space-y-4">
        {!loaded && (
          <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 text-xs font-mono text-white/55">
            Loading workspace…
          </div>
        )}

        {/* HOME TAB */}
        {tab === "home" && (
          <div className="space-y-4">
            {showOnboardingCard && (
              <section className="rounded-xl border border-[#7C5CFC]/25 bg-[#0f0f11] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#7C5CFC]" />
                    <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                      Getting Started
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={dismissOnboarding}
                    className="text-[10px] font-mono uppercase text-white/45 hover:text-white cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="text-xs text-white/60 leading-relaxed">
                  Starts in No-AI mode. Add a project or capture a task below whenever you are ready.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTab("projects");
                      setIsNewProjectOpen(true);
                    }}
                    className="flex-1 min-h-[38px] rounded-lg border border-white/10 bg-[#141417] text-xs font-medium text-white cursor-pointer"
                  >
                    + New Project
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("capture")}
                    className="flex-1 min-h-[38px] rounded-lg bg-[#7C5CFC] text-xs font-medium text-white cursor-pointer"
                  >
                    Quick Capture
                  </button>
                </div>
              </section>
            )}

            {/* Status Metrics Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTab("focus");
                  setFocusSubTab("tasks");
                  setTaskFilter("open");
                }}
                className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-3 text-left cursor-pointer"
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                  Focus
                </div>
                <div className="mt-1 text-lg font-semibold text-white">
                  {tasks.filter((t) => !t.completed).length}
                </div>
                <div className="text-[10px] font-mono text-emerald-400">
                  {derived?.totalToday ?? 0} today
                </div>
              </button>
              <button
                type="button"
                onClick={() => setTab("projects")}
                className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-3 text-left cursor-pointer"
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                  Projects
                </div>
                <div className="mt-1 text-lg font-semibold text-white">
                  {projects.length}
                </div>
                <div className="text-[10px] font-mono text-sky-300">
                  {projects.filter((p) => p.phase === "launched").length} live
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("focus");
                  setFocusSubTab("notes");
                }}
                className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-3 text-left cursor-pointer"
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-white/45">
                  Memory
                </div>
                <div className="mt-1 text-lg font-semibold text-white">
                  {notes.length + ideas.length}
                </div>
                <div className="text-[10px] font-mono text-amber-300">
                  {ideas.length} ideas
                </div>
              </button>
            </div>

            {/* Instant Quick Capture */}
            <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75">
                  Quick Capture
                </h2>
                <span className="text-[10px] font-mono text-emerald-400">
                  Deterministic · No-AI
                </span>
              </div>
              <form onSubmit={handleQuickHomeSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={homeDraft}
                  onChange={(e) => setHomeDraft(e.target.value)}
                  placeholder="Fix bug tomorrow or save a note…"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#141417] px-3 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={homeSaving || !homeDraft.trim()}
                  className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-[#7C5CFC] px-3.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  Save
                </button>
              </form>
              {homeBanner && (
                <p className="text-xs font-mono text-emerald-400">{homeBanner}</p>
              )}
              {homeError && (
                <p role="alert" className="text-xs font-mono text-red-400">
                  {homeError}
                </p>
              )}
            </section>

            {/* Today's Focus Tasks */}
            <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75">
                  Today &amp; Up Next
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setTab("focus");
                    setFocusSubTab("tasks");
                  }}
                  className="text-[11px] font-mono text-[#7C5CFC] cursor-pointer"
                >
                  View all →
                </button>
              </div>
              {todayAndPendingTasks.length === 0 ? (
                <p className="py-2 text-xs text-white/45">All caught up. Capture a task anytime.</p>
              ) : (
                <ul className="divide-y divide-white/[0.05]">
                  {todayAndPendingTasks.slice(0, 5).map((task) => {
                    const projName = projectNameFor(task.projectId);
                    return (
                      <li key={task.id} className="py-2 flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => void toggleTask(task.id)}
                          aria-label={`Mark "${task.title}" complete`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-white/5 cursor-pointer"
                        >
                          <Circle className="h-4.5 w-4.5 text-white/40" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openTaskEditor(task)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="text-sm text-white truncate">{task.title}</div>
                          <div className="mt-0.5 flex items-center gap-2 text-[10px] font-mono text-white/45">
                            <span className={`h-1.5 w-1.5 rounded-full ${priorityDot(task.priority)}`} />
                            <span>{task.dueDate || "No date"}</span>
                            {projName && <span className="text-[#7C5CFC] truncate">@{projName}</span>}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Recently Active Projects */}
            <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75">
                  Active Projects
                </h2>
                <button
                  type="button"
                  onClick={() => setTab("projects")}
                  className="text-[11px] font-mono text-[#7C5CFC] cursor-pointer"
                >
                  Browse all →
                </button>
              </div>
              {projects.length === 0 ? (
                <p className="py-2 text-xs text-white/45">No projects yet. Create one under Projects.</p>
              ) : (
                <div className="space-y-2">
                  {projects.slice(0, 4).map((p) => {
                    const badge = phaseBadge(p.phase);
                    const openCount = tasks.filter((t) => !t.completed && t.projectId === p.id).length;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProjectId(p.id)}
                        className="w-full rounded-lg border border-white/[0.06] bg-[#141417] p-3 text-left flex items-center justify-between gap-3 hover:border-white/15 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{p.name}</div>
                          <div className="mt-0.5 text-[11px] text-white/50 truncate">
                            {p.summary || p.description || "Open project details"}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className={`rounded-full border px-2 py-0.5 text-[9px] font-mono uppercase ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[10px] font-mono text-white/40">
                            {openCount} tasks
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent Notes & Ideas */}
            {(notes.length > 0 || ideas.length > 0) && (
              <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75">
                    Recent Notes &amp; Ideas
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setTab("focus");
                      setFocusSubTab("notes");
                    }}
                    className="text-[11px] font-mono text-[#7C5CFC] cursor-pointer"
                  >
                    Open →
                  </button>
                </div>
                <div className="space-y-2">
                  {notes.slice(0, 2).map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg border border-white/[0.05] bg-[#141417] px-3 py-2 text-xs text-white/80 line-clamp-2"
                    >
                      {n.content}
                    </div>
                  ))}
                  {ideas.slice(0, 2).map((idea) => (
                    <div
                      key={idea.id}
                      className="rounded-lg border border-amber-500/15 bg-amber-500/[0.05] px-3 py-2 text-xs text-white/85 flex items-start gap-2"
                    >
                      <Lightbulb className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{idea.content}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Read-Only Machine Card */}
            <MobileReadOnlyMachineCard />
          </div>
        )}

        {/* FOCUS TAB */}
        {tab === "focus" && (
          <div className="space-y-3.5">
            {/* Segmented Mode Track (Design System Pattern) */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center bg-black/40 p-0.5 rounded-full border border-white/10">
                {(["tasks", "notes", "ideas"] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setFocusSubTab(sub)}
                    className={`px-3.5 py-1.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer ${
                      focusSubTab === sub
                        ? "bg-white text-black shadow-sm"
                        : "text-white/55 hover:text-white"
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>

              {projects.length > 0 && (
                <select
                  aria-label="Filter by project"
                  value={projectFilterId}
                  onChange={(e) => setProjectFilterId(e.target.value)}
                  className="h-9 max-w-[140px] rounded-lg border border-white/10 bg-[#141417] px-2 text-xs text-white/80 focus:outline-none"
                >
                  <option value="all">All projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Inline Quick Add */}
            <form onSubmit={handleInlineFocusSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={inlineFocusInput}
                onChange={(e) => setInlineFocusInput(e.target.value)}
                placeholder={
                  focusSubTab === "tasks"
                    ? "New task (e.g. Deploy fix tomorrow)…"
                    : focusSubTab === "notes"
                      ? "Write a quick developer note…"
                      : "Capture an idea…"
                }
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0f0f11] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
              />
              <button
                type="submit"
                disabled={inlineSaving || !inlineFocusInput.trim()}
                className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl bg-[#7C5CFC] px-4 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add</span>
              </button>
            </form>
            {inlineFocusError && (
              <p role="alert" className="text-xs font-mono text-red-400">
                {inlineFocusError}
              </p>
            )}

            {focusSubTab === "tasks" && (
              <>
                <div className="flex items-center gap-1.5">
                  {(["open", "today", "done"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTaskFilter(f)}
                      className={`rounded-full border px-3 py-1 text-[10px] font-mono uppercase tracking-wider cursor-pointer ${
                        taskFilter === f
                          ? "border-[#7C5CFC]/50 bg-[#7C5CFC]/20 text-white"
                          : "border-white/10 bg-[#0f0f11] text-white/55"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>

                {filteredTasks.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-6 text-center text-xs text-white/45">
                    No tasks match this view.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {filteredTasks.map((task) => {
                      const projName = projectNameFor(task.projectId);
                      return (
                        <li
                          key={task.id}
                          className="rounded-xl border border-white/[0.06] bg-[#0f0f11] px-3 py-2.5 flex items-center gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => void toggleTask(task.id)}
                            aria-label={`Toggle task "${task.title}"`}
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-white/5 cursor-pointer"
                          >
                            {task.completed ? (
                              <Check className="h-4.5 w-4.5 text-emerald-400" />
                            ) : (
                              <Circle className="h-4.5 w-4.5 text-white/40" />
                            )}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm font-medium truncate ${
                                task.completed ? "line-through text-white/45" : "text-white"
                              }`}
                            >
                              {task.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] font-mono text-white/45">
                              <span className={`h-1.5 w-1.5 rounded-full ${priorityDot(task.priority)}`} />
                              <span>{task.priority}</span>
                              {task.dueDate && <span>· {task.dueDate}</span>}
                              {projName && <span className="text-[#7C5CFC]">@{projName}</span>}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openTaskEditor(task)}
                            aria-label={`Edit "${task.title}"`}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/45 hover:bg-white/5 hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteTask(task.id)}
                            aria-label={`Delete "${task.title}"`}
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/45 hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}

            {focusSubTab === "notes" && (
              <div className="space-y-2">
                {notes.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-6 text-center text-xs text-white/45">
                    No notes saved yet.
                  </div>
                ) : (
                  notes
                    .filter((n) => projectFilterId === "all" || n.projectId === projectFilterId)
                    .map((n) => {
                      const pName = projectNameFor(n.projectId);
                      return (
                        <div
                          key={n.id}
                          className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs leading-relaxed text-white/85 whitespace-pre-wrap flex-1">
                              {n.content}
                            </div>
                            <button
                              type="button"
                              onClick={() => void deleteNote(n.id)}
                              aria-label="Delete note"
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/40 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-white/40">
                            <span>{pName ? `@${pName}` : "General"}</span>
                            <span>{new Date(n.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            )}

            {focusSubTab === "ideas" && (
              <div className="space-y-2">
                {ideas.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-6 text-center text-xs text-white/45">
                    No ideas captured yet.
                  </div>
                ) : (
                  ideas
                    .filter((i) => projectFilterId === "all" || i.projectId === projectFilterId)
                    .map((idea) => (
                      <div
                        key={idea.id}
                        className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-3.5 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs leading-relaxed text-white/90">{idea.content}</p>
                          <div className="flex items-center gap-2 text-[10px] font-mono text-white/45">
                            <span>{idea.status}</span>
                            {idea.project?.name && (
                              <span className="text-[#7C5CFC]">@{idea.project.name}</span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void toggleIdeaStar(idea.id)}
                          aria-label="Star idea"
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer ${
                            idea.starred ? "text-amber-400" : "text-white/35"
                          }`}
                        >
                          <Star className={`h-4 w-4 ${idea.starred ? "fill-amber-400" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteIdea(idea.id)}
                          aria-label="Delete idea"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/35 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                )}
              </div>
            )}
          </div>
        )}

        {/* PROJECTS TAB */}
        {tab === "projects" && (
          <div className="space-y-3.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
                <input
                  type="text"
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  placeholder="Search projects…"
                  className="w-full rounded-xl border border-white/10 bg-[#0f0f11] py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsNewProjectOpen(true)}
                className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#7C5CFC] px-3.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>New</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none" }}>
              {[
                { id: "all", label: "All" },
                { id: "launched", label: "Launched" },
                { id: "in_development", label: "In Dev" },
                { id: "sketching", label: "Planning" },
                { id: "idea", label: "Idea" },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPhaseFilter(p.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[10px] font-mono uppercase tracking-wider cursor-pointer ${
                    phaseFilter === p.id
                      ? "border-[#7C5CFC]/50 bg-[#7C5CFC]/20 text-white"
                      : "border-white/10 bg-[#0f0f11] text-white/55"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {filteredProjects.length === 0 ? (
              <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-6 text-center text-xs text-white/45">
                No projects match that filter.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredProjects.map((project) => {
                  const badge = phaseBadge(project.phase);
                  const openCount = tasks.filter(
                    (t) => !t.completed && t.projectId === project.id
                  ).length;
                  const latestCommit = (project as Project & { commits?: { message?: string }[] })
                    .commits?.[0]?.message;

                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => setSelectedProjectId(project.id)}
                      className="w-full rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 text-left space-y-2 hover:border-white/15 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {project.name}
                          </div>
                          <p className="mt-0.5 text-xs text-white/55 line-clamp-2">
                            {project.summary || project.description || "Tap for project overview"}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-mono uppercase ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05] text-[10px] font-mono text-white/45">
                        <span>{openCount} open tasks</span>
                        {latestCommit ? (
                          <span className="truncate max-w-[180px] text-white/55">
                            {latestCommit}
                          </span>
                        ) : (
                          <span>{project.githubUrl ? "GitHub linked" : "Manual workspace"}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* DEDICATED CAPTURE TAB */}
        {tab === "capture" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <NotebookPen className="h-4 w-4 text-[#7C5CFC]" />
                  <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                    Capture
                  </h2>
                </div>
                <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[9px] font-mono uppercase text-emerald-400">
                  No API key needed
                </span>
              </div>

              {/* Type Selector */}
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
                {(["auto", "task", "idea", "note"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCaptureKind(k)}
                    className={`min-h-[36px] rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer ${
                      captureKind === k
                        ? "bg-white text-black shadow-sm"
                        : "text-white/55 hover:text-white"
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>

              <form onSubmit={handleDedicatedCapture} className="space-y-3.5">
                <div className="space-y-1.5">
                  <textarea
                    rows={4}
                    value={captureText}
                    onChange={(e) => setCaptureText(e.target.value)}
                    placeholder="Capture a task, idea, or note… Try: Fix auth edge case tomorrow @Wakeup"
                    className="w-full rounded-xl border border-white/10 bg-[#141417] p-3 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
                  />
                  <div className="flex items-center justify-between text-[10px] font-mono text-white/45">
                    <span>
                      Will save as:{" "}
                      <strong className="text-white uppercase">{effectiveCaptureKind}</strong>
                    </span>
                    <span>Supports @project and dates</span>
                  </div>
                </div>

                {/* Project selector */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-mono uppercase tracking-wider text-white/50">
                    Link to Project
                  </label>
                  <select
                    aria-label="Select project for capture"
                    value={captureProjectId}
                    onChange={(e) => setCaptureProjectId(e.target.value)}
                    className="w-full h-10 rounded-lg border border-white/10 bg-[#141417] px-3 text-xs text-white focus:outline-none"
                  >
                    <option value="">General (no project)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {effectiveCaptureKind === "task" && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-mono uppercase tracking-wider text-white/50">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={captureDueDate}
                        onChange={(e) => setCaptureDueDate(e.target.value)}
                        className="w-full h-10 rounded-lg border border-white/10 bg-[#141417] px-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-mono uppercase tracking-wider text-white/50">
                        Priority
                      </label>
                      <select
                        aria-label="Task priority"
                        value={capturePriority}
                        onChange={(e) =>
                          setCapturePriority(e.target.value as "low" | "medium" | "high")
                        }
                        className="w-full h-10 rounded-lg border border-white/10 bg-[#141417] px-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>
                  </div>
                )}

                {captureError && (
                  <p className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {captureError}
                  </p>
                )}

                {captureResultBanner && (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    <span>{captureResultBanner}</span>
                    <button
                      type="button"
                      onClick={() => setTab("focus")}
                      className="font-mono underline cursor-pointer"
                    >
                      View in Focus
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={captureSaving || !captureText.trim()}
                  className="w-full min-h-[46px] rounded-xl bg-[#7C5CFC] text-sm font-semibold text-white hover:bg-[#6d4de8] disabled:opacity-50 cursor-pointer"
                >
                  {captureSaving ? "Saving…" : `Save ${effectiveCaptureKind}`}
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Bottom One-Handed Navigation */}
      <nav
        aria-label="Mobile workspace navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0a0a0f]/95 backdrop-blur-md px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {[
            { id: "home" as const, label: "Home", icon: Home },
            { id: "focus" as const, label: "Focus", icon: CheckSquare },
            { id: "projects" as const, label: "Projects", icon: FolderGit2 },
            { id: "capture" as const, label: "Capture", icon: PlusCircle },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl transition-colors cursor-pointer ${
                  active
                    ? "bg-[#7C5CFC]/15 text-white"
                    : "text-white/50 hover:text-white/80"
                }`}
              >
                <Icon
                  className={`h-4.5 w-4.5 ${active ? "text-[#7C5CFC]" : "text-current"}`}
                />
                <span className="text-[10px] font-mono font-medium tracking-wide">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Lightweight Project Details Sheet */}
      {selectedProject && (
        <MobileProjectDetailSheet
          project={selectedProject}
          onClose={() => setSelectedProjectId(null)}
        />
      )}

      {/* Task Editor Sheet */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl border border-white/10 bg-[#0f0f11] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                Edit Task
              </h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-1 text-white/50 hover:text-white cursor-pointer"
                aria-label="Close task editor"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedTask} className="space-y-3">
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2.5 text-sm text-white focus:border-[#7C5CFC] focus:outline-none"
                required
              />
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  aria-label="Edit priority"
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value as "low" | "medium" | "high")}
                  className="h-10 rounded-lg border border-white/10 bg-[#141417] px-2.5 text-xs text-white"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                <input
                  type="date"
                  value={editDueDate}
                  onChange={(e) => setEditDueDate(e.target.value)}
                  className="h-10 rounded-lg border border-white/10 bg-[#141417] px-2.5 text-xs text-white"
                />
              </div>
              <select
                aria-label="Edit linked project"
                value={editProjectId}
                onChange={(e) => setEditProjectId(e.target.value)}
                className="w-full h-10 rounded-lg border border-white/10 bg-[#141417] px-2.5 text-xs text-white"
              >
                <option value="">General (no project)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {editError && (
                <p role="alert" className="text-xs font-mono text-red-400">
                  {editError}
                </p>
              )}
              <button
                type="submit"
                disabled={editSaving || !editTitle.trim()}
                className="w-full min-h-[44px] rounded-xl bg-white text-black text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {editSaving ? "Saving…" : "Save changes"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* New Project Sheet */}
      {isNewProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70">
          <div className="w-full max-w-md rounded-t-2xl border border-white/10 bg-[#0f0f11] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                New Project
              </h3>
              <button
                type="button"
                onClick={() => setIsNewProjectOpen(false)}
                className="p-1 text-white/50 hover:text-white cursor-pointer"
                aria-label="Close new project modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProject} className="space-y-3">
              <input
                type="text"
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="Project name"
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2.5 text-sm text-white focus:border-[#7C5CFC] focus:outline-none"
                required
              />
              <textarea
                rows={2}
                value={newProjDesc}
                onChange={(e) => setNewProjDesc(e.target.value)}
                placeholder="Short summary (optional)"
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white focus:border-[#7C5CFC] focus:outline-none"
              />
              <select
                aria-label="Project phase"
                value={newProjPhase}
                onChange={(e) =>
                  setNewProjPhase(
                    e.target.value as "idea" | "sketching" | "in_development" | "launched"
                  )
                }
                className="w-full h-10 rounded-lg border border-white/10 bg-[#141417] px-2.5 text-xs text-white"
              >
                <option value="in_development">In Development</option>
                <option value="sketching">Planning</option>
                <option value="idea">Idea</option>
                <option value="launched">Launched</option>
              </select>
              <input
                type="url"
                value={newProjGithub}
                onChange={(e) => setNewProjGithub(e.target.value)}
                placeholder="GitHub URL (optional)"
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white focus:border-[#7C5CFC] focus:outline-none"
              />
              <input
                type="url"
                value={newProjLive}
                onChange={(e) => setNewProjLive(e.target.value)}
                placeholder="Live URL (optional)"
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white focus:border-[#7C5CFC] focus:outline-none"
              />
              {newProjError && (
                <p role="alert" className="text-xs font-mono text-red-400">
                  {newProjError}
                </p>
              )}
              <button
                type="submit"
                disabled={creatingProj || !newProjName.trim()}
                className="w-full min-h-[44px] rounded-xl bg-[#7C5CFC] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {creatingProj ? "Creating…" : "Create Project"}
              </button>
            </form>
          </div>
        </div>
      )}

      <AiSettingsModal isOpen={isAiSettingsOpen} onClose={() => setIsAiSettingsOpen(false)} />
    </div>
  );
}
