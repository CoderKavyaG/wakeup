"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  FolderGit2,
  Laptop,
  Lightbulb,
  Smartphone,
  Sparkles,
  Target,
  Terminal,
  X,
} from "lucide-react";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { WaitlistSignupForm } from "./WaitlistSignupForm";

type HeroSurfaceId = "projects" | "focus" | "machine";

const WORKSPACE_PROJECTS = [
  {
    name: "wakeup",
    repo: "CoderKavyaG/wakeup",
    branch: "main · d629acd",
    status: "In Dev",
    statusColor: "bg-[#10B57E]/15 text-[#62D9B2] border-[#10B57E]/30",
    dot: "bg-[#10B57E]",
    summary: "Personal developer OS uniting Projects, Focus, and Machine Control.",
    note: "Keep project tasks, repository context, and local Windows dev servers in one thread — ready the moment you open your browser.",
    tasksOpen: 3,
    updated: "2m ago",
    tasks: [
      { title: "Finalize landing workspace composition", tag: "@wakeup", done: true },
      { title: "Verify local port 3000 & companion status", tag: "@wakeup", done: false },
      { title: "Review onboarding checklist for new workspaces", tag: "@wakeup", done: false },
    ],
  },
  {
    name: "machine-gateway",
    repo: "CoderKavyaG/wakeup",
    branch: "main · 56ce36f",
    status: "Live",
    statusColor: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    dot: "bg-sky-400",
    summary: "Real-time bridge between your browser workspace and Windows PC.",
    note: "Relays scoped workspace, port, and process actions to your paired Windows Companion.",
    tasksOpen: 1,
    updated: "14m ago",
    tasks: [
      { title: "Confirm Windows Companion heartbeat & presence", tag: "@gateway", done: true },
      { title: "Inspect listening dev ports on localhost", tag: "@gateway", done: false },
    ],
  },
  {
    name: "focus-engine",
    repo: "Local workspace",
    branch: "local · active",
    status: "Active",
    statusColor: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
    summary: "Deterministic task capture, date parsing, and daily execution.",
    note: "Parses @project tags and relative dates locally with zero external AI calls.",
    tasksOpen: 2,
    updated: "1h ago",
    tasks: [
      { title: "Triage today's top priorities", tag: "@focus", done: false },
      { title: "Capture release notes into project context", tag: "@focus", done: false },
    ],
  },
  {
    name: "mobile-companion",
    repo: "CoderKavyaG/wakeup",
    branch: "pwa · synced",
    status: "Active",
    statusColor: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    dot: "bg-violet-400",
    summary: "Quick capture and project status from your phone.",
    note: "Capture ideas on the move and inspect read-only machine status.",
    tasksOpen: 1,
    updated: "3h ago",
    tasks: [
      { title: "Verify mobile drawer & responsive workspace", tag: "@mobile", done: true },
      { title: "Test quick capture from phone view", tag: "@mobile", done: false },
    ],
  },
];

const FOCUS_TASKS = [
  {
    title: "Finalize landing workspace composition",
    tag: "@wakeup",
    due: "Today",
    done: true,
  },
  {
    title: "Verify local port 3000 & companion status",
    tag: "@machine-gateway",
    due: "Today",
    done: false,
  },
  {
    title: "Review onboarding checklist for new workspaces",
    tag: "@focus-engine",
    due: "Tomorrow",
    done: false,
  },
];

