"use client";

import React, { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  GitCommit,
  GitBranch,
  RefreshCw,
  Star,
  ExternalLink,
  Settings,
  AlertCircle,
  User,
  GitFork,
  Building2,
  Layers,
  GitPullRequest,
  GitMerge,
  CircleDot,
  Flame,
  ChevronRight,
} from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useLayoutStore } from "@/store/useLayoutStore";

interface Repository {
  id: number;
  name: string;
  owner?: string;
  ownerType?: "User" | "Organization";
  fork?: boolean;
  hasUserCommits?: boolean;
  description: string | null;
  html_url: string;
  updated_at: string;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  open_issues_count: number;
}

interface Commit {
  sha: string;
  repoName: string;
  repoOwner?: string;
  category?: "personal" | "forked" | "organization";
  message: string;
  date: string;
  url: string;
}

interface LanguageShare {
  language: string;
  count: number;
  percentage: number;
}

interface GithubProfile {
  login: string;
  name: string | null;
  avatarUrl: string | null;
}

interface OssItem {
  id: string;
  title: string;
  url: string;
  repo: string;
  date: string;
  state: string;
}

interface OssItemsData {
  openPrs: OssItem[];
  mergedPrs: OssItem[];
  openIssues: OssItem[];
}

interface GithubStats {
  totalRepos: number;
  activeReposCount: number;
  staleReposCount: number;
  currentStreak: number;
  longestStreak?: number;
  todayContributions?: number;
  totalContributions: number;
  openPrs?: number;
  mergedPrs?: number;
  closedPrs?: number;
  openIssues?: number;
  closedIssues?: number;
  prReviews?: number;
  languageBreakdown: LanguageShare[];
}

