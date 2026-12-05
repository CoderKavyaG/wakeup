"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Project, useProjectStore } from "@/store/useProjectStore";
import { ProjectFavicon, ProjectPreviewBanner, getDomainLabel } from "./ProjectPreviewVisual";
import { classifyStoredLinkStatus, InfraHealthState } from "@/lib/infraHealthCheck";
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  Edit3,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommit,
  Globe,
  Link2,
  MinusCircle,
  Plus,
  RefreshCw,
  Server,
  Star,
  Terminal,
  Trash2,
  X,
} from "lucide-react";

interface ProjectControlRoomProps {
  project: Project;
  tasksSection?: React.ReactNode;
  ideasSection?: React.ReactNode;
  mediaSection?: React.ReactNode;
}

interface EnrichedGitHub {
  fullName: string;
  description: string | null;
  defaultBranch: string;
  homepage: string | null;
  visibility: string;
  stars: number;
  forks: number;
  openIssues: number;
  topics: string[];
  languages: string[];
  recentCommits: {
    sha: string;
    message: string;
    author: string;
    date: string;
    url: string;
  }[];
}

interface EnrichedVercel {
  projectId: string;
  name: string;
  framework: string | null;
  productionDomain: string | null;
  webAnalyticsEnabled: boolean;
  recentDeployments: {
    uid: string;
    url: string | null;
    state: string;
    target: string | null;
    createdAt: number | null;
    commitMessage: string | null;
    branch: string | null;
  }[];
}

interface EnrichedWebsite {
  url: string;
  domain: string;
  title: string | null;
  description: string | null;
  faviconUrl: string | null;
  ogImageUrl: string | null;
  previewImageUrl: string | null;
}

interface SyncReportEntry {
  status: "synced" | "fallback" | "unavailable" | "skipped";
  detail: string;
}

interface SyncReport {
  github: SyncReportEntry;
  website: SyncReportEntry;
  vercel: SyncReportEntry;
  images: SyncReportEntry;
}

interface InfraLink {
  id: string;
  label: string;
  url: string;
  type: string;
  provider?: string | null;
  environment?: string | null;
  notes?: string | null;
  lastStatus?: number | null;
  lastPinged?: string | null;
  healthState?: InfraHealthState;
  healthLabel?: string;
  healthDetail?: string;
  latencyMs?: number;
}

interface ProjectTaskSummary {
  id: string;
  title: string;
  completed: boolean;
  priority: string;
  milestone?: string | null;
  dueDate?: string | null;
}

const INFRA_TYPES = [
  { value: "production", label: "Production" },
  { value: "hosting", label: "Hosting" },
  { value: "database", label: "Database" },
  { value: "auth", label: "Authentication" },
  { value: "api", label: "API" },
  { value: "storage", label: "Storage" },
  { value: "analytics", label: "Analytics" },
  { value: "monitoring", label: "Monitoring" },
  { value: "docs", label: "Documentation" },
  { value: "repository", label: "Repository" },
  { value: "other", label: "Other" },
];

type WorkspaceTab = "overview" | "tasks" | "infrastructure" | "ideas" | "media";

