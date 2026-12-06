import { create } from "zustand";
import { useProjectStore } from "./useProjectStore";
import { useTaskStore } from "./useTaskStore";
import { useNoteStore } from "./useNoteStore";
import { useUrlStore } from "./useUrlStore";
import { useLayoutStore } from "./useLayoutStore";

interface DerivedSignals {
  staleProjects: string[];
  overdueTasks: string[];
  todayTasks: string[];
  totalStale: number;
  totalOverdue: number;
  totalToday: number;
}

export interface VercelData {
  hasToken: boolean;
  deployments: any[];
  projects: any[];
  analytics: Record<string, any>;
}

export interface BootstrapAiState {
  mode: "none" | "byok";
  providerPreference: "auto" | "groq" | "openrouter";
  allowWorkspaceCode: boolean;
  hasGroqApiKey: boolean;
  hasOpenrouterApiKey: boolean;
}

export interface BootstrapIdea {
  id: string;
  content: string;
  status: string;
  starred?: boolean;
  source?: string;
  projectId?: string | null;
  project?: { id: string; name: string } | null;
  createdAt: string;
}

interface BootstrapState {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  derived: DerivedSignals | null;
  vercel: VercelData | null;
  ai: BootstrapAiState | null;
  ideas: BootstrapIdea[];
  userId: string | null;
  telegramLinked: boolean;
  hasGithubToken: boolean;
  githubUsername: string | null;
  githubSignal: { currentStreak: number; longestStreak: number; todayContributions: number } | null;
  lastBootstrapped: number | null;
  bootstrap: (force?: boolean) => Promise<void>;
  refreshIfStale: (minAgeMs?: number) => Promise<void>;
  clearCache: () => void;
  addIdea: (content: string, projectId?: string | null) => Promise<BootstrapIdea | undefined>;
  toggleIdeaStar: (ideaId: string) => Promise<void>;
  deleteIdea: (ideaId: string) => Promise<void>;
  setVercelToken: (token: string) => Promise<void>;
  removeVercelToken: () => Promise<void>;
}

const BOOTSTRAP_CACHE_KEY = "wakeup_bootstrap_cache_v1";

