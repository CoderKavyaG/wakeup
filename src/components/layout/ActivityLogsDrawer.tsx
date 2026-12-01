"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Activity,
  X,
  RefreshCw,
  AlertTriangle,
  GitCommit,
  FolderOpen,
  CheckCircle2,
  PlusCircle,
  FileText,
  Lightbulb,
  Loader2,
  PenTool,
  MessageSquare,
} from "lucide-react";

interface TimelineEvent {
  id: string;
  type: string;
  title: string;
  description: string;
  date: string;
  metadata?: any;
}

interface ProjectBreakdownItem {
  name: string;
  commits: number;
  tasks: number;
  notes: number;
}

interface TimelineStats {
  commitsPushed: number;
  tasksCompleted: number;
  notesCaptured?: number;
  telegramCaptures?: number;
  activeProjects: number;
  staleProjects: number;
  feedbackSummary?: string;
  projectBreakdown?: ProjectBreakdownItem[];
  highlights?: TimelineEvent[];
}

interface DiagnosticAlert {
  id: string;
  message: string;
}

interface ActivityLogsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ActivityLogsDrawer({ isOpen, onClose }: ActivityLogsDrawerProps) {
  const [activeTab, setActiveTab] = useState<"daily" | "weekly">("daily");
  const [dailyFilter, setDailyFilter] = useState<"all" | "tasks" | "ideas" | "commits" | "telegram">("all");
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [stats, setStats] = useState<TimelineStats | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticAlert[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/system/timeline", { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Failed to fetch timeline logs");
      }
      const data = await res.json();
      setEvents(data.timeline || []);
      setStats(data.weeklyReview || null);
      setDiagnostics(data.diagnostics || []);
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setDailyFilter("all");
      fetchTimeline();
    }
  }, [isOpen, fetchTimeline]);

  const groupEventsByDate = (eventList: TimelineEvent[]) => {
    const groups: Record<string, TimelineEvent[]> = {};
    eventList.forEach((event) => {
      const date = new Date(event.date);
      const today = new Date();
      const yesterday = new Date();
      yesterday.setDate(today.getDate() - 1);

      let groupKey = "";
      if (date.toDateString() === today.toDateString()) {
        groupKey = "Today";
      } else if (date.toDateString() === yesterday.toDateString()) {
        groupKey = "Yesterday";
      } else {
        groupKey = date.toLocaleDateString(undefined, {
          weekday: "long",
          month: "short",
          day: "numeric",
        });
      }

      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(event);
    });
    return groups;
  };

  const getEventIcon = (type: string) => {
    switch (type) {
      case "project":
        return <FolderOpen className="w-3.5 h-3.5 text-blue-400" />;
      case "task-created":
        return <PlusCircle className="w-3.5 h-3.5 text-purple-400" />;
      case "task-completed":
        return <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />;
      case "note":
        return <FileText className="w-3.5 h-3.5 text-amber-400" />;
      case "whiteboard":
        return <PenTool className="w-3.5 h-3.5 text-violet-400" />;
      case "idea":
        return <Lightbulb className="w-3.5 h-3.5 text-yellow-400" />;
      case "commit":
        return <GitCommit className="w-3.5 h-3.5 text-zinc-400" />;
      default:
        return <Activity className="w-3.5 h-3.5 text-zinc-400" />;
    }
  };

  const getEventBorderColor = (type: string) => {
    switch (type) {
      case "project":
        return "border-blue-500/20";
      case "task-created":
        return "border-purple-500/20";
      case "task-completed":
        return "border-green-500/20";
      case "note":
        return "border-amber-500/20";
      case "whiteboard":
        return "border-violet-500/20";
      case "idea":
        return "border-yellow-500/20";
      default:
        return "border-white/5";
    }
  };

  const formatTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const isTelegramSource = (event: TimelineEvent) => {
    return (
      (event.metadata && event.metadata.source === "telegram") ||
      event.description.toLowerCase().includes("telegram") ||
      event.title.toLowerCase().includes("telegram")
    );
  };

  const dailyEvents = events.filter((e) => {
    if (dailyFilter === "all") return true;
    if (dailyFilter === "tasks") return e.type === "task-created" || e.type === "task-completed";
    if (dailyFilter === "ideas") return e.type === "idea" || e.type === "note" || e.type === "whiteboard";
    if (dailyFilter === "commits") return e.type === "commit";
    if (dailyFilter === "telegram") return isTelegramSource(e);
    return true;
  });
  const groupedEvents = groupEventsByDate(dailyEvents);

  const maxProjectActivity = Math.max(
    1,
    ...(stats?.projectBreakdown?.map((p) => p.commits + p.tasks + p.notes) || [1])
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black"
          />
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 220 }}
            className="fixed top-0 right-0 z-50 h-screen w-[360px] bg-[#0d0d10] border-l border-white/[0.08] flex flex-col overflow-hidden shadow-2xl font-sans"
          >
            <div className="flex items-center justify-between px-4 py-3 bg-[#0a0a0f] border-b border-white/[0.04] shrink-0">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-bold text-white/90 uppercase tracking-widest font-sans">
                  System Logs
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={fetchTimeline}
                  disabled={loading}
                  className="p-1 rounded text-white/40 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                  title="Refresh logs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                </button>
                <button
                  onClick={onClose}
                  className="p-1 rounded text-white/40 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-4 py-2.5 shrink-0 bg-[#0d0d10] border-b border-white/[0.04] space-y-2">
              <div className="flex bg-black/40 border border-white/5 rounded-lg p-0.5 select-none">
                <button
                  onClick={() => setActiveTab("daily")}
                  className={`flex-1 text-center py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all duration-150 cursor-pointer ${
                    activeTab === "daily"
                      ? "bg-white/10 text-white shadow-sm font-sans"
                      : "text-white/40 hover:text-white/60 font-sans"
                  }`}
                >
                  Daily Activity
                </button>
                <button
                  onClick={() => setActiveTab("weekly")}
                  className={`flex-1 text-center py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all duration-150 cursor-pointer ${
                    activeTab === "weekly"
                      ? "bg-white/10 text-white shadow-sm font-sans"
                      : "text-white/40 hover:text-white/60 font-sans"
                  }`}
                >
                  Weekly Review
                </button>
              </div>

              {activeTab === "daily" && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {([
                    { key: "all" as const, label: "All" },
                    { key: "tasks" as const, label: "Tasks" },
                    { key: "ideas" as const, label: "Ideas & Notes" },
                    { key: "commits" as const, label: "Commits" },
                    { key: "telegram" as const, label: "Telegram" },
                  ]).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setDailyFilter(f.key)}
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border transition-all cursor-pointer shrink-0 ${
                        dailyFilter === f.key
                          ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                          : "bg-white/[0.02] border-white/[0.05] text-white/45 hover:text-white/80"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto min-h-0 bg-[#0d0d10] p-4 space-y-4">
              {diagnostics.length > 0 && (
                <div className="space-y-1.5 shrink-0">
                  <div className="text-[9px] font-bold text-rose-400/80 uppercase tracking-widest px-1 font-mono">
                    System Alerts ({diagnostics.length})
                  </div>
                  <div className="space-y-1.5 bg-rose-500/5 border border-rose-500/10 rounded-xl p-3">
                    {diagnostics.map((diag) => (
                      <div key={diag.id} className="flex items-start gap-1.5 text-[10px] text-rose-400">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-400/80" />
                        <span className="leading-normal font-sans">{diag.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === "weekly" && (
                <div className="space-y-4">
                  {loading && !stats ? (
                    <div className="flex flex-col items-center justify-center py-16 gap-2 text-white/30">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span className="text-xs font-sans">Summarizing your week...</span>
                    </div>
                  ) : stats ? (
                    <>
                      {/* Weekly Velocity Summary Banner */}
                      {stats.feedbackSummary && (
                        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 text-xs text-white/80 leading-relaxed">
                          <div className="text-[9px] font-mono font-bold uppercase tracking-widest text-amber-400 mb-1">
                            7-Day Summary
                          </div>
                          {stats.feedbackSummary}
                        </div>
                      )}

                      {/* 4-Card Weekly Metrics */}
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-white/[0.015] border border-white/[0.06] rounded-lg p-2.5">
                          <div className="text-[8px] uppercase font-bold text-white/35 tracking-wider">Commits</div>
                          <div className="text-base font-mono font-bold text-amber-400 mt-0.5">{stats.commitsPushed}</div>
                        </div>
                        <div className="bg-white/[0.015] border border-white/[0.06] rounded-lg p-2.5">
                          <div className="text-[8px] uppercase font-bold text-white/35 tracking-wider">Tasks Done</div>
                          <div className="text-base font-mono font-bold text-emerald-400 mt-0.5">{stats.tasksCompleted}</div>
                        </div>
                        <div className="bg-white/[0.015] border border-white/[0.06] rounded-lg p-2.5">
                          <div className="text-[8px] uppercase font-bold text-white/35 tracking-wider">Notes &amp; Ideas</div>
                          <div className="text-base font-mono font-bold text-white/85 mt-0.5">{stats.notesCaptured ?? 0}</div>
                        </div>
                        <div className="bg-white/[0.015] border border-white/[0.06] rounded-lg p-2.5">
                          <div className="text-[8px] uppercase font-bold text-white/35 tracking-wider flex items-center gap-1">
                            <MessageSquare className="w-2.5 h-2.5 text-sky-400" />
                            <span>Telegram</span>
                          </div>
                          <div className="text-base font-mono font-bold text-sky-400 mt-0.5">{stats.telegramCaptures ?? 0}</div>
                        </div>
                      </div>

                      {/* Projects Touched This Week (with proportional effort bars) */}
                      {stats.projectBreakdown && stats.projectBreakdown.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[9px] font-bold text-white/30 uppercase tracking-widest px-1 font-mono">
                            Projects Touched (7d)
                          </div>
                          <div className="space-y-2 bg-white/[0.015] border border-white/[0.06] rounded-xl p-3">
                            {stats.projectBreakdown.map((proj) => {
                              const total = proj.commits + proj.tasks + proj.notes;
                              const pct = Math.max(8, Math.round((total / maxProjectActivity) * 100));
                              return (
                                <div key={proj.name} className="space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-white truncate pr-2">{proj.name}</span>
                                    <div className="flex items-center gap-2 text-[9px] font-mono shrink-0">
                                      {proj.commits > 0 && <span className="text-amber-400">{proj.commits} {proj.commits === 1 ? "commit" : "commits"}</span>}
                                      {proj.tasks > 0 && <span className="text-emerald-400">{proj.tasks} {proj.tasks === 1 ? "task" : "tasks"}</span>}
                                      {proj.notes > 0 && <span className="text-sky-400">{proj.notes} {proj.notes === 1 ? "note" : "notes"}</span>}
                                    </div>
                                  </div>
                                  <div className="h-1 w-full rounded-full bg-white/[0.05] overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-gradient-to-r from-amber-500/80 to-emerald-400/80"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Milestones & Captures (excluding commit spam) */}
                      <div className="space-y-2">
                        <div className="text-[9px] font-bold text-white/30 uppercase tracking-widest px-1 font-mono">
                          Shipped &amp; Captured (7d)
                        </div>
                        {!stats.highlights || stats.highlights.length === 0 ? (
                          <div className="p-3 rounded-xl border border-white/[0.05] bg-white/[0.01] text-[11px] text-white/40">
                            No completed tasks, ideas, or notes logged in the last 7 days yet.
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {stats.highlights.map((item) => (
                              <div
                                key={item.id}
                                className={`flex items-start gap-2.5 p-2.5 rounded-lg border ${getEventBorderColor(item.type)} bg-white/[0.015]`}
                              >
                                <div className="mt-0.5 shrink-0">{getEventIcon(item.type)}</div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-medium text-white/90 truncate">{item.title}</div>
                                  {item.description && (
                                    <div className="text-[10px] text-white/45 truncate mt-0.5">{item.description}</div>
                                  )}
                                  <div className="text-[9px] font-mono text-white/30 mt-0.5">
                                    {new Date(item.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {activeTab === "daily" && (
              <div className="space-y-4">
                {loading && events.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 gap-2 text-white/30">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-xs font-sans">Loading logs...</span>
                  </div>
                ) : error ? (
                  <div className="text-center py-8 text-xs text-rose-400 font-sans">
                    {error}
                  </div>
                ) : Object.keys(groupedEvents).length === 0 ? (
                  <div className="text-center py-16 text-xs text-white/25 font-sans">
                    {dailyFilter === "all" ? "No activity recorded" : `No ${dailyFilter} activity recorded`}
                  </div>
                ) : (
                  Object.entries(groupedEvents).map(([date, eventList]) => (
                    <div key={date} className="space-y-2">
                      <div className="text-[9px] font-bold text-white/30 uppercase tracking-wider px-1 font-mono">
                        {date}
                      </div>
                      <div className="space-y-2 pl-2 border-l border-white/[0.06] ml-1.5">
                        {eventList.map((event) => {
                          const isTelegram = isTelegramSource(event);
                          const dueDate = event.metadata?.dueDate;
                          return (
                            <div
                              key={event.id}
                              className={`relative group flex gap-2.5 p-2.5 rounded-lg border ${getEventBorderColor(
                                event.type
                              )} bg-white/[0.015] hover:bg-white/[0.03] transition-all`}
                            >
                              <div className="mt-0.5 shrink-0">
                                {getEventIcon(event.type)}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-white/85 leading-tight font-sans">
                                    {event.title}
                                  </span>
                                  <span className="text-[8px] text-white/30 font-mono shrink-0">
                                    {formatTime(event.date)}
                                  </span>
                                </div>
                                {event.description && (
                                  <p className="text-[10px] text-white/50 leading-relaxed mt-0.5 break-words font-sans">
                                    {event.description}
                                  </p>
                                )}
                                {(isTelegram || dueDate) && (
                                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                    {isTelegram && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-[7px] font-bold text-sky-400 uppercase tracking-widest font-mono">
                                        Telegram
                                      </span>
                                    )}
                                    {dueDate && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-[7px] font-bold text-purple-300 uppercase tracking-widest font-mono">
                                        Scheduled {new Date(dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
