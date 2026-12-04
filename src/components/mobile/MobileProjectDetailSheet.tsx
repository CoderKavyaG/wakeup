"use client";

import React, { useEffect, useState } from "react";
import { Project, useProjectStore } from "@/store/useProjectStore";
import { useTaskStore } from "@/store/useTaskStore";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { sanitizeExternalHttpUrl } from "@/lib/deterministicCapture";
import {
  ArrowLeft,
  Check,
  Circle,
  ExternalLink,
  GitBranch,
  GitCommit,
  Lightbulb,
  Monitor,
  Plus,
} from "lucide-react";

interface ProjectCommit {
  id?: string;
  sha?: string;
  message: string;
  date?: string;
}

interface ProjectTaskRecord {
  id: string;
  title: string;
  completed: boolean;
  priority: string;
}

interface MobileProjectDetailSheetProps {
  project: Project & { commits?: ProjectCommit[] };
  onClose: () => void;
}

const PHASES = [
  { id: "launched", label: "Launched" },
  { id: "in_development", label: "In Dev" },
  { id: "sketching", label: "Planning" },
  { id: "idea", label: "Idea" },
] as const;

export function MobileProjectDetailSheet({
  project,
  onClose,
}: MobileProjectDetailSheetProps) {
  const updateProject = useProjectStore((s) => s.updateProject);
  const { tasks, addTask, toggleTask } = useTaskStore();
  const { ideas, addIdea } = useBootstrapStore();

  const [projectTasks, setProjectTasks] = useState<ProjectTaskRecord[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newIdeaText, setNewIdeaText] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [savingIdea, setSavingIdea] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/projects/${encodeURIComponent(project.id)}/tasks`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (active && Array.isArray(list)) setProjectTasks(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [project.id]);

  const linkedFocusTasks = tasks.filter((t) => t.projectId === project.id);
  const projectIdeas = ideas.filter((i) => i.projectId === project.id);
  const safeLiveUrl = sanitizeExternalHttpUrl(project.liveUrl);
  const safeGithubUrl = sanitizeExternalHttpUrl(project.githubUrl);

  const handleToggleProjectTask = async (taskId: string, current: boolean) => {
    setProjectTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, completed: !current } : t))
    );
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.id)}/tasks/${encodeURIComponent(taskId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed: !current }),
        }
      );
      if (!res.ok) throw new Error("Failed");
    } catch {
      setProjectTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, completed: current } : t))
      );
    }
  };

  const handleAddFocusTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    setSavingTask(true);
    try {
      const saved = await addTask({ title, priority: "medium", projectId: project.id });
      if (saved) {
        setNewTaskTitle("");
      }
    } finally {
      setSavingTask(false);
    }
  };

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = newIdeaText.trim();
    if (!content) return;
    setSavingIdea(true);
    try {
      await addIdea(content, project.id);
      setNewIdeaText("");
    } catch {
      // Preserve input text when saving fails
    } finally {
      setSavingIdea(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#070709] text-[#F4F4F5]">
      <header className="shrink-0 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0a0a0f] px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#141417] px-3 text-xs font-medium text-white/85 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Projects</span>
        </button>
        <span className="text-[10px] font-mono uppercase tracking-wider text-white/45 truncate">
          Project Overview
        </span>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-5 pb-12 space-y-5">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-tight text-white">
            {project.name}
          </h1>
          <p className="text-xs leading-relaxed text-white/65">
            {project.summary || project.description || "No description recorded yet."}
          </p>

          <div className="flex flex-wrap gap-1.5 pt-1">
            {PHASES.map((phase) => {
              const active = (project.phase || "idea") === phase.id;
              return (
                <button
                  key={phase.id}
                  type="button"
                  onClick={() => void updateProject(project.id, { phase: phase.id })}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider transition-colors cursor-pointer ${
                    active
                      ? "border-[#7C5CFC]/50 bg-[#7C5CFC]/20 text-white"
                      : "border-white/10 bg-[#0f0f11] text-white/50 hover:text-white"
                  }`}
                >
                  {phase.label}
                </button>
              );
            })}
          </div>

          {(safeLiveUrl || safeGithubUrl) && (
            <div className="flex flex-wrap gap-2 pt-2">
              {safeLiveUrl && (
                <a
                  href={safeLiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300"
                >
                  <span>Live deployment</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {safeGithubUrl && (
                <a
                  href={safeGithubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#0f0f11] px-3 text-xs font-medium text-white/80"
                >
                  <GitBranch className="h-3 w-3 text-amber-400" />
                  <span>Repository</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>

        {/* Project & Focus Tasks */}
        <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75">
              Tasks ({linkedFocusTasks.filter((t) => !t.completed).length + projectTasks.filter((t) => !t.completed).length} open)
            </h2>
          </div>

          <form onSubmit={handleAddFocusTask} className="flex items-center gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add task for ${project.name}…`}
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingTask || !newTaskTitle.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#7C5CFC] px-3 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>

          <div className="divide-y divide-white/[0.05]">
            {linkedFocusTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => void toggleTask(t.id)}
                className="flex w-full min-h-[44px] items-center gap-2.5 py-2 text-left cursor-pointer"
              >
                {t.completed ? (
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-white/35 shrink-0" />
                )}
                <span className={`text-xs flex-1 ${t.completed ? "line-through text-white/40" : "text-white/90"}`}>
                  {t.title}
                </span>
              </button>
            ))}
            {projectTasks.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => void handleToggleProjectTask(pt.id, pt.completed)}
                className="flex w-full min-h-[44px] items-center gap-2.5 py-2 text-left cursor-pointer"
              >
                {pt.completed ? (
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-white/35 shrink-0" />
                )}
                <span className={`text-xs flex-1 ${pt.completed ? "line-through text-white/40" : "text-white/90"}`}>
                  {pt.title}
                </span>
              </button>
            ))}
            {linkedFocusTasks.length === 0 && projectTasks.length === 0 && (
              <p className="py-2 text-xs text-white/40">No tasks linked yet.</p>
            )}
          </div>
        </section>

        {/* Project Ideas */}
        <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-3">
          <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
            <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
            <span>Ideas ({projectIdeas.length})</span>
          </h2>

          <form onSubmit={handleAddIdea} className="flex items-center gap-2">
            <input
              type="text"
              value={newIdeaText}
              onChange={(e) => setNewIdeaText(e.target.value)}
              placeholder="Capture an idea for this project…"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingIdea || !newIdeaText.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/10 px-3 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>

          {projectIdeas.length === 0 ? (
            <p className="text-xs text-white/40">No ideas saved under this project yet.</p>
          ) : (
            <ul className="space-y-2">
              {projectIdeas.slice(0, 6).map((idea) => (
                <li
                  key={idea.id}
                  className="rounded-lg border border-white/[0.05] bg-[#141417] px-3 py-2 text-xs text-white/85"
                >
                  {idea.content}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Commits (if synced) */}
        {Array.isArray(project.commits) && project.commits.length > 0 && (
          <section className="rounded-xl border border-white/[0.06] bg-[#0f0f11] p-4 space-y-2.5">
            <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
              <GitCommit className="h-3.5 w-3.5 text-emerald-400" />
              <span>Recent Activity</span>
            </h2>
            <ul className="divide-y divide-white/[0.05]">
              {project.commits.slice(0, 3).map((c, idx) => (
                <li key={c.id || c.sha || idx} className="py-2 text-xs text-white/75">
                  <div className="truncate">{c.message}</div>
                  {c.sha && (
                    <div className="mt-0.5 text-[10px] font-mono text-white/40">
                      {c.sha.slice(0, 7)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-[#0f0f11] px-3.5 py-3 text-[11px] text-white/50">
          <Monitor className="h-3.5 w-3.5 mt-0.5 shrink-0 text-white/40" />
          <span>
            Spatial whiteboard canvas, environment links inspector, and CLAUDE.md generation open in desktop Project OS.
          </span>
        </div>
      </div>
    </div>
  );
}