const LOCAL_PORTS = [
  { port: "3000", process: "next-server (wakeup)", status: "Listening" },
  { port: "8080", process: "machine-gateway", status: "Listening" },
  { port: "5432", process: "postgres (local)", status: "Healthy" },
];

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function WorkstationHero() {
  const [activeSurface, setActiveSurface] = useState<HeroSurfaceId>("projects");
  const [selectedProjName, setSelectedProjName] = useState<string>("wakeup");
  const [makerCardOpen, setMakerCardOpen] = useState(false);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const makerTimerRef = useRef<number | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef({ x: 0, y: 0 });

  const openMakerCard = () => {
    if (makerTimerRef.current !== null) {
      window.clearTimeout(makerTimerRef.current);
      makerTimerRef.current = null;
    }
    setMakerCardOpen(true);
  };

  const scheduleCloseMakerCard = () => {
    if (makerTimerRef.current !== null) window.clearTimeout(makerTimerRef.current);
    makerTimerRef.current = window.setTimeout(() => setMakerCardOpen(false), 140);
  };

  const selectedProj =
    WORKSPACE_PROJECTS.find((p) => p.name === selectedProjName) ?? WORKSPACE_PROJECTS[0];

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || e.pointerType !== "mouse") return;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    targetRef.current = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (!stageRef.current) return;
        stageRef.current.style.setProperty("--hx", targetRef.current.x.toFixed(3));
        stageRef.current.style.setProperty("--hy", targetRef.current.y.toFixed(3));
      });
    }
  };

  const handlePointerLeave = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (stageRef.current) {
      stageRef.current.style.setProperty("--hx", "0");
      stageRef.current.style.setProperty("--hy", "0");
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <section
        id="top"
        className="relative w-full border-b border-black/[0.07] bg-white overflow-hidden"
      >
        <div
          ref={stageRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="mx-auto max-w-[1280px] px-4 pt-9 pb-14 sm:px-8 sm:pt-14 sm:pb-20 lg:px-10 lg:pt-16 lg:pb-24"
        >
          {/* 1. Editorial Headline & Primary CTA */}
          <div className="relative mx-auto max-w-[780px] text-center">
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE_OUT }}
              className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#0E684E]"
            >
              Your Personal Operating System
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.06, ease: EASE_OUT }}
              className="mt-4 font-[family-name:var(--font-display)] text-[2.25rem] font-medium leading-[1.06] tracking-[-0.036em] text-[#111315] sm:text-[3.5rem] lg:text-[4.4rem] lg:leading-[0.98]"
            >
              Your day starts{" "}
              <span className="block sm:inline font-[family-name:var(--font-editorial)] italic font-normal text-[#0E684E]">
                in one place.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.12, ease: EASE_OUT }}
              className="mx-auto mt-5 max-w-[540px] text-[15.5px] leading-[1.6] text-[#4C4F4A] sm:text-[17.5px]"
            >
              Projects, focus, ideas, and your development machine — brought
              together in one personal operating system.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.15, ease: EASE_OUT }}
              className="mt-4 flex justify-center"
            >
              <div
                className="relative inline-flex items-center gap-2 text-[13px] text-[#4C4F4A]"
                onMouseEnter={openMakerCard}
                onMouseLeave={scheduleCloseMakerCard}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setMakerCardOpen(false);
                }}
              >
                <Image
                  src="/images/kavya-avatar.jpg"
                  alt="Kavya Goel"
                  width={22}
                  height={22}
                  className="h-[22px] w-[22px] shrink-0 rounded-full border border-black/15 object-cover"
                />
                <span>
                  Built by{" "}
                  <a
                    href="https://x.com/goelsahhab"
                    target="_blank"
                    rel="noopener noreferrer"
                    onFocus={openMakerCard}
                    onBlur={scheduleCloseMakerCard}
                    className="font-medium text-[#111315] underline decoration-black/35 underline-offset-4 transition-colors hover:text-[#0E684E] hover:decoration-[#0E684E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E] rounded-sm"
                  >
                    Kavya Goel
                  </a>
                  , who loves conversations{" "}
                  <ArrowUpRight className="inline h-3.5 w-3.5 text-[#0E684E]" aria-hidden="true" />
                </span>

                <AnimatePresence>
                  {makerCardOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                      role="dialog"
                      aria-label="Kavya Goel profile card"
                      onMouseEnter={openMakerCard}
                      onMouseLeave={scheduleCloseMakerCard}
                      style={{
                        backgroundColor: "#111413",
                        top: "calc(100% + 10px)",
                        left: "50%",
                        transform: "translateX(-50%)",
                        zIndex: 40,
                      }}
                      className="absolute z-40 w-[292px] overflow-hidden rounded-2xl border border-white/15 bg-[#111413] text-left shadow-[0_24px_56px_-14px_rgba(17,19,21,0.45)]"
                    >
                      <div className="relative h-16 w-full overflow-hidden bg-[#181B1A]">
                        <Image
                          src="/images/kavya-banner.jpg"
                          alt="Kavya Goel profile banner"
                          width={584}
                          height={140}
                          className="h-full w-full object-cover object-center"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-[#111413] via-[#111413]/25 to-transparent"
                        />
                      </div>
                      <div className="relative px-4 pb-4">
                        <div className="-mt-6 h-12 w-12 overflow-hidden rounded-full border-2 border-[#111413] bg-[#0B0D0C] shadow-md">
                          <Image
                            src="/images/kavya-avatar.jpg"
                            alt="Kavya Goel"
                            width={48}
                            height={48}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="mt-2.5 text-[15px] font-semibold text-[#FAFBF9]">
                          Kavya Goel
                        </div>
                        <div className="font-mono text-[11.5px] text-[#8E948B]">
                          @goelsahhab
                        </div>
                        <p className="mt-2 text-[12.5px] leading-relaxed text-[#D6D8D3]">
                          21 engineer, building stuff on internet
                        </p>
                        <a
                          href="https://x.com/goelsahhab"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3.5 inline-flex items-center gap-2 rounded-full bg-[#FAFBF9] px-3.5 py-1.5 text-[12px] font-medium text-[#0B0D0C] transition-colors hover:bg-[#62D9B2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#62D9B2]"
                        >
                          <span className="font-bold">𝕏</span>
                          <span>View profile on X</span>
                        </a>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.18, ease: EASE_OUT }}
              className="mt-7 flex flex-col items-center justify-center gap-4 sm:mt-8"
            >
              <WaitlistSignupForm source="hero" className="w-full max-w-lg mx-auto" />
              <div className="flex flex-wrap items-center justify-center gap-5">
                <a
                  href="#workspace"
                  className="group inline-flex min-h-[38px] items-center gap-2 rounded-sm border-b border-black/25 pb-0.5 text-[14px] font-medium text-[#111315] transition-colors hover:border-[#0E684E] hover:text-[#0E684E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                >
                  <span>See how it works</span>
                  <ArrowDown
                    className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-y-0.5"
                    aria-hidden="true"
                  />
                </a>
                <GoogleSignInButton
                  label="Approved? Sign in"
                  showGoogleIcon={false}
                  size="sm"
                  className="border border-black/15 bg-white text-[#111315] hover:bg-[#F7F8F7]"
                />
              </div>
            </motion.div>
          </div>

          {/* 2. Human-Centred Bridge: Monochrome Editorial Portrait + Real OS Nodes */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.22, ease: EASE_OUT }}
            className="relative mx-auto mt-8 max-w-[1040px] sm:mt-10"
          >
            {/* Desktop Curved Connecting Hairlines around the Human Subject */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1040 310"
              fill="none"
              className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
            >
              <path
                d="M235,88 C320,100 375,145 430,220"
                stroke="#111315"
                strokeOpacity="0.16"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <path
                d="M210,215 C305,215 360,230 415,270"
                stroke="#111315"
                strokeOpacity="0.16"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <path
                d="M805,82 C720,96 665,145 610,220"
                stroke="#111315"
                strokeOpacity="0.16"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <path
                d="M835,190 C745,195 685,220 625,268"
                stroke="#111315"
                strokeOpacity="0.16"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
            </svg>

            {/* Portrait + Surrounding OS Capability Cards */}
            <div className="relative flex flex-col items-center">
              {/* Centered Monochrome Editorial Portrait anchored flush into the workspace top chrome */}
              <div
                style={{
                  transform:
                    "translate3d(calc(var(--hx, 0) * 4px), calc(var(--hy, 0) * 2px), 0)",
                  transition: "transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
                className="relative z-10 w-[240px] sm:w-[300px] lg:w-[360px] select-none"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden">
                  <Image
                    src="/images/wakeup-hero-portrait.jpg"
                    alt="Thoughtful developer looking upward, integrated above the Wakeup workspace"
                    width={960}
                    height={720}
                    priority
                    sizes="(max-width: 640px) 240px, (max-width: 1024px) 300px, 360px"
                    className="h-full w-full object-cover object-top mix-blend-multiply"
                  />
                </div>
              </div>

              {/* Desktop Flanking OS Capability Panels (lg+) */}
              <div
                style={{
                  transform:
                    "translate3d(calc(var(--hx, 0) * -7px), calc(var(--hy, 0) * -5px), 0)",
                  transition: "transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
                }}
                className="pointer-events-none absolute inset-0 z-20 hidden lg:block"
              >
                {/* Left Top: Projects */}
                <button
                  type="button"
                  onClick={() => setActiveSurface("projects")}
                  className="pointer-events-auto absolute left-2 top-4 w-[224px] -rotate-2 rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 text-left shadow-[0_14px_34px_-14px_rgba(17,19,21,0.12)] backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-[#0E684E]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#111315]">
                      <FolderGit2 className="h-3.5 w-3.5 text-[#0E684E]" aria-hidden="true" />
                      Projects
                    </span>
                    <span className="rounded-full bg-[#0E684E]/10 px-2 py-0.5 font-mono text-[10px] text-[#0E684E]">
                      4 active
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-[#5A5D57]">
                    Repos, branches, and notes in one thread.
                  </p>
                </button>

                {/* Left Bottom: Ideas */}
                <button
                  type="button"
                  onClick={() => setActiveSurface("projects")}
                  className="pointer-events-auto absolute left-6 bottom-6 w-[216px] rotate-1 rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 text-left shadow-[0_14px_34px_-14px_rgba(17,19,21,0.12)] backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-[#0E684E]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#111315]">
                      <Lightbulb className="h-3.5 w-3.5 text-[#0E684E]" aria-hidden="true" />
                      Ideas
                    </span>
                    <span className="font-mono text-[10px] text-[#636660]">Local</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-[#5A5D57]">
                    Brain dump attached directly to each project.
                  </p>
                </button>

                {/* Right Top: Today's Focus */}
                <button
                  type="button"
                  onClick={() => setActiveSurface("focus")}
                  className="pointer-events-auto absolute right-2 top-4 w-[228px] rotate-2 rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 text-left shadow-[0_14px_34px_-14px_rgba(17,19,21,0.12)] backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-[#0E684E]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#111315]">
                      <Target className="h-3.5 w-3.5 text-[#0E684E]" aria-hidden="true" />
                      Today&apos;s Focus
                    </span>
                    <span className="rounded-full bg-[#0E684E]/10 px-2 py-0.5 font-mono text-[10px] text-[#0E684E]">
                      No-AI
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-[#5A5D57]">
                    Deterministic task capture with @project tags.
                  </p>
                </button>

                {/* Right Bottom: Local Machine + Mobile Companion */}
                <button
                  type="button"
                  onClick={() => setActiveSurface("machine")}
                  className="pointer-events-auto absolute right-6 bottom-6 w-[232px] -rotate-1 rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 text-left shadow-[0_14px_34px_-14px_rgba(17,19,21,0.12)] backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-[#0E684E]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#111315]">
                      <Laptop className="h-3.5 w-3.5 text-[#0E684E]" aria-hidden="true" />
                      Local Machine
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#0E684E]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#10B57E]" />
                      Paired
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-snug text-[#5A5D57]">
                    Windows Companion &amp; phone synced in real time.
                  </p>
                </button>
              </div>

              {/* Compact 2x2 Capability Grid on Mobile & Tablet (<lg) */}
              <div className="mx-auto mt-3 mb-4 grid w-full max-w-[340px] grid-cols-2 gap-2 sm:max-w-[440px] lg:hidden">
                {(
                  [
                    { label: "Projects", surface: "projects" as const, icon: FolderGit2 },
                    { label: "Today's Focus", surface: "focus" as const, icon: Target },
                    { label: "Ideas", surface: "projects" as const, icon: Lightbulb },
                    { label: "Local Machine", surface: "machine" as const, icon: Laptop },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => setActiveSurface(item.surface)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#FAFAFA] px-3 py-2 text-[12px] font-medium text-[#111315] transition-colors hover:border-[#0E684E]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[#0E684E]" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Main Dark Browser Workspace — Clean, Unobscured, Legible */}
            <div className="relative z-20 overflow-hidden rounded-2xl border border-black/12 bg-[#0B0C0F] text-[#F4F4F5] shadow-[0_32px_70px_-22px_rgba(17,19,21,0.26)]">
              {/* Workspace Top Chrome with Red / Yellow / Green Traffic-Light Dots */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#111317] px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-[#FF5F56]" />
                  <span className="h-3 w-3 rounded-full bg-[#FFBD2E]" />
                  <span className="h-3 w-3 rounded-full bg-[#27C93F]" />
                  <span className="ml-2 hidden font-mono text-[11px] text-white/50 sm:inline">
                    coderkavyag · Wakeup Workspace
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Preview workspace surfaces"
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0A0B0D] p-0.5"
                >
                  {(
                    [
                      { id: "projects", label: "Projects" },
                      { id: "focus", label: "Focus" },
                      { id: "machine", label: "Machine" },
                    ] as const
                  ).map((tab) => {
                    const active = tab.id === activeSurface;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveSurface(tab.id)}
                        className={`rounded-md px-3 py-1 text-[11.5px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B57E] ${
                          active
                            ? "bg-white/12 text-white"
                            : "text-white/55 hover:text-white/85"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] text-white/70 sm:inline-flex">
                  <Sparkles className="h-3 w-3 text-[#10B57E]" aria-hidden="true" />
                  <span>AI · Off</span>
                </div>
              </div>

              {/* Populated Workspace Grid */}
              <div className="grid grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                {/* Left Sidebar: Active Projects */}
                <div className="bg-[#0D0E12] p-4 sm:p-5 lg:col-span-5">
                  <div className="flex items-center justify-between pb-3">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-white/50">
                      Projects ({WORKSPACE_PROJECTS.length})
                    </span>
                    <span className="rounded-full bg-[#10B57E]/15 px-2 py-0.5 font-mono text-[10px] text-[#62D9B2]">
                      All active
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {WORKSPACE_PROJECTS.map((proj) => {
                      const isSelected = proj.name === selectedProj.name;
                      return (
                        <button
                          key={proj.name}
                          type="button"
                          onClick={() => {
                            setSelectedProjName(proj.name);
                            setActiveSurface("projects");
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B57E] ${
                            isSelected
                              ? "border-[#10B57E]/45 bg-white/[0.06]"
                              : "border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`h-2 w-2 shrink-0 rounded-full ${proj.dot}`} />
                              <span className="truncate text-[13.5px] font-medium text-white">
                                {proj.name}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] ${proj.statusColor}`}
                            >
                              {proj.status}
                            </span>
                          </div>
                          <p className="mt-1.5 line-clamp-1 text-[12px] text-white/55">
                            {proj.summary}
                          </p>
                          <div className="mt-2 flex items-center justify-between font-mono text-[10.5px] text-white/40">
                            <span className="inline-flex items-center gap-1">
                              <FolderGit2 className="h-3 w-3" aria-hidden="true" />
                              {proj.repo}
                            </span>
                            <span>
                              {proj.tasksOpen} open · {proj.updated}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Main Pane: Smooth Transition Between Projects / Focus / Machine */}
                <div className="bg-[#090A0D] p-5 sm:p-6 lg:col-span-7">
                  <AnimatePresence mode="wait" initial={false}>
                    {activeSurface === "projects" && (
                      <motion.div
                        key={`projects-${selectedProj.name}`}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="space-y-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-4">
                          <div>
                            <div className="text-[16px] font-semibold text-white">
                              {selectedProj.name}
                            </div>
                            <div className="mt-0.5 text-[12px] text-white/55">
                              {selectedProj.summary}
                            </div>
                          </div>
                          <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-white/75">
                            {selectedProj.branch}
                          </span>
                        </div>

                        <div>
                          <div className="mb-2.5 font-mono text-[10.5px] uppercase tracking-wider text-white/45">
                            Today&apos;s Focus
                          </div>
                          <div className="space-y-2">
                            {selectedProj.tasks.map((t) => (
                              <div
                                key={t.title}
                                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {t.done ? (
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B57E]" />
                                  ) : (
                                    <Circle className="h-4 w-4 shrink-0 text-white/30" />
                                  )}
                                  <span
                                    className={`truncate text-[13px] ${
                                      t.done
                                        ? "text-white/40 line-through"
                                        : "text-white/90"
                                    }`}
                                  >
                                    {t.title}
                                  </span>
                                </div>
                                <span className="shrink-0 font-mono text-[10.5px] text-[#62D9B2]">
                                  {t.tag}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10.5px] uppercase tracking-wider text-white/45">
                              Brain Dump &amp; Ideas
                            </span>
                            <span className="font-mono text-[10px] text-white/40">
                              Saved locally
                            </span>
                          </div>
                          <p className="mt-2 text-[12.5px] leading-relaxed text-white/70">
                            {selectedProj.note}
                          </p>
                        </div>
                      </motion.div>
                    )}

                    {activeSurface === "focus" && (
                      <motion.div
                        key="focus"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="space-y-5"
                      >
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                          <div>
                            <div className="text-[16px] font-semibold text-white">
                              Focus Panel
                            </div>
                            <div className="mt-0.5 text-[12px] text-white/55">
                              Priorities, quick capture, and project-linked tasks
                            </div>
                          </div>
                          <span className="rounded-full bg-[#10B57E]/15 px-2.5 py-0.5 font-mono text-[11px] text-[#62D9B2]">
                            2 open today
                          </span>
                        </div>

                        <div className="rounded-xl border border-white/12 bg-[#111318] px-3.5 py-2.5 text-[13px] text-white/50">
                          Type anything... task or thought (@project · today)
                        </div>

                        <div className="space-y-2">
                          {FOCUS_TASKS.map((t) => (
                            <div
                              key={t.title}
                              className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {t.done ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B57E]" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-white/30" />
                                )}
                                <span
                                  className={`truncate text-[13px] ${
                                    t.done ? "text-white/40 line-through" : "text-white"
                                  }`}
                                >
                                  {t.title}
                                </span>
                              </div>
                              <span className="shrink-0 font-mono text-[10.5px] text-white/45">
                                {t.due}
                              </span>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}

                    {activeSurface === "machine" && (
                      <motion.div
                        key="machine"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="space-y-5"
                      >
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                          <div>
                            <div className="text-[16px] font-semibold text-white">
                              Windows Workstation
                            </div>
                            <div className="mt-0.5 text-[12px] text-white/55">
                              Local development servers and registered workspaces
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#10B57E]/15 px-2.5 py-0.5 font-mono text-[11px] text-[#62D9B2]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#10B57E]" />
                            Connected
                          </span>
                        </div>

                        <div className="space-y-2">
                          {LOCAL_PORTS.map((item) => (
                            <div
                              key={item.port}
                              className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5"
                            >
                              <div className="flex items-center gap-2.5">
                                <Terminal className="h-3.5 w-3.5 text-[#10B57E]" />
                                <span className="font-mono text-[12px] text-white">
                                  :{item.port}
                                </span>
                                <span className="text-[12.5px] text-white/65">
                                  {item.process}
                                </span>
                              </div>
                              <span className="font-mono text-[10.5px] text-[#62D9B2]">
                                {item.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* 4. Connected Companion Strip (Non-overlapping Windows + Mobile continuity) */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-black/[0.08] bg-[#121417] p-4 text-[#F5F5F4] shadow-[0_18px_40px_-18px_rgba(17,19,21,0.28)]">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Laptop className="h-4 w-4 text-[#10B57E]" aria-hidden="true" />
                    <span className="text-[13px] font-medium text-white">
                      Windows Companion
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#10B57E]/15 px-2 py-0.5 font-mono text-[10px] text-[#62D9B2]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B57E]" />
                    Connected
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-3 text-[12px]">
                  <div>
                    <div className="text-white/50">Workspace</div>
                    <div className="mt-0.5 font-mono text-[11px] text-white/95">Available</div>
                  </div>
                  <div>
                    <div className="text-white/50">Projects</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#62D9B2]">Active</div>
                  </div>
                  <div>
                    <div className="text-white/50">Ports</div>
                    <div className="mt-0.5 font-mono text-[11px] text-white/95">3000, 8080</div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-between gap-5 rounded-xl border border-black/[0.08] bg-[#FAFAFA] p-5 text-center text-[#111315] sm:flex-row sm:text-left">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-center gap-2 sm:justify-start">
                    <Smartphone className="h-4 w-4 shrink-0 text-[#0E684E]" aria-hidden="true" />
                    <span className="text-[13.5px] font-semibold">Mobile Companion</span>
                  </div>
                  <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-[#4C4F4A]">
                    Capture ideas on the move, triage Focus tasks, and check workstation status from your phone.
                  </p>
                  <button
                    type="button"
                    onClick={() => setMobilePreviewOpen(true)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-black/12 bg-white px-3 py-1 text-[11.5px] font-medium text-[#111315] transition-colors hover:border-[#0E684E] hover:text-[#0E684E] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                  >
                    <span>Inspect mobile view</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setMobilePreviewOpen(true)}
                  aria-label="Inspect Wakeup Mobile Companion screenshot"
                  className="group relative h-[184px] w-[104px] shrink-0 overflow-hidden rounded-2xl border-[3px] border-[#1B1D21] bg-[#0B0C0F] shadow-[0_14px_30px_-10px_rgba(17,19,21,0.3)] transition-transform hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E684E]"
                >
                  <Image
                    src="/images/showcase/mobile-workspace.png"
                    alt="Wakeup Mobile Companion showing Focus tasks, Quick Capture, and Active Projects"
                    width={430}
                    height={880}
                    sizes="220px"
                    quality={95}
                    className="h-full w-full object-cover object-top"
                  />
                </button>
              </div>
            </div>

            {/* Clean Lightbox Modal for Mobile Companion */}
            {mobilePreviewOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Mobile Companion preview"
                onClick={() => setMobilePreviewOpen(false)}
                className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D0C]/75 p-4 backdrop-blur-xs"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative w-full max-w-[320px] rounded-3xl border border-white/15 bg-[#0B0C0F] p-4 shadow-2xl"
                >
                  <div className="mb-3 flex items-center justify-between text-xs text-white/80">
                    <span className="font-mono uppercase tracking-wider text-[#62D9B2]">
                      Mobile Companion
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobilePreviewOpen(false)}
                      aria-label="Close mobile preview"
                      className="rounded-full p-1 text-white/65 hover:bg-white/10 hover:text-white cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-white/10">
                    <Image
                      src="/images/showcase/mobile-workspace.png"
                      alt="Wakeup Mobile Companion full view"
                      width={430}
                      height={880}
                      sizes="320px"
                      quality={95}
                      className="h-auto w-full object-contain"
                    />
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </section>
    </MotionConfig>
  );
}
