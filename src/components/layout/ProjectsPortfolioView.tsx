"use client";

import React, { useMemo, useState } from "react";
import { Project, useProjectStore } from "@/store/useProjectStore";
import { ProjectFavicon, ProjectPreviewBanner, getDomainLabel } from "./ProjectPreviewVisual";
import {
  GitBranch,
  Globe,
  Lightbulb,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Edit3,
  Check,
  X,
} from "lucide-react";

interface ProjectsPortfolioViewProps {
  projects: Project[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectProject: (id: string) => void;
  onOpenCreateModal: (defaultPhase?: "launched" | "in_development" | "sketching" | "idea") => void;
  onRequestDeleteProject: (project: Project) => void;
}

const IDEAS_PAGE_SIZE = 12;

function formatRelativeTime(dateInput?: string | Date | null): string {
  if (!dateInput) return "never";
  const ts = new Date(dateInput).getTime();
  if (Number.isNaN(ts)) return "never";
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function getPhaseStyle(phase: string) {
  switch (phase) {
    case "launched":
      return {
        label: "Launched",
        badge: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
        dot: "bg-emerald-400",
      };
    case "in_development":
      return {
        label: "In Dev",
        badge: "bg-sky-500/15 text-sky-300 border-sky-500/25",
        dot: "bg-sky-400",
      };
    case "sketching":
      return {
        label: "Planning",
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/25",
        dot: "bg-amber-400",
      };
    default:
      return {
        label: "Idea",
        badge: "bg-violet-500/15 text-violet-300 border-violet-500/25",
        dot: "bg-violet-400",
      };
  }
}

export function ProjectsPortfolioView({
  projects,
  searchQuery,
  onSearchChange,
  onSelectProject,
  onOpenCreateModal,
  onRequestDeleteProject,
}: ProjectsPortfolioViewProps) {
  const { addProject, updateProject, fetchProjects } = useProjectStore();
  const [phaseFilter, setPhaseFilter] = useState<string>("all");
  const [quickIdea, setQuickIdea] = useState("");
  const [enrichingAll, setEnrichingAll] = useState(false);

  // Ideas workspace state
  const [ideaOriginFilter, setIdeaOriginFilter] = useState<"all" | "mine" | "curated">("all");
  const [ideaTagFilter, setIdeaTagFilter] = useState<string>("all");
  const [ideaPriorityFilter, setIdeaPriorityFilter] = useState<string>("all");
  const [ideaSort, setIdeaSort] = useState<"newest" | "oldest" | "alpha">("newest");
  const [ideasVisibleCount, setIdeasVisibleCount] = useState(IDEAS_PAGE_SIZE);
  const [editingIdeaId, setEditingIdeaId] = useState<string | null>(null);
  const [ideaEditForm, setIdeaEditForm] = useState({
    name: "",
    description: "",
    priority: "medium",
    tagsText: "",
  });

  const stats = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 86_400_000;
    return {
      total: projects.length,
      launched: projects.filter((p) => p.phase === "launched").length,
      inDev: projects.filter((p) => p.phase === "in_development").length,
      planning: projects.filter((p) => p.phase === "sketching").length,
      ideas: projects.filter((p) => p.phase === "idea").length,
      recent: projects.filter((p) => new Date(p.updatedAt).getTime() >= sevenDaysAgo).length,
    };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .filter((p) => {
        if (phaseFilter === "all") {
          if (p.phase === "idea") return false;
        } else if (p.phase !== phaseFilter) {
          return false;
        }
        if (!q) return true;
        const hay = `${p.name} ${p.description || ""} ${p.role || ""} ${(p.techStack || []).join(" ")} ${(p.tags || []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, phaseFilter, searchQuery]);

  const allIdeaProjects = useMemo(() => projects.filter((p) => p.phase === "idea"), [projects]);

  const availableIdeaTags = useMemo(() => {
    const set = new Set<string>();
    for (const idea of allIdeaProjects) {
      for (const t of idea.tags || []) {
        if (t !== "curated-suggestion") set.add(t);
      }
    }
    return Array.from(set).sort().slice(0, 16);
  }, [allIdeaProjects]);

  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allIdeaProjects.filter((p) => {
      if (phaseFilter === "idea") {
        const isCurated = Boolean(p.tags?.includes("curated-suggestion"));
        if (ideaOriginFilter === "curated" && !isCurated) return false;
        if (ideaOriginFilter === "mine" && isCurated) return false;
        if (ideaTagFilter !== "all" && !(p.tags || []).includes(ideaTagFilter)) return false;
        if (ideaPriorityFilter !== "all" && p.priority !== ideaPriorityFilter) return false;
      }
      if (!q) return true;
      return `${p.name} ${p.description || ""} ${(p.tags || []).join(" ")}`.toLowerCase().includes(q);
    });

    return list.sort((a, b) => {
      if (ideaSort === "alpha") return a.name.localeCompare(b.name);
      const ta = new Date(a.updatedAt).getTime();
      const tb = new Date(b.updatedAt).getTime();
      return ideaSort === "oldest" ? ta - tb : tb - ta;
    });
  }, [allIdeaProjects, phaseFilter, ideaOriginFilter, ideaTagFilter, ideaPriorityFilter, ideaSort, searchQuery]);

  const visibleIdeas =
    phaseFilter === "all"
      ? filteredIdeas.slice(0, 6)
      : filteredIdeas.slice(0, ideasVisibleCount);

  const handleEnrichAll = async () => {
    setEnrichingAll(true);
    try {
      const targets = projects.filter((p) => p.phase !== "idea" && (p.liveUrl || p.githubUrl));
      for (const proj of targets.slice(0, 10)) {
        await fetch(`/api/projects/${proj.id}/enrich`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force: false }),
        }).catch(() => {});
      }
      await fetchProjects();
    } finally {
      setEnrichingAll(false);
    }
  };

  const handleQuickIdeaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickIdea.trim();
    if (!trimmed) return;
    setQuickIdea("");
    await addProject({
      name: trimmed,
      description: "",
      phase: "idea",
      type: "idea",
      status: "planning",
      tags: [],
    });
  };

  return (
    <div
      className="flex-1 overflow-y-auto bg-[#070709] p-6 space-y-6"
      style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}
    >
      <div className="max-w-7xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-white">Product Portfolio</h1>
            <p className="text-xs text-white/45 mt-0.5">
              Live products, active builds, repository health, and organized concepts
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handleEnrichAll}
              disabled={enrichingAll}
              className="h-8 px-3 rounded-lg bg-[#0f0f11] border border-white/10 hover:border-white/20 text-xs font-medium text-white/80 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${enrichingAll ? "animate-spin" : ""}`} />
              <span>{enrichingAll ? "Syncing Metadata..." : "Enrich Portfolio"}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenCreateModal("in_development")}
              className="h-8 px-3.5 rounded-lg bg-white text-black hover:bg-white/90 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>
        </div>

        {/* Real Portfolio Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: "Total Projects", value: stats.total, color: "text-white" },
            { label: "Launched", value: stats.launched, color: "text-emerald-400" },
            { label: "In Development", value: stats.inDev, color: "text-sky-400" },
            { label: "Planning", value: stats.planning, color: "text-amber-400" },
            { label: "Ideas", value: stats.ideas, color: "text-violet-300" },
            { label: "Updated (7d)", value: stats.recent, color: "text-white/80" },
          ].map((m) => (
            <div
              key={m.label}
              className="bg-[#0f0f11] border border-white/[0.08] rounded-xl px-3.5 py-2.5 flex flex-col gap-0.5"
            >
              <span className="text-[9px] font-mono uppercase tracking-wider text-white/40">
                {m.label}
              </span>
              <span className={`text-lg font-mono font-semibold ${m.color}`}>{m.value}</span>
            </div>
          ))}
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-white/[0.06]">
          <div className="flex items-center bg-[#0f0f11] p-1 rounded-lg border border-white/[0.08] gap-1 overflow-x-auto">
            {[
              { id: "all", label: `Active (${stats.launched + stats.inDev + stats.planning})` },
              { id: "launched", label: `Launched (${stats.launched})` },
              { id: "in_development", label: `In Dev (${stats.inDev})` },
              { id: "sketching", label: `Planning (${stats.planning})` },
              { id: "idea", label: `Ideas (${stats.ideas})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPhaseFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  phaseFilter === tab.id
                    ? "bg-white text-black font-semibold"
                    : "text-white/50 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter by name, stack, tag..."
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#0f0f11] border border-white/[0.08] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-white/25"
            />
          </div>
        </div>

        {/* Product Portfolio Grid */}
        {phaseFilter !== "idea" && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProjects.map((project) => {
              const phaseStyle = getPhaseStyle(project.phase);
              const domain = getDomainLabel(project.liveUrl);
              const needsAttention =
                project.phase === "launched" && (!project.description?.trim() || !project.liveUrl);
              const isHealthy = Boolean(project.liveUrl && project.githubUrl);

              return (
                <div
                  key={project.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectProject(project.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectProject(project.id);
                    }
                  }}
                  className="group bg-[#0f0f11] border border-white/[0.08] hover:border-white/20 rounded-xl overflow-hidden flex flex-col transition-all cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary/50"
                >
                    {/* Visual Preview Header */}
                  <div className="h-32 bg-[#0a0a0f] relative overflow-hidden border-b border-white/[0.06]">
                    <ProjectPreviewBanner project={project} compact />

                    {/* Top-right Badges */}
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                      {project.pinned && (
                        <span className="p-1 rounded-md bg-black/70 border border-amber-500/30 text-amber-400">
                          <Star className="w-3 h-3 fill-amber-400" />
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-bold uppercase tracking-wider border backdrop-blur-sm ${phaseStyle.badge}`}
                      >
                        {phaseStyle.label}
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <ProjectFavicon project={project} size="sm" />
                          <h3 className="text-sm font-semibold text-white truncate">{project.name}</h3>
                          {needsAttention ? (
                            <span title="Missing live URL or brief">
                              <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            </span>
                          ) : isHealthy ? (
                            <span title="Live & Repo connected">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400/75 shrink-0" />
                            </span>
                          ) : null}
                        </div>
                        {domain && (
                          <span className="text-[10px] font-mono text-white/40 truncate max-w-[130px]">
                            {domain}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-white/55 line-clamp-2 leading-relaxed min-h-[2.25rem]">
                        {project.description || "No brief yet — open workspace to add details or sync metadata."}
                      </p>
                    </div>

                    {project.techStack && project.techStack.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {project.techStack.slice(0, 3).map((tech) => (
                          <span
                            key={tech}
                            className="px-1.5 py-0.5 rounded bg-[#141417] border border-white/[0.06] text-[10px] font-mono text-white/65"
                          >
                            {tech}
                          </span>
                        ))}
                        {project.techStack.length > 3 && (
                          <span className="text-[10px] font-mono text-white/35">
                            +{project.techStack.length - 3}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[10px] font-mono text-white/40">
                      <div className="flex items-center gap-2.5">
                        {project.liveUrl && (
                          <a
                            href={project.liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-emerald-400 flex items-center gap-1 transition-colors"
                          >
                            <Globe className="w-3 h-3" />
                            <span>Live</span>
                          </a>
                        )}
                        {project.githubUrl && (
                          <a
                            href={project.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-white flex items-center gap-1 transition-colors"
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>Repo</span>
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span>{formatRelativeTime(project.updatedAt)}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestDeleteProject(project);
                          }}
                          title="Delete project"
                          className="opacity-0 group-hover:opacity-100 text-white/30 hover:text-red-400 transition-opacity p-0.5"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredProjects.length === 0 && (
              <div className="col-span-full py-12 text-center bg-[#0f0f11] border border-white/[0.06] rounded-xl">
                <p className="text-xs text-white/40 font-mono">
                  No matching projects found. Click New Project to create or import one.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Ideas Workspace (Paginated & Filterable — No 107-Idea Wall) */}
        {(phaseFilter === "all" || phaseFilter === "idea") && (
          <div className="space-y-3 pt-3 border-t border-white/[0.06]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-violet-400" />
                <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-white/80">
                  Ideas Workspace ({filteredIdeas.length})
                </h2>
              </div>

              <form onSubmit={handleQuickIdeaSubmit} className="flex items-center gap-2 w-full lg:w-96">
                <input
                  type="text"
                  value={quickIdea}
                  onChange={(e) => setQuickIdea(e.target.value)}
                  placeholder="Quick capture an idea... (Enter to save)"
                  className="flex-1 h-8 px-3 rounded-lg bg-[#0f0f11] border border-white/[0.08] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-violet-500/40"
                />
                <button
                  type="submit"
                  disabled={!quickIdea.trim()}
                  className="h-8 px-3 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 hover:bg-violet-500/25 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Save
                </button>
              </form>
            </div>

            {/* Ideas Controls (Origin, Tag, Sort) */}
            {phaseFilter === "idea" && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f0f11] border border-white/[0.08] rounded-xl px-3 py-2">
                <div className="flex items-center gap-1 bg-[#141417] p-0.5 rounded-lg border border-white/[0.06]">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "mine", label: "My Ideas" },
                      { id: "curated", label: "Curated Suggestions" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setIdeaOriginFilter(opt.id);
                        setIdeasVisibleCount(IDEAS_PAGE_SIZE);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                        ideaOriginFilter === opt.id
                          ? "bg-white text-black font-semibold"
                          : "text-white/50 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {availableIdeaTags.length > 0 && (
                    <select
                      value={ideaTagFilter}
                      onChange={(e) => {
                        setIdeaTagFilter(e.target.value);
                        setIdeasVisibleCount(IDEAS_PAGE_SIZE);
                      }}
                      className="h-7 px-2 rounded-lg bg-[#141417] border border-white/[0.08] text-[11px] text-white/80 focus:outline-none"
                    >
                      <option value="all">All Tags</option>
                      {availableIdeaTags.map((t) => (
                        <option key={t} value={t}>
                          #{t}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    value={ideaPriorityFilter}
                    onChange={(e) => {
                      setIdeaPriorityFilter(e.target.value);
                      setIdeasVisibleCount(IDEAS_PAGE_SIZE);
                    }}
                    className="h-7 px-2 rounded-lg bg-[#141417] border border-white/[0.08] text-[11px] text-white/80 focus:outline-none"
                  >
                    <option value="all">All Priorities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <select
                    value={ideaSort}
                    onChange={(e) => setIdeaSort(e.target.value as any)}
                    className="h-7 px-2 rounded-lg bg-[#141417] border border-white/[0.08] text-[11px] text-white/80 focus:outline-none"
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="alpha">A – Z</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleIdeas.map((idea) => {
                const isSeeded = idea.tags?.includes("curated-suggestion");
                const isEditingThis = editingIdeaId === idea.id;
                if (isEditingThis) {
                  return (
                    <form
                      key={idea.id}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const parsedTags = ideaEditForm.tagsText
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean);
                        const finalTags = isSeeded
                          ? Array.from(new Set(["curated-suggestion", ...parsedTags]))
                          : parsedTags;
                        await updateProject(idea.id, {
                          name: ideaEditForm.name.trim() || idea.name,
                          description: ideaEditForm.description.trim(),
                          priority: ideaEditForm.priority as any,
                          tags: finalTags,
                        });
                        setEditingIdeaId(null);
                      }}
                      className="bg-[#0f0f11] border border-violet-500/30 rounded-xl p-3.5 space-y-2"
                    >
                      <input
                        value={ideaEditForm.name}
                        onChange={(e) => setIdeaEditForm((f) => ({ ...f, name: e.target.value }))}
                        className="w-full bg-[#141417] border border-white/[0.08] rounded px-2.5 py-1 text-xs text-white focus:outline-none"
                        required
                      />
                      <textarea
                        rows={2}
                        placeholder="Description..."
                        value={ideaEditForm.description}
                        onChange={(e) => setIdeaEditForm((f) => ({ ...f, description: e.target.value }))}
                        className="w-full bg-[#141417] border border-white/[0.08] rounded px-2.5 py-1 text-[11px] text-white focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={ideaEditForm.priority}
                          onChange={(e) => setIdeaEditForm((f) => ({ ...f, priority: e.target.value }))}
                          className="bg-[#141417] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-white focus:outline-none"
                        >
                          <option value="critical">Critical</option>
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                        <input
                          placeholder="tags (comma)"
                          value={ideaEditForm.tagsText}
                          onChange={(e) => setIdeaEditForm((f) => ({ ...f, tagsText: e.target.value }))}
                          className="bg-[#141417] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-white font-mono focus:outline-none"
                        />
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingIdeaId(null)}
                          className="p-1 text-white/45 hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Save
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={idea.id}
                    className="bg-[#0f0f11] border border-white/[0.08] hover:border-white/15 rounded-xl p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProject(idea.id)}
                          className="text-xs font-semibold text-white hover:text-violet-300 text-left truncate cursor-pointer"
                        >
                          {idea.name}
                        </button>
                        <span
                          className={`text-[8px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0 ${
                            isSeeded
                              ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                              : "bg-violet-500/15 text-violet-300 border-violet-500/25"
                          }`}
                        >
                          {isSeeded ? "Curated" : "My Idea"}
                        </span>
                      </div>
                      <p className="text-[11px] text-white/55 line-clamp-2 leading-relaxed">
                        {idea.description || "Open idea workspace to flesh out problem, solution, and notes."}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/[0.05]">
                      <div className="flex items-center gap-1.5">
                        {idea.priority && (
                          <span className="text-[9px] font-mono uppercase text-white/40">
                            {idea.priority}
                          </span>
                        )}
                        {idea.tags
                          ?.filter((t) => t !== "curated-suggestion")
                          .slice(0, 2)
                          .map((tag) => (
                            <span
                              key={tag}
                              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#141417] text-white/50 border border-white/[0.05]"
                            >
                              {tag}
                            </span>
                          ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateProject(idea.id, {
                              phase: "in_development",
                              type: "code",
                              workspace: "main",
                              status: "active",
                            });
                            onSelectProject(idea.id);
                          }}
                          className="text-[10px] font-mono text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
                        >
                          <span>Build</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIdeaId(idea.id);
                            setIdeaEditForm({
                              name: idea.name,
                              description: idea.description || "",
                              priority: idea.priority || "medium",
                              tagsText: (idea.tags || []).filter((t) => t !== "curated-suggestion").join(", "),
                            });
                          }}
                          className="text-white/30 hover:text-white p-0.5 cursor-pointer"
                          title="Edit idea"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteProject(idea)}
                          className="text-white/30 hover:text-red-400 p-0.5 cursor-pointer"
                          title="Delete idea"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination / Expand Controls */}
            {phaseFilter === "all" && filteredIdeas.length > 6 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setPhaseFilter("idea")}
                  className="h-8 px-4 rounded-lg bg-[#0f0f11] border border-white/10 hover:border-white/20 text-xs font-mono text-white/75 hover:text-white cursor-pointer"
                >
                  Open Ideas Workspace ({filteredIdeas.length} total) →
                </button>
              </div>
            )}

            {phaseFilter === "idea" && filteredIdeas.length > IDEAS_PAGE_SIZE && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <span className="text-[11px] font-mono text-white/40">
                  Showing {visibleIdeas.length} of {filteredIdeas.length}
                </span>
                {ideasVisibleCount < filteredIdeas.length && (
                  <button
                    type="button"
                    onClick={() => setIdeasVisibleCount((c) => c + IDEAS_PAGE_SIZE)}
                    className="h-7 px-3 rounded-lg bg-[#141417] border border-white/10 hover:border-white/20 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Load {Math.min(IDEAS_PAGE_SIZE, filteredIdeas.length - ideasVisibleCount)} more
                  </button>
                )}
                {ideasVisibleCount > IDEAS_PAGE_SIZE && (
                  <button
                    type="button"
                    onClick={() => setIdeasVisibleCount(IDEAS_PAGE_SIZE)}
                    className="h-7 px-3 rounded-lg bg-[#0f0f11] border border-white/[0.08] text-[11px] text-white/60 hover:text-white cursor-pointer"
                  >
                    Collapse
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
