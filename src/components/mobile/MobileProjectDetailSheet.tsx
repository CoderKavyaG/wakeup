"use client";

import React, { useEffect, useState } from "react";
import { Project, useProjectStore } from "@/store/useProjectStore";
import { useTaskStore } from "@/store/useTaskStore";
import { useNoteStore } from "@/store/useNoteStore";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { sanitizeExternalHttpUrl } from "@/lib/deterministicCapture";
import {
  ArrowLeft,
  Check,
  Circle,
  Edit3,
  ExternalLink,
  GitBranch,
  GitCommit,
  Lightbulb,
  Monitor,
  NotebookPen,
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
  const { notes, addNote } = useNoteStore();
  const { ideas, addIdea } = useBootstrapStore();

  const [projectTasks, setProjectTasks] = useState<ProjectTaskRecord[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newIdeaText, setNewIdeaText] = useState("");
  const [newNoteText, setNewNoteText] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [savingIdea, setSavingIdea] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Project inline metadata editing
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [metaName, setMetaName] = useState(project.name);
  const [metaDesc, setMetaDesc] = useState(project.summary || project.description || "");
  const [metaGithub, setMetaGithub] = useState(project.githubUrl || "");
  const [metaLive, setMetaLive] = useState(project.liveUrl || "");
  const [savingMeta, setSavingMeta] = useState(false);

  const toggleEditMeta = () => {
    if (!isEditingMeta) {
      setMetaName(project.name);
      setMetaDesc(project.summary || project.description || "");
      setMetaGithub(project.githubUrl || "");
      setMetaLive(project.liveUrl || "");
    }
    setIsEditingMeta((v) => !v);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    fetch(`/api/projects/${encodeURIComponent(project.id)}/tasks`, { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error("Unable to load project tasks");
        return r.json();
      })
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
  const projectNotes = notes.filter((n) => n.projectId === project.id);
  const safeLiveUrl = sanitizeExternalHttpUrl(project.liveUrl);
  const safeGithubUrl = sanitizeExternalHttpUrl(project.githubUrl);

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaName.trim() || savingMeta) return;
    setSavingMeta(true);
    setSheetError(null);
    try {
      await updateProject(project.id, {
        name: metaName.trim(),
        description: metaDesc.trim(),
        summary: metaDesc.trim(),
        githubUrl: metaGithub.trim() || undefined,
        liveUrl: metaLive.trim() || undefined,
      });
      if (useProjectStore.getState().error) {
        throw new Error(useProjectStore.getState().error || "Failed to update project");
      }
      setIsEditingMeta(false);
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : "Failed to save project details");
    } finally {
      setSavingMeta(false);
    }
  };

  const handlePhaseChange = async (phaseId: string) => {
    setSheetError(null);
    await updateProject(project.id, { phase: phaseId });
    const err = useProjectStore.getState().error;
    if (err) setSheetError(err);
  };

  const handleToggleProjectTask = async (taskId: string, current: boolean) => {
    setSheetError(null);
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
      if (!res.ok) throw new Error("Could not update task status");
    } catch (err) {
      setProjectTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, completed: current } : t))
      );
      setSheetError(err instanceof Error ? err.message : "Failed to update task");
    }
  };

  const handleAddFocusTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title || savingTask) return;
    setSavingTask(true);
    setSheetError(null);
    try {
      const saved = await addTask({ title, priority: "medium", projectId: project.id });
      if (!saved) {
        throw new Error(useTaskStore.getState().error || "Failed to add task");
      }
      setNewTaskTitle("");
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : "Failed to add task");
    } finally {
      setSavingTask(false);
    }
  };

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = newIdeaText.trim();
    if (!content || savingIdea) return;
    setSavingIdea(true);
    setSheetError(null);
    try {
      await addIdea(content, project.id);
      setNewIdeaText("");
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : "Failed to save idea");
    } finally {
      setSavingIdea(false);
    }
  };

  const handleAddProjectNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = newNoteText.trim();
    if (!content || savingNote) return;
    setSavingNote(true);
    setSheetError(null);
    try {
      const saved = await addNote(content, project.id);
      if (!saved) {
        throw new Error(useNoteStore.getState().error || "Failed to save note");
      }
      setNewNoteText("");
    } catch (err) {
      setSheetError(err instanceof Error ? err.message : "Failed to save note");
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${project.name} project details`}
      className="fixed inset-0 z-50 flex flex-col bg-[#070709] text-[#F4F4F5]"
    >
      <header className="shrink-0 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0a0a0f] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#141417] px-3 text-xs font-medium text-white/85 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFC]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Projects</span>
        </button>

        <span className="text-[11px] font-mono uppercase tracking-wider text-white/50 truncate">
          Project Overview
        </span>

        <button
          type="button"
          onClick={toggleEditMeta}
          aria-label="Edit project details"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#141417] px-3 text-xs font-medium text-white/80 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFC]"
        >
          <Edit3 className="h-3.5 w-3.5" />
          <span>{isEditingMeta ? "Cancel" : "Edit"}</span>
        </button>
      </header>

      <div
        className="flex-1 overflow-y-auto px-4 py-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-6"
        style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}
      >
        {sheetError && (
          <div role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {sheetError}
          </div>
        )}

        {isEditingMeta ? (
          <form onSubmit={handleSaveMeta} className="rounded-xl border border-white/10 bg-[#0f0f11] p-4 space-y-3">
            <div className="space-y-1">
              <label htmlFor="proj-edit-name" className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                Project Name
              </label>
              <input
                id="proj-edit-name"
                type="text"
                value={metaName}
                onChange={(e) => setMetaName(e.target.value)}
                required
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-sm text-white focus:border-[#7C5CFC] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="proj-edit-desc" className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                Summary
              </label>
              <textarea
                id="proj-edit-desc"
                rows={2}
                value={metaDesc}
                onChange={(e) => setMetaDesc(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-sm text-white focus:border-[#7C5CFC] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="proj-edit-gh" className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                GitHub URL
              </label>
              <input
                id="proj-edit-gh"
                type="url"
                value={metaGithub}
                onChange={(e) => setMetaGithub(e.target.value)}
                placeholder="https://github.com/..."
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white focus:border-[#7C5CFC] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="proj-edit-live" className="text-[11px] font-mono uppercase tracking-wider text-white/50">
                Live URL
              </label>
              <input
                id="proj-edit-live"
                type="url"
                value={metaLive}
                onChange={(e) => setMetaLive(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-white/10 bg-[#141417] px-3 py-2 text-xs text-white focus:border-[#7C5CFC] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={savingMeta || !metaName.trim()}
              className="w-full min-h-[44px] rounded-xl bg-white text-black text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingMeta ? "Saving…" : "Save project details"}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              {project.name}
            </h1>
            <p className="text-sm leading-relaxed text-white/70">
              {project.summary || project.description || "No summary recorded yet."}
            </p>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {PHASES.map((phase) => {
                const active = (project.phase || "idea") === phase.id;
                return (
                  <button
                    key={phase.id}
                    type="button"
                    onClick={() => void handlePhaseChange(phase.id)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-mono uppercase tracking-wider transition-colors cursor-pointer ${
                      active
                        ? "border-[#7C5CFC]/50 bg-[#7C5CFC]/20 text-white"
                        : "border-white/10 bg-[#0f0f11] text-white/55 hover:text-white"
                    }`}
                  >
                    {phase.label}
                  </button>
                );
              })}
            </div>

            {(safeLiveUrl || safeGithubUrl) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {safeLiveUrl && (
                  <a
                    href={safeLiveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300"
                  >
                    <span>Live deployment</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {safeGithubUrl && (
                  <a
                    href={safeGithubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#0f0f11] px-3 text-xs font-medium text-white/80"
                  >
                    <GitBranch className="h-3.5 w-3.5 text-amber-400" />
                    <span>Repository</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tasks */}
        <section className="border-t border-white/[0.08] pt-5 space-y-3">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white/75">
            Tasks ({linkedFocusTasks.filter((t) => !t.completed).length + projectTasks.filter((t) => !t.completed).length} open)
          </h2>

          <form onSubmit={handleAddFocusTask} className="flex items-center gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder={`Add task for ${project.name}…`}
              aria-label={`Add task for ${project.name}`}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#141417] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingTask || !newTaskTitle.trim()}
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl bg-[#7C5CFC] px-3.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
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
                <span className={`text-sm flex-1 ${t.completed ? "line-through text-white/40" : "text-white/90"}`}>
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
                <span className={`text-sm flex-1 ${pt.completed ? "line-through text-white/40" : "text-white/90"}`}>
                  {pt.title}
                </span>
              </button>
            ))}
            {linkedFocusTasks.length === 0 && projectTasks.length === 0 && (
              <p className="py-2 text-xs text-white/45">No tasks linked yet.</p>
            )}
          </div>
        </section>

        {/* Notes */}
        <section className="border-t border-white/[0.08] pt-5 space-y-3">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
            <NotebookPen className="h-3.5 w-3.5 text-emerald-400" />
            <span>Notes ({projectNotes.length})</span>
          </h2>

          <form onSubmit={handleAddProjectNote} className="flex items-center gap-2">
            <input
              type="text"
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              placeholder={`Save a note for ${project.name}…`}
              aria-label={`Save a note for ${project.name}`}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#141417] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingNote || !newNoteText.trim()}
              aria-label="Add project note"
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#141417] px-3.5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          {projectNotes.length === 0 ? (
            <p className="text-xs text-white/45">No notes saved under this project yet.</p>
          ) : (
            <ul className="space-y-2">
              {projectNotes.slice(0, 6).map((note) => (
                <li
                  key={note.id}
                  className="rounded-lg border border-white/[0.06] bg-[#0f0f11] px-3.5 py-2.5 text-sm leading-relaxed text-white/85 whitespace-pre-wrap"
                >
                  {note.content}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Ideas */}
        <section className="border-t border-white/[0.08] pt-5 space-y-3">
          <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
            <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
            <span>Ideas ({projectIdeas.length})</span>
          </h2>

          <form onSubmit={handleAddIdea} className="flex items-center gap-2">
            <input
              type="text"
              value={newIdeaText}
              onChange={(e) => setNewIdeaText(e.target.value)}
              placeholder="Capture an idea for this project…"
              aria-label={`Capture an idea for ${project.name}`}
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#141417] px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-[#7C5CFC] focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingIdea || !newIdeaText.trim()}
              aria-label="Add project idea"
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#141417] px-3.5 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          {projectIdeas.length === 0 ? (
            <p className="text-xs text-white/45">No ideas saved under this project yet.</p>
          ) : (
            <ul className="space-y-2">
              {projectIdeas.slice(0, 6).map((idea) => (
                <li
                  key={idea.id}
                  className="rounded-lg border border-amber-500/15 bg-amber-500/[0.04] px-3.5 py-2.5 text-sm text-white/85"
                >
                  {idea.content}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Commits if GitHub linked */}
        {Array.isArray(project.commits) && project.commits.length > 0 && (
          <section className="border-t border-white/[0.08] pt-5 space-y-2.5">
            <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white/75 flex items-center gap-1.5">
              <GitCommit className="h-3.5 w-3.5 text-emerald-400" />
              <span>Recent Commits</span>
            </h2>
            <ul className="divide-y divide-white/[0.05]">
              {project.commits.slice(0, 4).map((c, idx) => (
                <li key={c.sha || c.id || idx} className="py-2 text-xs text-white/75 flex items-center justify-between gap-2">
                  <span className="truncate">{c.message}</span>
                  {c.sha && (
                    <span className="shrink-0 font-mono text-[10px] text-white/40">
                      {c.sha.slice(0, 7)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="flex items-center gap-2 pt-2 text-xs text-white/45">
          <Monitor className="h-4 w-4 shrink-0" />
          <span>Full codebase tree &amp; Project OS canvas remain available on desktop.</span>
        </div>
      </div>
    </div>
  );
}