export function GithubWidget() {
  const { showTips } = useLayoutStore();
  const [username, setUsername] = useState("");
  const [inputUsername, setInputUsername] = useState("");
  const [userStatusLoaded, setUserStatusLoaded] = useState(false);
  const [token, setToken] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [commits, setCommits] = useState<Commit[]>([]);
  const [stats, setStats] = useState<GithubStats | null>(null);
  const [profile, setProfile] = useState<GithubProfile | null>(null);
  const [ossItems, setOssItems] = useState<OssItemsData>({ openPrs: [], mergedPrs: [], openIssues: [] });
  const [ossModalTab, setOssModalTab] = useState<"openPrs" | "mergedPrs" | "openIssues" | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<"personal" | "forked" | "organization" | "all">("personal");
  const [tokenStatus, setTokenStatus] = useState<"valid" | "expired" | "not_configured">("valid");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [hasServerToken, setHasServerToken] = useState(false);

  useEffect(() => {
    const loadUserStatus = async () => {
      try {
        const res = await fetch("/api/user/me");
        if (res.ok) {
          const data = await res.json();
          setHasServerToken(data.hasGithubToken);
          if (data.githubUsername) {
            setUsername(data.githubUsername);
            setInputUsername(data.githubUsername);
            localStorage.setItem("GITHUB_USERNAME", data.githubUsername);
          }
        }
      } catch (err) {
        console.error("Error loading user profile status:", err);
      } finally {
        setUserStatusLoaded(true);
      }
    };
    loadUserStatus();
  }, []);

  const getRelativeTime = (dateStr: string) => {
    const elapsed = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(elapsed / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  const fetchGithubData = async (user: string) => {
    if (!user) return;
    const cacheKey = `wakeup_github_widget_cache_v1_${user.toLowerCase()}`;
    if (typeof window !== "undefined" && repos.length === 0) {
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached) {
            setRepos(cached.repos || []);
            setCommits(cached.commits || []);
            setStats(cached.stats || null);
            setProfile(cached.profile || null);
            setOssItems(cached.ossItems || { openPrs: [], mergedPrs: [], openIssues: [] });
            if (cached.tokenStatus) setTokenStatus(cached.tokenStatus);
          }
        }
      } catch {}
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/github?username=${user}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to load GitHub data from Wakeup backend");
      }
      const data = await res.json();
      
      setRepos(data.repos || []);
      setCommits(data.commits || []);
      setStats(data.stats || null);
      setProfile(data.profile || null);
      setOssItems(data.ossItems || { openPrs: [], mergedPrs: [], openIssues: [] });
      if (data.tokenStatus) {
        setTokenStatus(data.tokenStatus);
      }
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(
            cacheKey,
            JSON.stringify({
              repos: data.repos || [],
              commits: data.commits || [],
              stats: data.stats || null,
              profile: data.profile || null,
              ossItems: data.ossItems || { openPrs: [], mergedPrs: [], openIssues: [] },
              tokenStatus: data.tokenStatus,
            })
          );
        } catch {}
      }
    } catch (err: any) {
      setError(err.message || "An error occurred");
      setStats(null);
      setProfile(null);
      setOssItems({ openPrs: [], mergedPrs: [], openIssues: [] });
      setRepos([]);
      setCommits([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!userStatusLoaded) return;
    if (!hasServerToken && !username) return;
    fetchGithubData(username);
  }, [userStatusLoaded, hasServerToken, username]);

  const handleUpdateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUsername.trim()) {
      const newUser = inputUsername.trim();
      setUsername(newUser);
      localStorage.setItem("GITHUB_USERNAME", newUser);
    }
  };

  const handleSaveSettings = async () => {
    try {
      setLoading(true);
      setError(null);
      if (token) {
        const res = await fetch("/api/auth/github-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, username }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Failed to save token to database");
        }
        setHasServerToken(true);
        setToken(""); // Clear plaintext local state token
      }
      localStorage.setItem("GITHUB_USERNAME", username);
      setShowSettings(false);
      fetchGithubData(username);
    } catch (err: any) {
      setError(err.message || "Failed to save token");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteToken = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/auth/github-token", { method: "DELETE" });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to disconnect token");
      }
      setHasServerToken(false);
      setToken("");
      setShowSettings(false);
      fetchGithubData(username);
    } catch (err: any) {
      setError(err.message || "Failed to disconnect token");
    } finally {
      setLoading(false);
    }
  };

  const getRepoCategory = (repo: Repository): "personal" | "forked" | "organization" => {
    const owner = (repo.owner || "").toLowerCase();
    const isOrg =
      repo.ownerType === "Organization" ||
      (Boolean(owner) && owner !== username.toLowerCase());
    if (isOrg) return "organization";
    if (repo.fork) return "forked";
    return "personal";
  };

  const repoCounts = repos.reduce(
    (acc, repo) => {
      const cat = getRepoCategory(repo);
      acc[cat] += 1;
      acc.all += 1;
      return acc;
    },
    { personal: 0, forked: 0, organization: 0, all: 0 }
  );

  const filteredCommits =
    categoryFilter === "all"
      ? commits
      : commits.filter((c) => (c.category || "personal") === categoryFilter);

  const filteredRepos = (
    categoryFilter === "all"
      ? repos
      : repos.filter((r) => getRepoCategory(r) === categoryFilter)
  ).slice().sort((a, b) => Number(Boolean(b.hasUserCommits)) - Number(Boolean(a.hasUserCommits)));

  return (
    <div className="@container flex flex-col h-full overflow-hidden text-foreground px-4 py-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.login}
              className="w-6 h-6 rounded-full border border-white/15 shrink-0 object-cover"
            />
          ) : (
            <GitBranch className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-white truncate">
              {profile?.name || "GitHub Activity"}
            </h2>
          </div>
        </div>
        <div className="flex items-center space-x-1.5 shrink-0">
          <Button 
            id="github-widget-settings-btn"
            size="icon" 
            variant="ghost" 
            className="w-6 h-6 text-white/40 hover:text-white hover:bg-white/5" 
            onClick={() => setShowSettings(!showSettings)}
          >
            <Settings className="w-3.5 h-3.5" />
          </Button>
          <form onSubmit={handleUpdateUser} className="flex items-center space-x-1.5">
            <Input
              value={inputUsername}
              onChange={(e) => setInputUsername(e.target.value)}
              placeholder="Username"
              className="h-6 w-32 text-xs font-mono bg-white/[0.03] border-white/[0.08] text-white placeholder:text-white/20 px-2"
            />
            <Button size="icon" type="submit" variant="ghost" className="w-6 h-6 border border-white/10 hover:bg-white/5" disabled={loading}>
              <RefreshCw className={`w-3 h-3 text-white/50 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </form>
        </div>
      </div>

      {showSettings && (
        <div className="mb-3 p-3.5 bg-[#121217]/80 border border-white/[0.08] rounded-xl shrink-0 flex flex-col gap-3 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-white/50 uppercase tracking-widest flex items-center gap-1.5">
              <span>GitHub Access Token</span>
              <span className="text-[8px] font-mono px-1 py-0.2 rounded bg-white/5 text-white/30 border border-white/5">PAT</span>
            </span>
            <a
              href="https://github.com/settings/tokens/new?description=Wakeup%20Developer%20OS&scopes=repo,read:user,user:email"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] font-mono text-amber-400/80 hover:text-amber-300 hover:underline flex items-center gap-1 transition-colors"
            >
              <span>Generate token</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>

          <div className="flex gap-2">
            <Input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={hasServerToken ? "•••••••••••••••• (Configured)" : "Paste ghp_..."}
              className="h-8 text-xs font-mono flex-1 bg-white/[0.02] border-white/[0.08] text-white placeholder:text-white/20 rounded-lg focus-visible:border-amber-500/40"
            />
            <Button 
              size="sm" 
              onClick={handleSaveSettings} 
              className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/10 hover:border-white/20 text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer"
            >
              Save
            </Button>
            {hasServerToken && (
              <Button 
                size="sm" 
                variant="destructive" 
                onClick={handleDeleteToken} 
                className="h-8 px-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/20 text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer"
              >
                Disconnect
              </Button>
            )}
          </div>

          {/* Quick steps guide */}
          <div className="p-2.5 bg-white/[0.02] border border-white/[0.04] rounded-lg flex flex-col gap-1.5 text-[9px] font-mono text-white/40 leading-relaxed">
            <div className="text-[9px] font-bold text-white/60 uppercase tracking-wider">Quick Setup (Classic Token):</div>
            <div className="flex items-start gap-1.5">
              <span className="text-amber-400 font-bold shrink-0">1.</span>
              <span>Click <a href="https://github.com/settings/tokens/new?description=Wakeup%20Developer%20OS&scopes=repo,read:user,user:email" target="_blank" rel="noopener noreferrer" className="text-white/70 underline hover:text-white">Generate token</a> (opens pre-filled token page)</span>
            </div>
            <div className="flex items-start gap-1.5">
              <span className="text-amber-400 font-bold shrink-0">2.</span>
              <span>Under <strong>Expiration</strong>, select <strong>No expiration</strong> (or your chosen duration)</span>
            </div>
            <div className="flex items-start gap-1.5">
              <span className="text-amber-400 font-bold shrink-0">3.</span>
              <span>Ensure <code className="text-amber-300 bg-amber-400/10 px-1 py-0.5 rounded">repo</code> & <code className="text-amber-300 bg-amber-400/10 px-1 py-0.5 rounded">read:user</code> scopes are checked</span>
            </div>
            <div className="flex items-start gap-1.5">
              <span className="text-amber-400 font-bold shrink-0">4.</span>
              <span>Click <strong>Generate token</strong> at the bottom of the page, paste here & click <strong>SAVE</strong>.</span>
            </div>
          </div>
        </div>
      )}

      {tokenStatus === "expired" && (
        <div className="mb-3 p-2.5 bg-amber-500/[0.08] border border-amber-500/20 rounded-xl flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <p className="text-[10px] font-mono text-amber-300 font-medium">GitHub token expired · Showing public data</p>
          </div>
          <Button 
            size="sm" 
            variant="ghost" 
            onClick={() => setShowSettings(true)}
            className="h-6 px-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 hover:text-white text-[9px] font-mono font-bold uppercase tracking-wider border border-amber-500/20 transition-all cursor-pointer"
          >
            Update Token
          </Button>
        </div>
      )}

      {error && (
        <div className="mb-3 p-2 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center space-x-2 shrink-0">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <p className="text-[10px] text-red-400 font-medium break-all">{error}</p>
        </div>
      )}

      {userStatusLoaded && !hasServerToken && !username && !showSettings && repos.length === 0 && (
        <div className="flex-1 flex flex-col items-center justify-center p-5 text-center border border-white/[0.06] bg-white/[0.015] rounded-xl my-1">
          <GitBranch className="w-5 h-5 text-amber-400/80 mb-2" />
          <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-white mb-1">
            GitHub Not Connected
          </h4>
          <p className="text-[11px] text-white/50 max-w-xs leading-relaxed mb-3">
            Connect GitHub (optional) to track streaks, open PRs, issues, and recent commits.
          </p>
          <Button
            size="sm"
            onClick={() => setShowSettings(true)}
            className="h-7 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/10 text-[11px] font-medium cursor-pointer"
          >
            Connect GitHub
          </Button>
        </div>
      )}

      {/* Unified 4-Card Metrics Row */}
      {stats && (
        <div className="grid grid-cols-2 @[340px]:grid-cols-4 gap-2 mb-2.5 shrink-0">
          {/* Streak + Longest Streak */}
          <div className="px-2.5 py-2 border border-white/[0.06] bg-white/[0.015] rounded-lg flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[8px] uppercase font-bold tracking-wider text-white/35">Streak</span>
              <Flame className="w-2.5 h-2.5 text-amber-400/70" />
            </div>
            <div className="text-sm font-mono font-bold text-amber-400 leading-tight mt-0.5">{stats.currentStreak}d</div>
            <div className="text-[8px] font-mono text-white/35 mt-0.5">Best {stats.longestStreak ?? 0}d</div>
          </div>

          {/* Today's Commits/Contribs + Yearly Total */}
          <div className="px-2.5 py-2 border border-white/[0.06] bg-white/[0.015] rounded-lg flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[8px] uppercase font-bold tracking-wider text-white/35">Today</span>
              <GitCommit className="w-2.5 h-2.5 text-emerald-400/70" />
            </div>
            <div className={`text-sm font-mono font-bold leading-tight mt-0.5 ${(stats.todayContributions ?? 0) > 0 ? "text-emerald-400" : "text-white/80"}`}>
              {stats.todayContributions ?? 0}
            </div>
            <div className="text-[8px] font-mono text-white/35 mt-0.5">{stats.totalContributions} yr</div>
          </div>

          {/* Clickable PRs Card */}
          <button
            type="button"
            onClick={() => setOssModalTab((stats.openPrs ?? 0) > 0 ? "openPrs" : "mergedPrs")}
            className="px-2.5 py-2 border border-white/[0.06] bg-white/[0.015] hover:bg-violet-500/[0.08] hover:border-violet-500/30 rounded-lg flex flex-col justify-between text-left transition-all cursor-pointer group"
            title="Click to view Pull Requests"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[8px] uppercase font-bold tracking-wider text-white/35 group-hover:text-violet-300">PRs</span>
              <ChevronRight className="w-2.5 h-2.5 text-white/25 group-hover:text-violet-400 transition-colors" />
            </div>
            <div className="text-sm font-mono font-bold text-violet-400 leading-tight mt-0.5">{stats.mergedPrs ?? 0}</div>
            <div className="text-[8px] font-mono text-white/35 mt-0.5">{stats.openPrs ?? 0} open</div>
          </button>

          {/* Clickable Issues Card */}
          <button
            type="button"
            onClick={() => setOssModalTab("openIssues")}
            className="px-2.5 py-2 border border-white/[0.06] bg-white/[0.015] hover:bg-amber-500/[0.08] hover:border-amber-500/30 rounded-lg flex flex-col justify-between text-left transition-all cursor-pointer group"
            title="Click to view Open Issues"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-[8px] uppercase font-bold tracking-wider text-white/35 group-hover:text-amber-300">Issues</span>
              <ChevronRight className="w-2.5 h-2.5 text-white/25 group-hover:text-amber-400 transition-colors" />
            </div>
            <div className="text-sm font-mono font-bold text-amber-400 leading-tight mt-0.5">{stats.openIssues ?? 0}</div>
            <div className="text-[8px] font-mono text-white/35 mt-0.5">{stats.closedIssues ?? 0} closed</div>
          </button>
        </div>
      )}

      {/* Sleek Category Filter Bar (Personal / Forked / Org / All) */}
      <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/5 mb-2.5 shrink-0">
        {([
          {
            key: "personal" as const,
            label: "Personal",
            tooltip: "Your personal repositories & commits",
            icon: User,
            activeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
            iconClass: "text-emerald-400",
          },
          {
            key: "forked" as const,
            label: "Forked",
            tooltip: "Forked repositories & your commits",
            icon: GitFork,
            activeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
            iconClass: "text-violet-400",
          },
          {
            key: "organization" as const,
            label: "Org",
            tooltip: "Organization repositories & your commits",
            icon: Building2,
            activeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
            iconClass: "text-sky-400",
          },
          {
            key: "all" as const,
            label: "All",
            tooltip: "All repositories & your commits",
            icon: Layers,
            activeClass: "bg-white/10 text-white border-white/20",
            iconClass: "text-white/70",
          },
        ]).map((tab) => {
          const Icon = tab.icon;
          const isActive = categoryFilter === tab.key;
          const count = repoCounts[tab.key];
          return (
            <Tooltip key={tab.key}>
              <TooltipTrigger
                type="button"
                onClick={() => setCategoryFilter(tab.key)}
                className={`flex-1 flex items-center justify-center gap-1 px-1.5 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider border transition-all duration-200 cursor-pointer ${
                  isActive
                    ? tab.activeClass
                    : "border-transparent text-muted-foreground hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className={`w-3 h-3 shrink-0 ${isActive ? tab.iconClass : "text-white/40"}`} />
                <span>{tab.label}</span>
                <span className={`font-mono text-[8px] px-1 rounded-full ${isActive ? "bg-black/30 text-white/90" : "text-white/35"}`}>
                  {count}
                </span>
              </TooltipTrigger>
              <TooltipContent className="bg-[#0f0f11] border border-white/10 text-xs text-white px-2.5 py-1.5 rounded-lg shadow-xl">
                {tab.tooltip} ({count})
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>

      {/* Main Content Areas */}
      <div className="flex-1 grid grid-cols-1 @[420px]:grid-cols-2 gap-3 overflow-hidden min-h-0">
        {/* Left Column: Commits & Languages */}
        <div className="flex flex-col h-full overflow-hidden space-y-2">
          {/* Language Breakdown */}
          {stats && stats.languageBreakdown.length > 0 && (
            <div className="shrink-0 space-y-1">
              <div className="flex items-center justify-between pb-1 border-b border-white/[0.04] mb-1">
                <span className="text-[10px] font-medium text-white/40 tracking-wider lowercase">languages</span>
              </div>
              <div className="flex h-1.5 rounded overflow-hidden w-full bg-white/[0.04]">
                {stats.languageBreakdown.slice(0, 4).map((lang, idx) => {
                  const colors = ["bg-amber-500", "bg-zinc-400", "bg-zinc-500", "bg-zinc-600"];
                  return (
                    <div 
                      key={lang.language} 
                      className={`${colors[idx % colors.length]}`} 
                      style={{ width: `${lang.percentage}%` }}
                      title={`${lang.language}: ${lang.percentage}%`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 text-[8px] text-white/30">
                {stats.languageBreakdown.slice(0, 4).map((lang) => (
                  <div key={lang.language}>
                    <span className="font-mono text-white/50">{lang.language}</span> {lang.percentage}%
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pb-1 border-b border-white/[0.04] mb-1.5 shrink-0 mt-2">
            <span className="text-[10px] font-medium text-white/40 tracking-wider lowercase">my latest commits</span>
            <span className="text-[9px] font-mono text-white/25">{filteredCommits.length}</span>
          </div>
          <ScrollArea className="flex-1 border border-white/[0.06] bg-white/[0.01] rounded p-2 min-h-0 h-full w-full overflow-y-auto">
            <div className="space-y-2">
              {filteredCommits.length === 0 ? (
                <div className="text-center py-4 text-[9px] text-muted-foreground">No recent commits by {username}</div>
              ) : (
                filteredCommits.map((commit, i) => (
                  <div key={commit.sha + i} className="flex items-start space-x-1.5 text-[9px] pb-1.5 border-b border-white/[0.04] last:border-0">
                    <div className="mt-0.5 p-1 bg-amber-500/10 rounded shrink-0">
                      <GitCommit className="w-2.5 h-2.5 text-amber-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="font-semibold text-foreground truncate">{commit.repoName}</span>
                          {commit.category === "organization" && commit.repoOwner && (
                            <span className="px-1 py-0 rounded bg-sky-500/10 border border-sky-500/20 text-sky-300/80 text-[7px] font-mono shrink-0">
                              {commit.repoOwner}
                            </span>
                          )}
                        </div>
                        <a href={commit.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-mono shrink-0">
                          {commit.sha.slice(0, 6)}
                        </a>
                      </div>
                      <p className="text-muted-foreground line-clamp-2 mt-0.5">{commit.message}</p>
                      <p className="text-[8px] text-muted-foreground/60 font-mono mt-0.5">{getRelativeTime(commit.date)}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Right Column: Repositories */}
        <div className="flex flex-col h-full overflow-hidden space-y-2">
          <div className="flex items-center justify-between pb-1 border-b border-white/[0.04] mb-1.5 shrink-0">
            <span className="text-[10px] font-medium text-white/40 tracking-wider lowercase">repositories</span>
            <span className="text-[9px] font-mono text-white/25">{filteredRepos.length}</span>
          </div>
          <ScrollArea className="flex-1 border border-white/[0.06] bg-white/[0.01] rounded p-2 min-h-0 h-full w-full overflow-y-auto">
            <div className="space-y-1.5">
              {filteredRepos.length === 0 ? (
                <div className="text-center py-4 text-[9px] text-muted-foreground">No {categoryFilter === "all" ? "" : categoryFilter + " "}repositories</div>
              ) : (
                filteredRepos.map((repo) => {
                  const isStale = new Date(repo.updated_at) < new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
                  const cat = getRepoCategory(repo);
                  const CatIcon = cat === "organization" ? Building2 : cat === "forked" ? GitFork : User;
                  const catColor = cat === "organization" ? "text-sky-400/80" : cat === "forked" ? "text-violet-400/80" : "text-emerald-400/70";
                  return (
                    <div key={repo.id} className="p-2 border border-white/[0.06] bg-white/[0.01] rounded flex flex-col justify-between gap-1 hover:border-white/15 transition-colors">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <CatIcon className={`w-3 h-3 shrink-0 ${catColor}`} />
                          <a href={repo.html_url} target="_blank" rel="noopener noreferrer" className="font-bold text-xs text-white hover:text-amber-400 flex items-center gap-1 min-w-0" title={repo.name}>
                            <span className="truncate">{repo.name}</span>
                            <ExternalLink className="w-3 h-3 opacity-40 shrink-0" />
                          </a>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {repo.open_issues_count > 0 && (
                            <Badge variant="outline" className="text-[7px] uppercase bg-red-400/10 text-red-400 border-red-400/20 px-1 py-0 h-4 rounded font-medium">
                              {repo.open_issues_count} Iss
                            </Badge>
                          )}
                          <Badge variant="outline" className={`text-[7px] uppercase px-1 py-0 h-4 rounded font-medium ${isStale ? 'bg-white/5 text-white/40 border border-white/10' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                            {isStale ? 'stale' : 'active'}
                          </Badge>
                        </div>
                      </div>
                      {repo.description && (
                         <p className="text-[10px] text-muted-foreground line-clamp-1">{repo.description}</p>
                      )}
                      <div className="flex items-center justify-between mt-1 text-[9px] text-muted-foreground opacity-80 font-mono gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          {cat === "organization" && repo.owner && (
                            <span className="px-1 py-0 rounded bg-sky-500/10 border border-sky-500/20 text-sky-300/80 text-[7px] font-mono shrink-0 truncate max-w-[95px]">
                              {repo.owner}
                            </span>
                          )}
                          {repo.hasUserCommits && (
                            <span className="px-1 py-0 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[7px] uppercase font-bold shrink-0">
                              mine
                            </span>
                          )}
                          {repo.language && <span>{repo.language}</span>}
                          <span className="flex items-center gap-0.5">
                            <Star className="w-2.5 h-2.5" />
                            {repo.stargazers_count}
                          </span>
                        </div>
                        <span className="shrink-0">{getRelativeTime(repo.updated_at)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </div>
      </div>

      {/* Interactive PRs & Issues Viewer Dialog */}
      <Dialog open={ossModalTab !== null} onOpenChange={(open) => !open && setOssModalTab(null)}>
        <DialogContent className="bg-[#0f0f11] border border-white/10 text-white max-w-lg rounded-xl shadow-2xl p-4">
          <DialogHeader className="space-y-2 pb-2 border-b border-white/[0.06]">
            <DialogTitle className="text-sm font-semibold tracking-wider uppercase text-white flex items-center gap-2">
              <GitPullRequest className="w-4 h-4 text-violet-400" />
              <span>Contributions — {username}</span>
            </DialogTitle>
            <div className="flex items-center gap-1 bg-black/40 p-0.5 rounded-lg border border-white/5">
              {([
                { key: "openPrs" as const, label: "Open PRs", count: stats?.openPrs ?? ossItems.openPrs.length, icon: GitPullRequest, active: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
                { key: "mergedPrs" as const, label: "Merged PRs", count: stats?.mergedPrs ?? ossItems.mergedPrs.length, icon: GitMerge, active: "bg-violet-500/15 text-violet-300 border-violet-500/30" },
                { key: "openIssues" as const, label: "Open Issues", count: stats?.openIssues ?? ossItems.openIssues.length, icon: CircleDot, active: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
              ]).map((t) => {
                const TIcon = t.icon;
                const active = ossModalTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setOssModalTab(t.key)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-1 px-2 rounded-md text-[10px] font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                      active ? t.active : "border-transparent text-white/50 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <TIcon className="w-3 h-3 shrink-0" />
                    <span>{t.label}</span>
                    <span className="font-mono text-[9px] opacity-80">{t.count}</span>
                  </button>
                );
              })}
            </div>
          </DialogHeader>

          <div
            className="max-h-80 overflow-y-auto space-y-1.5 pr-1 mt-2"
            style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.08) transparent' }}
          >
            {ossModalTab && ossItems[ossModalTab].length === 0 ? (
              <div className="text-center py-8 text-xs text-white/40">
                No items found in this category.
              </div>
            ) : (
              ossModalTab &&
              ossItems[ossModalTab].map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block p-2.5 rounded-lg border border-white/[0.06] bg-white/[0.015] hover:bg-white/[0.04] hover:border-white/15 transition-all group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-white group-hover:text-amber-300 transition-colors line-clamp-2">
                      {item.title}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 text-white/30 group-hover:text-white shrink-0 mt-0.5" />
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[10px] font-mono text-white/45">
                    <span className="truncate">{item.repo}</span>
                    <span className="shrink-0">{getRelativeTime(item.date)}</span>
                  </div>
                </a>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
