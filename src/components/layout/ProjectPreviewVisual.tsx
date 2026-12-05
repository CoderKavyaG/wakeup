"use client";

import React, { useEffect, useState } from "react";
import { Project } from "@/store/useProjectStore";
import { ExternalLink, Globe, Layers } from "lucide-react";

const ACCENTS = [
  { glow: "from-violet-500/15 via-transparent to-transparent", badge: "text-violet-300 border-violet-500/25 bg-violet-500/10", mono: "bg-violet-500/15 text-violet-300 border-violet-500/25" },
  { glow: "from-sky-500/15 via-transparent to-transparent", badge: "text-sky-300 border-sky-500/25 bg-sky-500/10", mono: "bg-sky-500/15 text-sky-300 border-sky-500/25" },
  { glow: "from-emerald-500/15 via-transparent to-transparent", badge: "text-emerald-300 border-emerald-500/25 bg-emerald-500/10", mono: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25" },
  { glow: "from-amber-500/15 via-transparent to-transparent", badge: "text-amber-300 border-amber-500/25 bg-amber-500/10", mono: "bg-amber-500/15 text-amber-300 border-amber-500/25" },
];

export function getProjectAccent(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return ACCENTS[hash % ACCENTS.length];
}

export function isInvalidPreviewUrl(url?: string | null, faviconUrl?: string | null): boolean {
  if (!url || !url.trim()) return true;
  const lower = url.toLowerCase();
  if (lower.includes("icons.duckduckgo.com")) return true;
  if (lower.includes("google.com/s2/favicons")) return true;
  if (lower.includes("thum.io")) return true;
  if (/\.ico(\?|$)/i.test(lower)) return true;
  if (faviconUrl && url.trim() === faviconUrl.trim()) return true;
  return false;
}

export function getDomainLabel(url?: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").split("/")[0] || null;
  }
}

export function ProjectFavicon({
  project,
  size = "md",
}: {
  project: Pick<Project, "name" | "faviconUrl" | "liveUrl">;
  size?: "sm" | "md" | "lg";
}) {
  const [imgError, setImgError] = useState(false);
  const src = project.faviconUrl && !project.faviconUrl.includes("icons.duckduckgo.com")
    ? project.faviconUrl
    : null;

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const accent = getProjectAccent(project.name);
  const dims =
    size === "sm"
      ? "w-6 h-6 rounded-md text-[10px]"
      : size === "lg"
      ? "w-10 h-10 rounded-xl text-sm"
      : "w-8 h-8 rounded-lg text-xs";

  const imgDims = size === "sm" ? "w-3.5 h-3.5" : size === "lg" ? "w-6 h-6" : "w-4.5 h-4.5";

  if (src && !imgError) {
    return (
      <div
        className={`${dims} bg-[#0f0f11] border border-white/15 flex items-center justify-center overflow-hidden shrink-0 shadow-sm`}
      >
        <img
          src={src}
          alt=""
          onError={() => setImgError(true)}
          className={`${imgDims} object-contain`}
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} border flex items-center justify-center font-mono font-bold shrink-0 ${accent.mono}`}
    >
      {project.name ? project.name[0].toUpperCase() : <Layers className="w-3.5 h-3.5" />}
    </div>
  );
}

export function ProjectPreviewBanner({
  project,
  compact = false,
  href,
}: {
  project: Project;
  compact?: boolean;
  href?: string | null;
}) {
  const candidates: string[] = [];
  if (!isInvalidPreviewUrl(project.coverImageUrl, project.faviconUrl)) {
    candidates.push(project.coverImageUrl!);
  }
  if (
    !isInvalidPreviewUrl(project.ogImageUrl, project.faviconUrl) &&
    project.ogImageUrl !== project.coverImageUrl
  ) {
    candidates.push(project.ogImageUrl!);
  }

  const [candidateIdx, setCandidateIdx] = useState(0);

  useEffect(() => {
    setCandidateIdx(0);
  }, [project.id, project.coverImageUrl, project.ogImageUrl, project.liveUrl]);

  const activeSrc = candidates[candidateIdx] || null;
  const accent = getProjectAccent(project.name);
  const domain = getDomainLabel(project.liveUrl);

  if (activeSrc) {
    const content = (
      <div className="relative w-full h-full bg-[#0a0a0f] overflow-hidden">
        <img
          src={activeSrc}
          alt={`${project.name} preview`}
          loading="lazy"
          onError={() => setCandidateIdx((i) => i + 1)}
          className="w-full h-full object-cover object-top opacity-90 group-hover:opacity-100 group-hover:scale-[1.015] transition-all duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0f0f11] via-transparent to-black/25 pointer-events-none" />
        {href && (
          <span className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-lg bg-black/80 border border-white/15 text-[11px] font-mono text-white inline-flex items-center gap-1.5">
            <span>Open Live</span>
            <ExternalLink className="w-3 h-3" />
          </span>
        )}
      </div>
    );
    if (href) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className="block w-full h-full">
          {content}
        </a>
      );
    }
    return content;
  }

  // Branded metadata fallback — never an empty black box
  return (
    <div
      className={`relative w-full h-full bg-[#0a0a0f] bg-gradient-to-br ${accent.glow} overflow-hidden flex flex-col justify-between ${
        compact ? "p-3.5" : "p-5"
      }`}
    >
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.4) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      />

      <div className="relative flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ProjectFavicon project={project} size="sm" />
          {domain ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-white/65 bg-black/40 border border-white/[0.08] px-2 py-0.5 rounded-md truncate">
              <Globe className="w-2.5 h-2.5 text-white/40 shrink-0" />
              {domain}
            </span>
          ) : (
            <span className="text-[10px] font-mono text-white/40 bg-black/40 border border-white/[0.06] px-2 py-0.5 rounded-md">
              {project.folderPath ? "Local Workspace" : "Development Build"}
            </span>
          )}
        </div>
        {project.role && !compact && (
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${accent.badge}`}>
            {project.role}
          </span>
        )}
      </div>

      <div className="relative space-y-1.5 my-auto pt-2">
        <div className={`${compact ? "text-sm" : "text-base"} font-semibold text-white/95 truncate`}>
          {project.name}
        </div>
        {project.description && (
          <p className={`text-[11px] text-white/55 ${compact ? "line-clamp-1" : "line-clamp-2"} leading-relaxed`}>
            {project.description}
          </p>
        )}
      </div>

      {project.techStack && project.techStack.length > 0 && (
        <div className="relative flex items-center gap-1.5 flex-wrap">
          {project.techStack.slice(0, compact ? 3 : 5).map((t) => (
            <span
              key={t}
              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-black/45 border border-white/[0.08] text-white/60"
            >
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
