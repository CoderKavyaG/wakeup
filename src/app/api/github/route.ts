import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { decrypt } from "@/lib/encryption";
import { checkRateLimit } from "@/lib/ratelimit";

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache TTL

export async function GET(request: Request) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;

    const { allowed } = checkRateLimit(`github:${userId}`, 10, 60_000);
    if (!allowed) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { githubToken: true, githubUsername: true }
    });

    const { searchParams } = new URL(request.url);
    const username = (searchParams.get("username") || user?.githubUsername || "").trim();

    if (!username) {
      return NextResponse.json({ error: "GitHub username not configured" }, { status: 400 });
    }
    
    // Validate GitHub username pattern to prevent injection
    if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(username)) {
      return NextResponse.json({ error: "Invalid GitHub username format" }, { status: 400 });
    }
    
    let token = user?.githubToken ? decrypt(user.githubToken) : null;
    let tokenStatus: "valid" | "expired" | "not_configured" = token ? "valid" : "not_configured";
    
    // 1. Check cache first
    const cacheId = `github-cache-${username}-${userId}`;
    const existingCache = await prisma.githubCache.findUnique({
      where: { id: cacheId },
    });

    if (existingCache) {
      const cacheAge = Date.now() - new Date(existingCache.updatedAt).getTime();
      const cachedData = existingCache.data as {
        profile?: { avatarUrl?: unknown };
        repos?: Array<{ fork?: unknown; ownerType?: unknown }>;
        stats?: { openPrs?: unknown };
      } | null;
      const hasIdentityMetadata =
        !cachedData?.repos?.length ||
        (typeof cachedData.repos[0].fork === "boolean" && typeof cachedData.repos[0].ownerType === "string");
      const hasProfileAndOss =
        Boolean(cachedData?.profile?.avatarUrl) &&
        typeof cachedData?.stats?.openPrs === "number" &&
        typeof (cachedData?.stats as any)?.longestStreak === "number" &&
        Array.isArray((cachedData as any)?.ossItems?.openPrs);
      // If within TTL and includes identity + profile/OSS metadata, return fresh cache
      if (cacheAge < CACHE_TTL_MS && hasIdentityMetadata && hasProfileAndOss) {
        return NextResponse.json({
          ...(existingCache.data as object),
          tokenStatus: token ? "valid" : "not_configured"
        });
      }
    }

    let headers: HeadersInit = {
      "Accept": "application/vnd.github.v3+json",
      "User-Agent": "Wakeup-OS"
    };
    if (token) {
      headers["Authorization"] = `bearer ${token}`;
    }

    // 2. Fetch Repositories
    // If token is invalid/expired (401), we automatically fallback to public repos and flag tokenStatus="expired"
    let reposData: any[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore && page <= 5) {
      let url = token 
        ? `https://api.github.com/user/repos?sort=pushed&per_page=100&page=${page}`
        : `https://api.github.com/users/${username}/repos?sort=pushed&per_page=100&page=${page}`;

      let reposRes = await fetch(url, {
        headers,
        next: { revalidate: 60 }
      });
      
      // If token expired / rejected (401 / 403), fallback immediately to public endpoints!
      if (token && (reposRes.status === 401 || reposRes.status === 403)) {
        console.warn(`[GitHub API] Token for user ${username} returned ${reposRes.status}. Falling back to public API.`);
        token = null;
        tokenStatus = "expired";
        headers = {
          "Accept": "application/vnd.github.v3+json",
          "User-Agent": "Wakeup-OS"
        };
        page = 1;
        reposData = [];
        url = `https://api.github.com/users/${username}/repos?sort=pushed&per_page=100&page=1`;
        reposRes = await fetch(url, { headers });
      }

      if (!reposRes.ok) {
        if (reposData.length > 0) {
          break;
        }
        if (existingCache) {
          return NextResponse.json({
            ...(existingCache.data as object),
            tokenStatus,
            warning: "GitHub rate limit or connection issue. Showing cached data."
          });
        }
        throw new Error(`GitHub API returned status ${reposRes.status}`);
      }

      const pageData = await reposRes.json();
      if (!Array.isArray(pageData) || pageData.length === 0) {
        hasMore = false;
      } else {
        reposData = [...reposData, ...pageData];
        if (pageData.length < 100) {
          hasMore = false;
        } else {
          page++;
        }
      }
    }

    // 3. Process Repositories (de-duplicate just in case)
    const seenIds = new Set();
    let processedRepos = (reposData as any[])
      .filter((r: any) => {
        if (seenIds.has(r.id)) return false;
        seenIds.add(r.id);
        return true;
      })
      .map((r: any) => ({
        id: r.id,
        name: r.name,
        owner: r.owner?.login || username,
        ownerType: r.owner?.type === "Organization" ? "Organization" : "User",
        fork: Boolean(r.fork),
        description: r.description || null,
        html_url: r.html_url,
        updated_at: r.pushed_at || r.updated_at,
        stargazers_count: r.stargazers_count,
        forks_count: r.forks,
        language: r.language || null,
        open_issues_count: r.open_issues_count || 0,
        last_commit_message: null
      }));

    // Only enrich top 15 most recently updated repos to avoid rate limits
    processedRepos = processedRepos.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    
    for (let i = 0; i < Math.min(15, processedRepos.length); i++) {
      const r = processedRepos[i];
      try {
        // Fetch last commit using repository owner
        const commitRes = await fetch(`https://api.github.com/repos/${r.owner}/${r.name}/commits?per_page=1`, { headers });
        if (commitRes.ok) {
          const commitsData = await commitRes.json();
          if (commitsData && commitsData.length > 0) {
            r.last_commit_message = commitsData[0].commit?.message?.split('\n')[0] || null;
          }
        }
        
        // Fetch accurate issues count (excluding PRs) using Search API
        const issueRes = await fetch(`https://api.github.com/search/issues?q=repo:${r.owner}/${r.name}+type:issue+state:open&per_page=1`, { headers });
        if (issueRes.ok) {
          const issueData = await issueRes.json();
          r.open_issues_count = issueData.total_count !== undefined ? issueData.total_count : r.open_issues_count;
        }
      } catch (err) {
        console.error(`Failed to enrich repo ${r.name}`, err);
      }
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const activeRepos = processedRepos.filter(r => new Date(r.updated_at) >= thirtyDaysAgo);
    const staleRepos = processedRepos.filter(r => new Date(r.updated_at) < thirtyDaysAgo);

    // Language Breakdown
    const langCounts: Record<string, number> = {};
    let totalLangs = 0;
    processedRepos.forEach(r => {
      if (r.language) {
        langCounts[r.language] = (langCounts[r.language] || 0) + 1;
        totalLangs++;
      }
    });

    const languageBreakdown = Object.entries(langCounts).map(([lang, count]) => ({
      language: lang,
      count,
      percentage: totalLangs > 0 ? Math.round((count / totalLangs) * 100) : 0
    })).sort((a, b) => b.percentage - a.percentage);

    // 4. GraphQL Query for Profile, Contributions Calendar & Open Source PR/Issue Lists
    const graphQuery = `
      query($login: String!) {
        user(login: $login) {
          login
          name
          avatarUrl
          openPrs: pullRequests(first: 15, states: OPEN, orderBy: {field: UPDATED_AT, direction: DESC}) {
            totalCount
            nodes {
              id
              title
              url
              createdAt
              updatedAt
              state
              repository {
                nameWithOwner
              }
            }
          }
          mergedPrs: pullRequests(first: 15, states: MERGED, orderBy: {field: UPDATED_AT, direction: DESC}) {
            totalCount
            nodes {
              id
              title
              url
              createdAt
              mergedAt
              state
              repository {
                nameWithOwner
              }
            }
          }
          closedPrs: pullRequests(states: CLOSED) {
            totalCount
          }
          openIssues: issues(first: 15, states: OPEN, orderBy: {field: UPDATED_AT, direction: DESC}) {
            totalCount
            nodes {
              id
              title
              url
              createdAt
              updatedAt
              state
              repository {
                nameWithOwner
              }
            }
          }
          closedIssues: issues(states: CLOSED) {
            totalCount
          }
          contributionsCollection {
            totalCommitContributions
            totalPullRequestContributions
            totalIssueContributions
            totalPullRequestReviewContributions
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  contributionCount
                  date
                }
              }
            }
          }
        }
      }
    `;

    const graphRes = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers,
      body: JSON.stringify({ query: graphQuery, variables: { login: username } })
    });

    let currentStreak = 0;
    let longestStreak = 0;
    let todayContributions = 0;
    let totalContributions = 0;
    let profile: { login: string; name: string | null; avatarUrl: string | null } = {
      login: username,
      name: null,
      avatarUrl: null,
    };
    let openPrs = 0;
    let mergedPrs = 0;
    let closedPrs = 0;
    let openIssues = 0;
    let closedIssues = 0;
    let prReviews = 0;
    let ossItems: {
      openPrs: Array<{ id: string; title: string; url: string; repo: string; date: string; state: string }>;
      mergedPrs: Array<{ id: string; title: string; url: string; repo: string; date: string; state: string }>;
      openIssues: Array<{ id: string; title: string; url: string; repo: string; date: string; state: string }>;
    } = {
      openPrs: [],
      mergedPrs: [],
      openIssues: [],
    };

    if (graphRes.ok) {
      const graphData = await graphRes.json();
      const gUser = graphData?.data?.user;
      if (gUser) {
        profile = {
          login: gUser.login || username,
          name: gUser.name || null,
          avatarUrl: gUser.avatarUrl || null,
        };
        openPrs = gUser.openPrs?.totalCount || 0;
        mergedPrs = gUser.mergedPrs?.totalCount || 0;
        closedPrs = gUser.closedPrs?.totalCount || 0;
        openIssues = gUser.openIssues?.totalCount || 0;
        closedIssues = gUser.closedIssues?.totalCount || 0;
        prReviews = gUser.contributionsCollection?.totalPullRequestReviewContributions || 0;

        ossItems = {
          openPrs: (gUser.openPrs?.nodes || []).map((n: any) => ({
            id: n.id,
            title: n.title,
            url: n.url,
            repo: n.repository?.nameWithOwner || "",
            date: n.updatedAt || n.createdAt,
            state: "OPEN",
          })),
          mergedPrs: (gUser.mergedPrs?.nodes || []).map((n: any) => ({
            id: n.id,
            title: n.title,
            url: n.url,
            repo: n.repository?.nameWithOwner || "",
            date: n.mergedAt || n.createdAt,
            state: "MERGED",
          })),
          openIssues: (gUser.openIssues?.nodes || []).map((n: any) => ({
            id: n.id,
            title: n.title,
            url: n.url,
            repo: n.repository?.nameWithOwner || "",
            date: n.updatedAt || n.createdAt,
            state: "OPEN",
          })),
        };
      }
      const calendar = gUser?.contributionsCollection?.contributionCalendar;
      if (calendar) {
        totalContributions = calendar.totalContributions || 0;
        
        // Flatten days
        const allDays = calendar.weeks.flatMap((w: any) => w.contributionDays);
        allDays.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
        
        const todayStr = new Date().toISOString().split("T")[0];
        const yesterdayStr = new Date(Date.now() - 24 * 3600 * 1000).toISOString().split("T")[0];

        const todayEntry = allDays.find((d: any) => d.date === todayStr);
        todayContributions = todayEntry?.contributionCount || 0;

        // Compute longest streak across the entire year
        let running = 0;
        for (let i = allDays.length - 1; i >= 0; i--) {
          if (allDays[i].contributionCount > 0) {
            running++;
            if (running > longestStreak) longestStreak = running;
          } else {
            running = 0;
          }
        }

        // Find today or yesterday to start current streak logic
        const startDayIndex = allDays.findIndex((d: any) => d.date === todayStr || d.date === yesterdayStr);
        
        if (startDayIndex !== -1) {
          let startIndex = startDayIndex;
          if (allDays[startIndex].date === todayStr && allDays[startIndex].contributionCount === 0) {
            startIndex = startIndex + 1; // Check yesterday
          }

          if (allDays[startIndex] && allDays[startIndex].contributionCount > 0) {
            for (let i = startIndex; i < allDays.length; i++) {
              if (allDays[i].contributionCount > 0) {
                currentStreak++;
              } else {
                break;
              }
            }
          }
        }
      }
    } else {
      // Fallback to public user profile endpoint when GraphQL is unavailable
      try {
        const userRes = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, { headers });
        if (userRes.ok) {
          const userData = await userRes.json();
          profile = {
            login: userData.login || username,
            name: userData.name || null,
            avatarUrl: userData.avatar_url || null,
          };
        }
      } catch {
        // ignore fallback failure
      }
    }

    // 5. Fetch Parallel Commits authored ONLY by the user across active repos (Cap to 20 to avoid rate limits)
    const userReposWithCommits = new Set<number>();
    const commitPromises = activeRepos.slice(0, 20).map(async (repo) => {
      try {
        const cRes = await fetch(
          `https://api.github.com/repos/${repo.owner}/${repo.name}/commits?author=${encodeURIComponent(username)}&per_page=3`,
          { headers }
        );
        if (cRes.ok) {
          const cData = await cRes.json();
          if (Array.isArray(cData) && cData.length > 0) {
            userReposWithCommits.add(repo.id);
            const isOrg = repo.ownerType === "Organization" || repo.owner.toLowerCase() !== username.toLowerCase();
            const category = isOrg ? "organization" : repo.fork ? "forked" : "personal";
            return cData.map((c: any) => ({
              sha: c.sha.substring(0, 7),
              repoName: repo.name,
              repoOwner: repo.owner,
              category,
              message: c.commit.message,
              date: c.commit.committer.date,
              url: c.html_url
            }));
          }
        }
      } catch (e) {
        // ignore individual repo failure
      }
      return [];
    });

    const commitResults = await Promise.all(commitPromises);
    const commits = commitResults
      .flat()
      .filter(Boolean)
      .sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 30);

    processedRepos = processedRepos.map((r) => ({
      ...r,
      hasUserCommits: userReposWithCommits.has(r.id),
    }));

    const payload = {
      username,
      profile,
      tokenStatus,
      repos: processedRepos,
      commits,
      ossItems,
      stats: {
        totalRepos: processedRepos.length,
        activeReposCount: activeRepos.length,
        staleReposCount: staleRepos.length,
        currentStreak,
        longestStreak,
        todayContributions,
        totalContributions,
        openPrs,
        mergedPrs,
        closedPrs,
        openIssues,
        closedIssues,
        prReviews,
        languageBreakdown
      },
      updatedAt: new Date().toISOString()
    };

    // 6. Save/upsert to PostgreSQL cache
    await prisma.githubCache.upsert({
      where: { id: cacheId },
      update: {
        data: payload,
      },
      create: {
        id: cacheId,
        data: payload,
        userId,
      },
    });

    return NextResponse.json(payload);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An error occurred';
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