function formatRelativeTime(dateInput?: string | number | Date | null): string {
  if (!dateInput) return "never";
  const ts = typeof dateInput === "number" ? dateInput : new Date(dateInput).getTime();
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

function getPhaseBadge(phase?: string | null) {
  switch (phase) {
    case "launched":
      return { label: "Launched", cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25" };
    case "in_development":
      return { label: "In Dev", cls: "bg-sky-500/15 text-sky-300 border-sky-500/25" };
    case "sketching":
      return { label: "Planning", cls: "bg-amber-500/15 text-amber-300 border-amber-500/25" };
    default:
      return { label: "Concept", cls: "bg-violet-500/15 text-violet-300 border-violet-500/25" };
  }
}

function getDeployBadge(state: string) {
  const s = (state || "").toUpperCase();
  if (s === "READY") return "bg-emerald-500/15 text-emerald-400 border-emerald-500/25";
  if (s === "ERROR" || s === "CANCELED") return "bg-rose-500/15 text-rose-400 border-rose-500/25";
  if (s === "BUILDING" || s === "INITIALIZING" || s === "QUEUED")
    return "bg-amber-500/15 text-amber-300 border-amber-500/25";
  return "bg-white/[0.06] text-white/60 border-white/10";
}

function getEnvBadge(env?: string | null) {
  switch ((env || "").toLowerCase()) {
    case "production":
      return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
    case "staging":
      return "bg-amber-500/10 text-amber-300 border-amber-500/20";
    case "local":
      return "bg-sky-500/10 text-sky-300 border-sky-500/20";
    default:
      return "bg-white/[0.04] text-white/50 border-white/[0.08]";
  }
}

function getInfraBadge(link: InfraLink) {
  const resolved = link.healthState
    ? { healthState: link.healthState, label: link.healthLabel || link.healthState }
    : classifyStoredLinkStatus(link);

  switch (resolved.healthState) {
    case "healthy":
      return { label: resolved.label, cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25" };
    case "reachable":
      return { label: resolved.label, cls: "bg-sky-500/15 text-sky-300 border-sky-500/25" };
    case "degraded":
      return { label: resolved.label, cls: "bg-amber-500/15 text-amber-300 border-amber-500/25" };
    case "unauthorized":
      return { label: resolved.label, cls: "bg-rose-500/15 text-rose-300 border-rose-500/25" };
    case "unreachable":
      return { label: resolved.label, cls: "bg-rose-500/15 text-rose-400 border-rose-500/25" };
    case "not_configured":
    case "unverified":
    default:
      return { label: resolved.label, cls: "bg-white/[0.04] text-white/40 border-white/[0.08]" };
  }
}

export function ProjectControlRoom({
  project,
  tasksSection,
  ideasSection,
  mediaSection,
}: ProjectControlRoomProps) {
  const { updateProject } = useProjectStore();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [githubData, setGithubData] = useState<EnrichedGitHub | null>(null);
  const [vercelData, setVercelData] = useState<EnrichedVercel | null>(null);
  const [websiteData, setWebsiteData] = useState<EnrichedWebsite | null>(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncReport, setSyncReport] = useState<SyncReport | null>(null);

  // Tasks summary for Overview
  const [tasks, setTasks] = useState<ProjectTaskSummary[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  // Inline editor
  const [isEditing, setIsEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({
    name: project.name || "",
    description: project.description || "",
    role: project.role || "",
    goals: project.goals || "",
    summary: project.summary || "",
    architectureNotes: project.architectureNotes || "",
    liveUrl: project.liveUrl || "",
    githubUrl: project.githubUrl || "",
    folderPath: project.folderPath || "",
    techStackText: (project.techStack || []).join(", "),
    tagsText: (project.tags || []).join(", "),
  });

  // Infrastructure Registry
  const [links, setLinks] = useState<InfraLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [pingingIds, setPingingIds] = useState<Record<string, boolean>>({});
  const [pingingAll, setPingingAll] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [linkForm, setLinkForm] = useState({
    label: "",
    url: "",
    type: "database",
    provider: "",
    environment: "production",
    notes: "",
  });
  const [savingLink, setSavingLink] = useState(false);

  useEffect(() => {
    setEditForm({
      name: project.name || "",
      description: project.description || "",
      role: project.role || "",
      goals: project.goals || "",
      summary: project.summary || "",
      architectureNotes: project.architectureNotes || "",
      liveUrl: project.liveUrl || "",
      githubUrl: project.githubUrl || "",
      folderPath: project.folderPath || "",
      techStackText: (project.techStack || []).join(", "),
      tagsText: (project.tags || []).join(", "),
    });
    setIsEditing(false);
    setSyncReport(null);
    setShowLinkForm(false);
    setEditingLinkId(null);
  }, [
    project.id,
    project.name,
    project.description,
    project.role,
    project.goals,
    project.summary,
    project.architectureNotes,
    project.liveUrl,
    project.githubUrl,
    project.folderPath,
    project.techStack,
    project.tags,
  ]);

  const fetchLiveEnrichment = useCallback(async () => {
    setLoadingLive(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/enrich`);
      if (res.ok) {
        const data = await res.json();
        setGithubData(data.github || null);
        setVercelData(data.vercel || null);
        setWebsiteData(data.website || null);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingLive(false);
    }
  }, [project.id]);

  const fetchLinks = useCallback(async () => {
    setLoadingLinks(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/links`);
      if (res.ok) {
        const data = await res.json();
        setLinks(Array.isArray(data) ? data : data.links || []);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingLinks(false);
    }
  }, [project.id]);

  const fetchTasks = useCallback(async () => {
    setLoadingTasks(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/tasks`);
      if (res.ok) {
        const data = await res.json();
        setTasks(Array.isArray(data) ? data : data.tasks || []);
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingTasks(false);
    }
  }, [project.id]);

  useEffect(() => {
    fetchLiveEnrichment();
    fetchLinks();
    fetchTasks();
  }, [fetchLiveEnrichment, fetchLinks, fetchTasks]);

  const handleToggleTask = async (task: ProjectTaskSummary) => {
    const nextCompleted = !task.completed;
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: nextCompleted } : t)));
    const res = await fetch(`/api/projects/${project.id}/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: nextCompleted }),
    });
    if (!res.ok) {
      setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, completed: task.completed } : t)));
    }
  };

  const handleSyncLiveData = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/enrich`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: false }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.project) {
          await updateProject(project.id, {
            description: data.project.description,
            liveUrl: data.project.liveUrl,
            faviconUrl: data.project.faviconUrl,
            ogImageUrl: data.project.ogImageUrl,
            coverImageUrl: data.project.coverImageUrl,
            techStack: data.project.techStack,
            deploymentInfo: data.project.deploymentInfo,
            lastSyncedAt: data.project.lastSyncedAt,
          } as Partial<Project>);
        }
        setGithubData(data.github || null);
        setVercelData(data.vercel || null);
        setWebsiteData(data.website || null);
        setSyncReport(data.syncReport || null);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const techStack = editForm.techStackText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const tags = editForm.tagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      await updateProject(project.id, {
        name: editForm.name.trim() || project.name,
        description: editForm.description.trim() || null,
        role: editForm.role.trim() || null,
        goals: editForm.goals.trim() || null,
        summary: editForm.summary.trim() || null,
        architectureNotes: editForm.architectureNotes.trim() || null,
        liveUrl: editForm.liveUrl.trim() || null,
        githubUrl: editForm.githubUrl.trim() || null,
        folderPath: editForm.folderPath.trim() || null,
        techStack,
        tags,
      } as Partial<Project>);
      setIsEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkForm.label.trim() || !linkForm.url.trim()) return;
    setSavingLink(true);
    try {
      if (editingLinkId) {
        const res = await fetch(`/api/projects/${project.id}/links`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            linkId: editingLinkId,
            label: linkForm.label.trim(),
            url: linkForm.url.trim(),
            type: linkForm.type,
            provider: linkForm.provider.trim() || null,
            environment: linkForm.environment || null,
            notes: linkForm.notes.trim() || null,
          }),
        });
        if (res.ok) {
          const updated = await res.json();
          setLinks((prev) => prev.map((l) => (l.id === editingLinkId ? updated : l)));
          setEditingLinkId(null);
          setShowLinkForm(false);
        }
      } else {
        const res = await fetch(`/api/projects/${project.id}/links`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: linkForm.label.trim(),
            url: linkForm.url.trim(),
            type: linkForm.type,
            provider: linkForm.provider.trim() || null,
            environment: linkForm.environment || null,
            notes: linkForm.notes.trim() || null,
          }),
        });
        if (res.ok) {
          const created = await res.json();
          setLinks((prev) => [...prev, created]);
          setShowLinkForm(false);
        }
      }
      setLinkForm({
        label: "",
        url: "",
        type: "database",
        provider: "",
        environment: "production",
        notes: "",
      });
    } finally {
      setSavingLink(false);
    }
  };

  const handlePingLink = async (linkId?: string) => {
    if (linkId) {
      setPingingIds((p) => ({ ...p, [linkId]: true }));
    } else {
      setPingingAll(true);
    }
    try {
      const url = linkId
        ? `/api/projects/${project.id}/links/ping?linkId=${encodeURIComponent(linkId)}`
        : `/api/projects/${project.id}/links/ping`;
      const res = await fetch(url, { method: "POST" });
      if (res.ok) {
        const updatedList: InfraLink[] = await res.json();
        setLinks((prev) =>
          prev.map((item) => updatedList.find((u) => u.id === item.id) || item)
        );
      }
    } finally {
      if (linkId) {
        setPingingIds((p) => ({ ...p, [linkId]: false }));
      } else {
        setPingingAll(false);
      }
    }
  };

  const handleEditLink = (link: InfraLink) => {
    setEditingLinkId(link.id);
    setLinkForm({
      label: link.label,
      url: link.url,
      type: link.type || "other",
      provider: link.provider || "",
      environment: link.environment || "production",
      notes: link.notes || "",
    });
    setShowLinkForm(true);
  };

  const handleDeleteLink = async (linkId: string) => {
    const res = await fetch(`/api/projects/${project.id}/links?linkId=${encodeURIComponent(linkId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setLinks((prev) => prev.filter((l) => l.id !== linkId));
    }
  };

  const phaseBadge = getPhaseBadge(project.phase);
  const displayLiveUrl =
    project.liveUrl ||
    (vercelData?.productionDomain
      ? vercelData.productionDomain.startsWith("http")
        ? vercelData.productionDomain
        : `https://${vercelData.productionDomain}`
      : null);

  const stackList =
    project.techStack && project.techStack.length > 0
      ? project.techStack
      : githubData?.languages || [];

  const doneCount = tasks.filter((t) => t.completed).length;
  const openTasks = tasks.filter((t) => !t.completed);
  const attentionItems: string[] = [];
  if (project.phase === "launched" && !displayLiveUrl) attentionItems.push("Missing live URL");
  if (!project.description?.trim() && !project.summary?.trim()) attentionItems.push("Missing product brief");
  if (!project.githubUrl) attentionItems.push("No repository linked");

  const tabs: { id: WorkspaceTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    ...(tasksSection ? [{ id: "tasks" as const, label: "Tasks", count: openTasks.length }] : []),
    { id: "infrastructure", label: "Infrastructure", count: links.length },
    ...(ideasSection ? [{ id: "ideas" as const, label: "Ideas" }] : []),
    ...(mediaSection ? [{ id: "media" as const, label: "Media" }] : []),
  ];

  return (
    <div className="h-full flex flex-col bg-[#070709] overflow-hidden">
      {/* Compact Project Header */}
      <div className="bg-[#0a0a0f] border-b border-white/[0.06] px-5 py-3 flex-shrink-0">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <ProjectFavicon project={project} size="lg" />
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm font-semibold text-white truncate">{project.name}</h1>
                <span className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${phaseBadge.cls}`}>
                  {phaseBadge.label}
                </span>
                {project.role && (
                  <span className="text-[10px] font-mono text-white/50 bg-white/[0.04] border border-white/[0.06] px-1.5 py-0.5 rounded">
                    {project.role}
                  </span>
                )}
                <span className="text-[10px] font-mono text-white/35">
                  · Synced {formatRelativeTime(project.lastSyncedAt)}
                </span>
              </div>
              <p className="text-xs text-white/55 truncate max-w-2xl">
                {project.description || websiteData?.description || "No description yet — click Edit or Sync."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {displayLiveUrl && (
              <a
                href={displayLiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-7 px-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/15 inline-flex items-center gap-1.5 transition-colors"
              >
                <Globe className="w-3 h-3" />
                <span>{getDomainLabel(displayLiveUrl) || "Live"}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
              </a>
            )}
            {project.githubUrl && (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-7 px-2.5 rounded-lg bg-[#141417] border border-white/[0.08] text-[11px] font-medium text-white/75 hover:text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <FolderGit2 className="w-3 h-3" />
                <span>GitHub</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-60" />
              </a>
            )}
            <button
              type="button"
              onClick={handleSyncLiveData}
              disabled={syncing}
              className="h-7 px-2.5 rounded-lg bg-[#141417] border border-white/[0.08] text-[11px] font-medium text-white/80 hover:text-white hover:border-white/20 disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
              <span>{syncing ? "Syncing..." : "Sync"}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                isEditing
                  ? "bg-primary/15 border-primary/30 text-violet-300"
                  : "bg-[#141417] border-white/[0.08] text-white/75 hover:text-white"
              }`}
            >
              <Edit3 className="w-3 h-3" />
              <span>{isEditing ? "Close" : "Edit"}</span>
            </button>
          </div>
        </div>

        {/* Focused Workspace Tabs */}
        <div className="max-w-7xl mx-auto mt-3 flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === tab.id
                  ? "bg-white text-black font-semibold"
                  : "text-white/50 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  className={`text-[10px] font-mono px-1 rounded ${
                    activeTab === tab.id ? "bg-black/15 text-black" : "bg-white/[0.06] text-white/50"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div
        className="flex-1 overflow-y-auto p-5"
        style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" }}
      >
        <div className="max-w-7xl mx-auto space-y-4">
          {/* Honest Sync Report Banner */}
          {syncReport && (
            <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono">
                {(
                  [
                    ["GitHub", syncReport.github],
                    ["Website", syncReport.website],
                    ["Vercel", syncReport.vercel],
                    ["Images", syncReport.images],
                  ] as const
                ).map(([label, entry]) => (
                  <div key={label} className="flex items-center gap-1.5">
                    {entry.status === "synced" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : entry.status === "fallback" ? (
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                    ) : entry.status === "unavailable" ? (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <MinusCircle className="w-3.5 h-3.5 text-white/30" />
                    )}
                    <span className="text-white/60">{label}:</span>
                    <span className="text-white/85">{entry.detail}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSyncReport(null)}
                className="text-white/35 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Inline Editor Drawer */}
          {isEditing && (
            <form
              onSubmit={handleSaveIdentity}
              className="bg-[#0f0f11] border border-primary/30 rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-violet-300">
                  Edit Project Brief & Links
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="text-white/40 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  placeholder="Project Name"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                />
                <input
                  placeholder="Category / Role (e.g. Developer OS)"
                  value={editForm.role}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                />
                <input
                  placeholder="Local Path (optional)"
                  value={editForm.folderPath}
                  onChange={(e) => setEditForm((f) => ({ ...f, folderPath: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  placeholder="Live URL (https://...)"
                  value={editForm.liveUrl}
                  onChange={(e) => setEditForm((f) => ({ ...f, liveUrl: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none"
                />
                <input
                  placeholder="GitHub Repo URL"
                  value={editForm.githubUrl}
                  onChange={(e) => setEditForm((f) => ({ ...f, githubUrl: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none"
                />
              </div>

              <input
                placeholder="One-line description"
                value={editForm.description}
                onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <textarea
                  rows={3}
                  placeholder="Product summary"
                  value={editForm.summary}
                  onChange={(e) => setEditForm((f) => ({ ...f, summary: e.target.value }))}
                  className="w-full bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                />
                <textarea
                  rows={3}
                  placeholder="Goals & milestones"
                  value={editForm.goals}
                  onChange={(e) => setEditForm((f) => ({ ...f, goals: e.target.value }))}
                  className="w-full bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  placeholder="Tech stack (comma-separated)"
                  value={editForm.techStackText}
                  onChange={(e) => setEditForm((f) => ({ ...f, techStackText: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none"
                />
                <input
                  placeholder="Architecture notes"
                  value={editForm.architectureNotes}
                  onChange={(e) => setEditForm((f) => ({ ...f, architectureNotes: e.target.value }))}
                  className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#141417] border border-white/[0.08] text-xs text-white/60 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-white/90 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 1: OVERVIEW (Primary: Preview, Brief, Goals, Active Tasks | Secondary: GitHub, Vercel, Infra) */}
          {activeTab === "overview" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Primary Column */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl overflow-hidden group">
                  <div className="aspect-[16/8.5] border-b border-white/[0.06] relative">
                    <ProjectPreviewBanner project={project} href={displayLiveUrl} />
                    {project.folderPath && (
                      <div className="absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/75 border border-white/10 text-[10px] font-mono text-white/75 pointer-events-none">
                        <Terminal className="w-3 h-3" />
                        <span>{project.folderPath}</span>
                      </div>
                    )}
                  </div>

                  <div className="p-4 space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-white/40 mb-1">
                          Product Brief
                        </div>
                        <p className="text-xs text-white/85 leading-relaxed">
                          {project.summary ||
                            project.description ||
                            websiteData?.description ||
                            "No product brief recorded yet."}
                        </p>
                      </div>
                      {attentionItems.length > 0 && (
                        <div className="shrink-0 px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[10px] font-mono text-amber-300">
                          {attentionItems[0]}
                        </div>
                      )}
                    </div>

                    {(project.goals || project.architectureNotes) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/[0.06]">
                        {project.goals && (
                          <div className="bg-[#0a0a0f] border border-white/[0.06] rounded-lg p-3">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400/80 mb-1">
                              Goals & Roadmap
                            </div>
                            <p className="text-[11px] text-white/75 leading-relaxed whitespace-pre-line">
                              {project.goals}
                            </p>
                          </div>
                        )}
                        {project.architectureNotes && (
                          <div className="bg-[#0a0a0f] border border-white/[0.06] rounded-lg p-3">
                            <div className="text-[10px] font-mono uppercase tracking-wider text-sky-400/80 mb-1">
                              Architecture
                            </div>
                            <p className="text-[11px] text-white/75 font-mono leading-relaxed whitespace-pre-line">
                              {project.architectureNotes}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {stackList.length > 0 && (
                      <div className="pt-2 border-t border-white/[0.06] flex items-center gap-1.5 flex-wrap">
                        <Code2 className="w-3.5 h-3.5 text-white/35 mr-1" />
                        {stackList.map((tech) => (
                          <span
                            key={tech}
                            className="px-2 py-0.5 rounded bg-[#141417] border border-white/[0.08] text-[10px] font-mono text-white/75"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Active Tasks & Milestones Preview */}
                {tasksSection && (
                  <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-white/50">
                          Active Tasks & Milestones
                        </span>
                        {tasks.length > 0 && (
                          <span className="text-[10px] font-mono text-white/40">
                            {doneCount}/{tasks.length} done
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("tasks")}
                        className="text-[11px] font-mono text-sky-400 hover:text-sky-300 cursor-pointer"
                      >
                        Manage Tasks →
                      </button>
                    </div>

                    {tasks.length > 0 && (
                      <div className="h-1 w-full bg-white/[0.06] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-400/80 transition-all"
                          style={{ width: `${Math.round((doneCount / tasks.length) * 100)}%` }}
                        />
                      </div>
                    )}

                    {loadingTasks ? (
                      <div className="py-2 text-[11px] font-mono text-white/35">Loading tasks...</div>
                    ) : tasks.length === 0 ? (
                      <div className="flex items-center justify-between py-1 text-[11px] text-white/40">
                        <span>No milestones or tasks yet for {project.name}.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab("tasks")}
                          className="text-white/70 hover:text-white underline cursor-pointer"
                        >
                          Add first task
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {(openTasks.length > 0 ? openTasks : tasks).slice(0, 4).map((task) => (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => handleToggleTask(task)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#0a0a0f] border border-white/[0.05] hover:border-white/[0.12] text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {task.completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <Circle className="w-3.5 h-3.5 text-white/30 shrink-0" />
                              )}
                              <span
                                className={`text-xs truncate ${
                                  task.completed ? "line-through text-white/40" : "text-white/85"
                                }`}
                              >
                                {task.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {task.milestone && (
                                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-white/45">
                                  {task.milestone}
                                </span>
                              )}
                              <span className="text-[9px] font-mono uppercase text-white/35">
                                {task.priority}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Secondary Column */}
              <div className="lg:col-span-5 space-y-4">
                {/* GitHub Repository (only when linked or data exists) */}
                {(project.githubUrl || githubData) && (
                  <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <GitBranch className="w-3.5 h-3.5 text-white/60" />
                        <span className="text-[10px] font-mono uppercase tracking-wider text-white/50">
                          GitHub Activity
                        </span>
                      </div>
                      {githubData && (
                        <div className="flex items-center gap-2.5 text-[10px] font-mono text-white/50">
                          <span className="flex items-center gap-1">
                            <Star className="w-3 h-3 text-amber-400" />
                            {githubData.stars}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08]">
                            {githubData.defaultBranch}
                          </span>
                        </div>
                      )}
                    </div>

                    {loadingLive && !githubData ? (
                      <div className="py-3 text-[11px] font-mono text-white/40">Loading GitHub...</div>
                    ) : githubData ? (
                      <div className="space-y-1.5">
                        {githubData.recentCommits.slice(0, 4).map((c) => (
                          <a
                            key={c.sha}
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-start justify-between gap-2 p-2 rounded-lg bg-[#0a0a0f] border border-white/[0.05] hover:border-white/[0.12] transition-colors"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <GitCommit className="w-3.5 h-3.5 text-white/35 mt-0.5 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs text-white/85 truncate">{c.message}</div>
                                <div className="text-[10px] font-mono text-white/40">
                                  {c.sha.slice(0, 7)} · {c.author}
                                </div>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono text-white/40 shrink-0">
                              {formatRelativeTime(c.date)}
                            </span>
                          </a>
                        ))}
                      </div>
                    ) : (
                      <div className="py-2 text-[11px] text-white/40">
                        GitHub telemetry unavailable (click Sync to retry).
                      </div>
                    )}
                  </div>
                )}

                {/* Vercel Deployments (only when linked or data exists) */}
                {(project.vercelProjectId || vercelData) && (
                  <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Activity className="w-3.5 h-3.5 text-amber-400" />
                        <span className="text-[10px] font-mono uppercase tracking-wider text-white/50">
                          Vercel Deployments
                        </span>
                      </div>
                      {vercelData && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            vercelData.webAnalyticsEnabled
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                              : "bg-white/[0.04] text-white/45 border-white/[0.08]"
                          }`}
                        >
                          Analytics: {vercelData.webAnalyticsEnabled ? "On" : "Off"}
                        </span>
                      )}
                    </div>

                    {loadingLive && !vercelData ? (
                      <div className="py-3 text-[11px] font-mono text-white/40">Loading Vercel...</div>
                    ) : vercelData ? (
                      <div className="space-y-1.5">
                        {vercelData.recentDeployments.slice(0, 3).map((dep) => {
                          const depHref = dep.url
                            ? dep.url.startsWith("http")
                              ? dep.url
                              : `https://${dep.url}`
                            : "#";
                          return (
                            <a
                              key={dep.uid}
                              href={depHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#0a0a0f] border border-white/[0.05] hover:border-white/[0.12] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs text-white/85 truncate">
                                  {dep.commitMessage || dep.url}
                                </div>
                                <div className="text-[10px] font-mono text-white/40">
                                  {dep.branch || "main"} · {dep.target || "preview"} ·{" "}
                                  {formatRelativeTime(dep.createdAt)}
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${getDeployBadge(
                                  dep.state
                                )}`}
                              >
                                {dep.state}
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-2 text-[11px] text-white/40">
                        Vercel telemetry unavailable (check token or project link).
                      </div>
                    )}
                  </div>
                )}

                {/* Infrastructure Summary */}
                <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Server className="w-3.5 h-3.5 text-sky-400" />
                      <span className="text-[10px] font-mono uppercase tracking-wider text-white/50">
                        Infrastructure ({links.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("infrastructure")}
                      className="text-[11px] font-mono text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      Manage →
                    </button>
                  </div>

                  {links.length === 0 ? (
                    <div className="py-2 text-[11px] text-white/40">
                      No infrastructure links added yet.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {links.slice(0, 4).map((link) => {
                        const ping = getInfraBadge(link);
                        return (
                          <a
                            key={link.id}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0a0a0f] border border-white/[0.05] hover:border-white/[0.12] transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Link2 className="w-3 h-3 text-white/35 shrink-0" />
                              <span className="text-xs text-white/85 truncate">{link.label}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {link.lastStatus != null && (
                                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${ping.cls}`}>
                                  {ping.label}
                                </span>
                              )}
                              <span className="text-[9px] font-mono uppercase text-white/45">
                                {link.type}
                              </span>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TASKS */}
          {activeTab === "tasks" && tasksSection && (
            <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-5">
              {tasksSection}
            </div>
          )}

          {/* TAB 3: INFRASTRUCTURE REGISTRY */}
          {activeTab === "infrastructure" && (
            <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Infrastructure Registry</h2>
                  <p className="text-xs text-white/45">
                    Categorized dependencies, hosting, databases, auth, docs, and safe health checks
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePingLink()}
                    disabled={pingingAll || links.length === 0}
                    className="h-8 px-3 rounded-lg bg-[#141417] border border-white/10 hover:border-white/20 text-xs font-medium text-white/80 hover:text-white disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Activity className={`w-3.5 h-3.5 ${pingingAll ? "animate-pulse" : ""}`} />
                    <span>{pingingAll ? "Checking..." : "Check All"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLinkId(null);
                      setLinkForm({
                        label: "",
                        url: "",
                        type: "database",
                        provider: "",
                        environment: "production",
                        notes: "",
                      });
                      setShowLinkForm((v) => !v);
                    }}
                    className="h-8 px-3 rounded-lg bg-white text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Resource</span>
                  </button>
                </div>
              </div>

              {showLinkForm && (
                <form
                  onSubmit={handleSaveLink}
                  className="bg-[#0a0a0f] border border-white/10 rounded-xl p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <input
                      placeholder="Resource Name (e.g. Neon Postgres)"
                      value={linkForm.label}
                      onChange={(e) => setLinkForm((l) => ({ ...l, label: e.target.value }))}
                      className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                      required
                    />
                    <input
                      placeholder="Provider (e.g. Vercel, Neon, GitHub)"
                      value={linkForm.provider}
                      onChange={(e) => setLinkForm((l) => ({ ...l, provider: e.target.value }))}
                      className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                    />
                    <select
                      value={linkForm.type}
                      onChange={(e) => setLinkForm((l) => ({ ...l, type: e.target.value }))}
                      className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                    >
                      {INFRA_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={linkForm.environment}
                      onChange={(e) => setLinkForm((l) => ({ ...l, environment: e.target.value }))}
                      className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                    >
                      <option value="production">Production</option>
                      <option value="staging">Staging</option>
                      <option value="local">Local</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      placeholder="https://..."
                      value={linkForm.url}
                      onChange={(e) => setLinkForm((l) => ({ ...l, url: e.target.value }))}
                      className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none"
                      required
                    />
                    <input
                      placeholder="Description / notes (optional)"
                      value={linkForm.notes}
                      onChange={(e) => setLinkForm((l) => ({ ...l, notes: e.target.value }))}
                      className="bg-[#141417] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowLinkForm(false);
                        setEditingLinkId(null);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs text-white/50 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingLink}
                      className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white cursor-pointer"
                    >
                      {savingLink ? "Saving..." : editingLinkId ? "Update Resource" : "Save Resource"}
                    </button>
                  </div>
                </form>
              )}

              {loadingLinks ? (
                <div className="py-8 text-center text-xs font-mono text-white/40">
                  Loading infrastructure registry...
                </div>
              ) : links.length === 0 ? (
                <div className="py-10 text-center text-xs text-white/40 bg-[#0a0a0f] border border-white/[0.06] rounded-xl">
                  No infrastructure links recorded yet. Click Add Resource to track hosting, databases, auth, or docs.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {links.map((link) => {
                    const ping = getInfraBadge(link);
                    const isPinging = Boolean(pingingIds[link.id]);
                    return (
                      <div
                        key={link.id}
                        className="p-3.5 rounded-xl bg-[#0a0a0f] border border-white/[0.06] hover:border-white/[0.12] flex items-start justify-between gap-3 group"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold text-white hover:text-sky-300 inline-flex items-center gap-1"
                            >
                              <span>{link.label}</span>
                              <ExternalLink className="w-3 h-3 opacity-50" />
                            </a>
                            <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.05] text-white/60 border border-white/[0.08]">
                              {link.type}
                            </span>
                            {link.provider && (
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-300 border border-violet-500/20">
                                {link.provider}
                              </span>
                            )}
                            {link.environment && (
                              <span
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${getEnvBadge(
                                  link.environment
                                )}`}
                              >
                                {link.environment}
                              </span>
                            )}
                            <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${ping.cls}`}>
                              {ping.label}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-white/35 truncate">{link.url}</div>
                          {link.notes && <div className="text-[11px] text-white/60">{link.notes}</div>}
                          {(link.healthDetail || link.lastPinged) && (
                            <div className="text-[9px] font-mono text-white/35">
                              {link.healthDetail ? `${link.healthDetail}` : ""}
                              {link.healthDetail && link.lastPinged ? " · " : ""}
                              {link.lastPinged ? `Checked ${formatRelativeTime(link.lastPinged)}` : ""}
                              {typeof link.latencyMs === "number" && link.latencyMs > 0 ? ` (${link.latencyMs}ms)` : ""}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePingLink(link.id)}
                            disabled={isPinging}
                            className="px-2 py-1 rounded bg-[#141417] border border-white/[0.08] text-[10px] font-mono text-white/65 hover:text-white cursor-pointer"
                            title="Check endpoint status"
                          >
                            {isPinging ? "..." : "Ping"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditLink(link)}
                            className="p-1 text-white/40 hover:text-white cursor-pointer"
                            title="Edit resource"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLink(link.id)}
                            className="p-1 text-white/40 hover:text-rose-400 cursor-pointer"
                            title="Delete resource"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: IDEAS */}
          {activeTab === "ideas" && ideasSection && (
            <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl h-[560px] overflow-hidden">
              {ideasSection}
            </div>
          )}

          {/* TAB 5: MEDIA */}
          {activeTab === "media" && mediaSection && (
            <div className="bg-[#0f0f11] border border-white/[0.08] rounded-xl p-5">
              {mediaSection}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