export const useBootstrapStore = create<BootstrapState>((set, get) => ({
  loaded: false,
  loading: false,
  error: null,
  derived: null,
  vercel: null,
  ai: null,
  ideas: [],
  userId: null,
  telegramLinked: false,
  hasGithubToken: false,
  githubUsername: null,
  githubSignal: null,
  lastBootstrapped: null,

  refreshIfStale: async (minAgeMs = 5_000) => {
    const { loading, lastBootstrapped, bootstrap } = get();
    if (loading) return;
    if (!lastBootstrapped || Date.now() - lastBootstrapped >= minAgeMs) {
      await bootstrap(true);
    }
  },

  clearCache: () => {
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
      } catch {
        // ignore storage errors
      }
    }
    useProjectStore.getState().setProjects([]);
    useTaskStore.getState().setTasks([]);
    useNoteStore.getState().setNotes([]);
    useUrlStore.getState().setUrls([]);
    set({
      loaded: false,
      loading: false,
      error: null,
      derived: null,
      vercel: null,
      ai: null,
      ideas: [],
      userId: null,
      lastBootstrapped: null,
    });
  },

  bootstrap: async (force = false) => {
    // Guard: don't double-fetch if already loading or recently loaded (<30s ago)
    const { loading, lastBootstrapped, loaded } = get();
    if (loading) return;
    if (!force && lastBootstrapped && Date.now() - lastBootstrapped < 30_000) return;

    // Instant SWR hydration from localStorage so reload never flashes empty/onboarding UI
    if (!loaded && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem(BOOTSTRAP_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw);
          if (cached && typeof cached === "object") {
            useProjectStore.getState().setProjects(cached.projects ?? []);
            useTaskStore.getState().setTasks(cached.tasks ?? []);
            useNoteStore.getState().setNotes(cached.notes ?? []);
            useUrlStore.getState().setUrls(cached.urls ?? []);
            set({
              loaded: true,
              derived: cached.derived ?? null,
              vercel: cached.vercel ?? null,
              ai: cached.ai ?? null,
              ideas: Array.isArray(cached.ideas) ? cached.ideas : [],
              userId: cached.userId ?? null,
              telegramLinked: !!cached.telegramLinked,
              hasGithubToken: !!cached.hasGithubToken,
              githubUsername: cached.githubUsername ?? null,
              githubSignal: cached.githubSignal ?? null,
            });
          }
        }
      } catch {
        // ignore corrupted cache
      }
    }

    set({ loading: true, error: null });

    try {
      // Curation migration for existing users
      if (typeof window !== "undefined") {
        const phases = ["launched", "in_development", "sketching", "idea"];
        let hasMigrationData = false;
        const migrationOrderedIds: string[] = [];

        phases.forEach(phase => {
          const stored = localStorage.getItem(`wakeup_curated_${phase}`);
          if (stored) {
            hasMigrationData = true;
            try {
              const list = JSON.parse(stored) as string[];
              migrationOrderedIds.push(...list);
            } catch {}
          }
        });

        if (hasMigrationData && migrationOrderedIds.length > 0) {
          try {
            await fetch("/api/projects/reorder", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ orderedIds: migrationOrderedIds })
            });
          } catch (err) {
            console.error("Curation migration failed:", err);
          }
          phases.forEach(phase => {
            localStorage.removeItem(`wakeup_curated_${phase}`);
          });
        }
      }

      const localToken = typeof window !== "undefined" ? localStorage.getItem("GITHUB_TOKEN") : null;
      const localUsername = typeof window !== "undefined" ? localStorage.getItem("GITHUB_USERNAME") : null;
      
      const headers: Record<string, string> = {};
      if (localToken) {
        headers["x-github-token-migrate"] = localToken;
      }
      if (localUsername) {
        headers["x-github-username-migrate"] = localUsername;
      }

      // Single parallel DB call — replaces fetchTasks, fetchNotes, fetchProjects, fetchUrls
      const [bootstrapRes] = await Promise.all([
        fetch("/api/bootstrap", { headers }),
        // Layout has complex merge logic — keep using its own fetch
        useLayoutStore.getState().fetchLayout(),
      ]);

      if (bootstrapRes.status === 401) {
        throw new Error("Session expired. Please sign in again.");
      }
      if (!bootstrapRes.ok) throw new Error("Unable to load workspace data.");
      const data = await bootstrapRes.json();

      if (localToken) {
        localStorage.removeItem("GITHUB_TOKEN");
      }

      // Hydrate all stores at once — no waterfalls, no race conditions
      useProjectStore.getState().setProjects(data.projects ?? []);
      useTaskStore.getState().setTasks(data.tasks ?? []);
      useNoteStore.getState().setNotes(data.notes ?? []);
      useUrlStore.getState().setUrls(data.urls ?? []);

      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            BOOTSTRAP_CACHE_KEY,
            JSON.stringify({
              projects: data.projects ?? [],
              tasks: data.tasks ?? [],
              notes: data.notes ?? [],
              urls: data.urls ?? [],
              ideas: data.ideas ?? [],
              derived: data.derived ?? null,
              vercel: data.vercel ?? null,
              ai: data.ai ?? null,
              userId: data.userId ?? null,
              telegramLinked: !!data.telegramLinked,
              hasGithubToken: !!data.hasGithubToken,
              githubUsername: data.githubUsername ?? null,
              githubSignal: data.githubSignal ?? null,
            })
          );
        } catch {
          // ignore quota errors
        }
      }

      set({
        loaded: true,
        loading: false,
        derived: data.derived ?? null,
        vercel: data.vercel ?? null,
        ai: data.ai ?? null,
        ideas: Array.isArray(data.ideas) ? data.ideas : [],
        userId: data.userId ?? null,
        telegramLinked: !!data.telegramLinked,
        hasGithubToken: !!data.hasGithubToken,
        githubUsername: data.githubUsername ?? null,
        githubSignal: data.githubSignal ?? null,
        lastBootstrapped: Date.now(),
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "Bootstrap error";
      console.error("[bootstrap]", message);
      set({ loading: false, error: message });
    }
  },

  addIdea: async (content, projectId = null) => {
    const trimmed = content.trim();
    if (!trimmed) return undefined;
    const tempId = `temp-idea-${Date.now()}`;
    const prev = get().ideas;
    const optimistic: BootstrapIdea = {
      id: tempId,
      content: trimmed,
      status: "raw",
      starred: false,
      source: "manual",
      projectId,
      createdAt: new Date().toISOString(),
    };
    set({ ideas: [optimistic, ...prev] });
    try {
      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed, projectId: projectId || null, source: "manual" }),
      });
      if (!res.ok) throw new Error("Failed to save idea");
      const saved = (await res.json()) as BootstrapIdea;
      set((state) => ({
        ideas: state.ideas.map((item) => (item.id === tempId ? saved : item)),
      }));
      return saved;
    } catch (err) {
      set({ ideas: prev });
      throw err;
    }
  },

  toggleIdeaStar: async (ideaId) => {
    const prev = get().ideas;
    const target = prev.find((i) => i.id === ideaId);
    if (!target) return;
    const nextStarred = !target.starred;
    set({
      ideas: prev.map((i) => (i.id === ideaId ? { ...i, starred: nextStarred } : i)),
    });
    try {
      const res = await fetch(`/api/ideas?ideaId=${encodeURIComponent(ideaId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ starred: nextStarred }),
      });
      if (!res.ok) throw new Error("Failed to update idea");
      const saved = (await res.json()) as BootstrapIdea;
      set((state) => ({
        ideas: state.ideas.map((i) => (i.id === ideaId ? saved : i)),
      }));
    } catch {
      set({ ideas: prev });
    }
  },

  deleteIdea: async (ideaId) => {
    const prev = get().ideas;
    set({ ideas: prev.filter((i) => i.id !== ideaId) });
    try {
      const res = await fetch(`/api/ideas?ideaId=${encodeURIComponent(ideaId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete idea");
    } catch {
      set({ ideas: prev });
    }
  },

  setVercelToken: async (token: string) => {
    const res = await fetch("/api/vercel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to update token");
    }
    await get().bootstrap(true);
  },

  removeVercelToken: async () => {
    const res = await fetch("/api/vercel", {
      method: "DELETE"
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "Failed to remove token");
    }
    set({
      vercel: {
        hasToken: false,
        deployments: [],
        projects: [],
        analytics: {}
      }
    });
  }
}));
