"use client";

import React, { useState, useEffect } from "react";
import { CockpitCommand } from "./CockpitCommand";
import { OnboardingGuide } from "./OnboardingGuide";
import { useLayoutStore } from "@/store/useLayoutStore";
import { useUrlStore } from "@/store/useUrlStore";
import { Lock, Unlock, Bookmark, X, Search, Trash2, Activity, Brain, HelpCircle } from "lucide-react";
import { Button } from "../ui/button";
import { QuickLinksWidget } from "../widgets/QuickLinksWidget";
import { AnimatePresence, motion } from "framer-motion";
import AmbientBar from "./AmbientBar";
import { useBootstrapStore } from "@/store/useBootstrapStore";
import { useSession } from "next-auth/react";
import { useProjectOSStore } from "@/store/useProjectOSStore";
import { ProjectOS } from "./ProjectOS";
import { ActivityLogsDrawer } from "./ActivityLogsDrawer";
import { AiSettingsModal } from "./AiSettingsModal";
import { MobileWorkspaceShell } from "../mobile/MobileWorkspaceShell";
import { getDashboardViewportMode } from "@/lib/responsiveMode";

const playStartupChime = () => {
  if (typeof window === "undefined") return;
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const now = ctx.currentTime;
    
    const playTone = (freq: number, delay: number, duration: number, volume: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);
      
      gain.gain.setValueAtTime(0, now + delay);
      gain.gain.linearRampToValueAtTime(volume, now + delay + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.start(now + delay);
      osc.stop(now + delay + duration);
    };

    // Synthesize C Major 7th arpeggio chime
    playTone(261.63, 0.0, 1.8, 0.08); // C4
    playTone(329.63, 0.1, 1.8, 0.06); // E4
    playTone(392.00, 0.2, 1.8, 0.06); // G4
    playTone(493.88, 0.3, 2.2, 0.05); // B4
    playTone(523.25, 0.4, 2.5, 0.04); // C5
  } catch (e) {
    console.warn("Startup chime blocked or failed", e);
  }
};

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [isLogsOpen, setIsLogsOpen] = useState(false);
  const [viewportMode, setViewportMode] = useState<"mobile" | "desktop">("desktop");
  const [forceDesktop, setForceDesktop] = useState(false);
  const [hasPlayedChime, setHasPlayedChime] = useState(false);
  const [isAiSettingsOpen, setIsAiSettingsOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    const openHandler = () => setIsAiSettingsOpen(true);
    window.addEventListener("wakeup:open-ai-settings", openHandler);
    return () => window.removeEventListener("wakeup:open-ai-settings", openHandler);
  }, []);

  useEffect(() => {
    const updateViewport = () => {
      setViewportMode(getDashboardViewportMode(window.innerWidth));
      setMounted(true);
    };

    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  const { data: session } = useSession();
  const { isLocked, toggleLock, clearLayout } = useLayoutStore();
  const { isQuickLinksOpen, toggleQuickLinks } = useUrlStore();
  const loaded = useBootstrapStore((s) => s.loaded);
  const isProjectOSOpen = useProjectOSStore((s) => s.isOpen);
  const aiMode = useBootstrapStore((s) => s.ai?.mode ?? "none");

  useEffect(() => {
    if (loaded && mounted && viewportMode === "desktop" && !hasPlayedChime) {
      playStartupChime();
      queueMicrotask(() => setHasPlayedChime(true));
    }
  }, [loaded, mounted, viewportMode, hasPlayedChime]);

  if (mounted && viewportMode === "mobile" && !forceDesktop) {
    return <MobileWorkspaceShell onRequestDesktop={() => setForceDesktop(true)} />;
  }

  // Calculate user initial
  const userInitial = session?.user?.name
    ? session.user.name[0].toUpperCase()
    : session?.user?.email
      ? session.user.email[0].toUpperCase()
      : "D";

  return (
    <div className="h-screen w-full flex flex-col overflow-hidden bg-[#0f0f11] text-[#E8E9EB] relative">
      <AnimatePresence>
        {!loaded && (
          <motion.div
            key="bootstrap-progress"
            className="fixed top-0 left-0 right-0 h-[2px] bg-[#5B8DEF] z-50 origin-left"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            exit={{ opacity: 0 }}
            transition={{
              scaleX: { duration: 1.5, ease: "easeOut" },
              opacity: { duration: 0.3 }
            }}
          />
        )}
      </AnimatePresence>
      <CockpitCommand />

      {/* Top Controls Bar */}
      <div className="shrink-0 px-4 lg:px-6 pt-4 pb-3 flex items-center justify-between gap-2 lg:gap-4 select-none bg-[#0f0f11] border-b border-white/5" style={{ WebkitAppRegion: "drag" } as any}>
        <div className="flex items-center space-x-2 min-w-0">
          {typeof window !== 'undefined' && (window as any).electronAPI?.isElectron && (
            <div className="flex items-center gap-1.5 mr-2" style={{ WebkitAppRegion: "no-drag" } as any}>
              <button 
                onClick={() => (window as any).electronAPI.close()}
                className="w-3 h-3 rounded-full bg-red-500 hover:bg-red-400 transition-colors cursor-pointer"
                title="Close"
              />
              <button 
                onClick={() => (window as any).electronAPI.minimize()}
                className="w-3 h-3 rounded-full bg-yellow-500 hover:bg-yellow-400 transition-colors cursor-pointer"
                title="Minimize"
              />
              <button 
                onClick={() => (window as any).electronAPI.maximize()}
                className="w-3 h-3 rounded-full bg-green-500 hover:bg-green-400 transition-colors cursor-pointer"
                title="Maximize"
              />
            </div>
          )}
          {session?.user?.image && !avatarError ? (
            <img
              src={session.user.image}
              alt={session?.user?.name || "Avatar"}
              referrerPolicy="no-referrer"
              onError={() => setAvatarError(true)}
              className="w-7 h-7 rounded border border-white/10 object-cover shadow-sm"
            />
          ) : (
            <div className="w-7 h-7 rounded bg-[#5B8DEF] flex items-center justify-center font-bold text-white text-[13px] shadow-sm border border-white/10 uppercase font-mono">
              {userInitial}
            </div>
          )}
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold tracking-tight text-foreground leading-none">
              {session?.user?.name || "Wakeup"}
            </h1>
            <span className="w-1 h-1 rounded-full bg-white/20"></span>
            <p className="text-[10px] text-muted-foreground font-mono uppercase tracking-wider">
              {isLocked ? "Locked" : "Edit mode"}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0" style={{ WebkitAppRegion: "no-drag" } as any}>
        {viewportMode === "mobile" && forceDesktop && (
          <button
            type="button"
            onClick={() => setForceDesktop(false)}
            className="h-7 px-2.5 rounded-lg border border-white/10 bg-[#161618] text-[10px] font-mono uppercase text-white/75 hover:text-white cursor-pointer"
          >
            Mobile View
          </button>
        )}
        <div className="flex items-center space-x-1 lg:space-x-2 bg-[#161618] border border-white/5 p-1 rounded-lg">
          {/* Lock/Unlock */}
          <Button
            onClick={toggleLock}
            variant="ghost"
            size="sm"
            className={`h-6 text-[10px] uppercase tracking-wider font-bold gap-1.5 px-2.5 rounded hover:bg-white/5 ${
              isLocked ? "text-rose-400" : "text-green-400"
            }`}
          >
            {isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            {isLocked ? "Locked" : "Drag Mode"}
          </Button>
 
          <div className="w-px h-4 bg-white/10 mx-1"></div>

          {/* Cockpit Command Trigger */}
          <button
            id="cockpit-trigger"
            onClick={() => {
              const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true });
              window.dispatchEvent(event);
            }}
            className="flex items-center gap-1.5 h-6 px-2.5 rounded hover:bg-white/5 text-muted-foreground transition-colors text-[10px] uppercase tracking-wider font-bold"
          >
            <Search className="w-3 h-3" />
            <span>Cockpit</span>
            <kbd className="bg-white/5 px-1 rounded text-[8px] font-mono border border-white/10 ml-1">⌘K</kbd>
          </button>

          <div className="w-px h-4 bg-white/10 mx-1"></div>

          {/* AI & Intelligence Settings */}
          <button
            id="ai-settings-trigger"
            onClick={() => setIsAiSettingsOpen(true)}
            title="AI & Intelligence Settings"
            className={`flex items-center gap-1.5 h-6 px-2.5 rounded hover:bg-white/5 transition-colors text-[10px] uppercase tracking-wider font-bold font-mono cursor-pointer ${
              aiMode === "byok" ? "text-amber-400" : "text-white/50 hover:text-white"
            }`}
          >
            <Brain className="w-3 h-3" />
            <span>{aiMode === "byok" ? "AI: BYOK" : "AI: OFF"}</span>
          </button>

          <div className="w-px h-4 bg-white/10 mx-1"></div>

          {/* Getting Started Guide Trigger */}
          <button
            id="getting-started-trigger"
            onClick={() => window.dispatchEvent(new CustomEvent("wakeup:open-getting-started"))}
            title="Open Getting Started Guide"
            className="flex items-center gap-1 h-6 px-2 rounded hover:bg-white/5 text-white/50 hover:text-white transition-colors text-[10px] uppercase tracking-wider font-bold font-mono cursor-pointer"
          >
            <HelpCircle className="w-3 h-3" />
            <span>Guide</span>
          </button>

          <div className="w-px h-4 bg-white/10 mx-1"></div>

          {/* Clear Grid */}
          <Button
            onClick={clearLayout}
            variant="ghost"
            size="sm"
            className="h-6 w-6 p-0 rounded hover:bg-rose-500/10 hover:text-rose-400 text-muted-foreground flex items-center justify-center cursor-pointer"
            title="Clear Grid"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
        </div>
      </div>

      <AmbientBar />

      <main className="flex-1 overflow-y-auto p-6 relative">
        <OnboardingGuide />
        {children}

        <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3 pointer-events-none">
          <AnimatePresence>
            {isQuickLinksOpen && (
              <motion.div
                initial={{ opacity: 0, y: 15, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 15, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 350, damping: 25 }}
                className="w-80 h-96 shadow-2xl rounded-xl border border-white/10 overflow-hidden pointer-events-auto bg-[#0f0f11]"
              >
                <QuickLinksWidget />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="group relative flex items-center pointer-events-auto">
            <span className="pointer-events-none mr-2.5 px-2.5 py-1 rounded-md bg-[#0f0f11] border border-white/10 text-[10px] font-mono uppercase tracking-wider text-white/90 shadow-xl opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 whitespace-nowrap">
              System Logs
            </span>
            <button
              onClick={() => setIsLogsOpen(true)}
              aria-label="System Logs"
              className="w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-all border bg-[#141417] text-white/60 border-white/10 hover:text-white hover:bg-[#1a1a1f] hover:border-white/20 cursor-pointer"
            >
              <Activity className="w-4 h-4" />
            </button>
          </div>

          <div className="group relative flex items-center pointer-events-auto">
            <span className="pointer-events-none mr-2.5 px-2.5 py-1 rounded-md bg-[#0f0f11] border border-white/10 text-[10px] font-mono uppercase tracking-wider text-white/90 shadow-xl opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 whitespace-nowrap">
              {isQuickLinksOpen ? "Close Links" : "Quick Links"}
            </span>
            <button
              onClick={toggleQuickLinks}
              aria-label="Quick Links"
              className={`w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-all border cursor-pointer ${
                isQuickLinksOpen
                  ? "bg-white/10 text-white border-white/20 hover:bg-white/20"
                  : "bg-[#141417] text-white/60 border-white/10 hover:text-white hover:bg-[#1a1a1f] hover:border-white/20"
              }`}
            >
              {isQuickLinksOpen ? <X className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </main>

      <ActivityLogsDrawer isOpen={isLogsOpen} onClose={() => setIsLogsOpen(false)} />
      <AiSettingsModal isOpen={isAiSettingsOpen} onClose={() => setIsAiSettingsOpen(false)} />

      <AnimatePresence>
        {isProjectOSOpen && <ProjectOS />}
      </AnimatePresence>
    </div>
  );
}
