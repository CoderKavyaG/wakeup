import { resolvePublicHttpUrl } from "@/lib/publicUrlGuard";

export interface WebsiteMetadata {
  url: string;
  domain: string;
  title: string | null;
  description: string | null;
  faviconUrl: string | null;
  ogImageUrl: string | null;
  previewImageUrl: string | null;
}

export interface GitHubEnrichment {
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
  recentCommits: Array<{
    sha: string;
    message: string;
    date: string;
    author: string;
    url: string;
  }>;
}

export interface VercelEnrichment {
  projectId: string;
  name: string;
  framework: string | null;
  productionDomain: string | null;
  webAnalyticsEnabled: boolean;
  recentDeployments: Array<{
    uid: string;
    state: string;
    url: string | null;
    target: string | null;
    createdAt: number | null;
    branch: string | null;
    commitMessage: string | null;
  }>;
}

function resolveUrl(base: string, maybeRelative: string | null): string | null {
  if (!maybeRelative) return null;
  try {
    return new URL(maybeRelative, base).toString();
  } catch {
    return null;
  }
}

function extractMetaTag(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["']`, "i"),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function extractIconHref(html: string): string | null {
  const relPatterns = [
    /<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]+href=["']([^"']+)["']/i,
    /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i,
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["']/i,
  ];
  for (const re of relPatterns) {
    const match = html.match(re);
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

function isIconLikeImageUrl(url: string | null, faviconUrl?: string | null): boolean {
  if (!url) return true;
  const lower = url.toLowerCase();
  if (lower.includes("icons.duckduckgo.com")) return true;
  if (lower.includes("google.com/s2/favicons")) return true;
  if (lower.includes("thum.io")) return true;
  if (/\.ico(\?|$)/i.test(lower)) return true;
  if (faviconUrl && url.trim() === faviconUrl.trim()) return true;
  return false;
}

async function fetchMicrolinkScreenshot(targetUrl: string): Promise<string | null> {
  if (targetUrl.includes("localhost") || targetUrl.includes("127.0.0.1")) return null;
  try {
    const res = await fetch(
      `https://api.microlink.io/?url=${encodeURIComponent(targetUrl)}&screenshot=true&meta=false`,
      { signal: AbortSignal.timeout(6500) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const url = data?.data?.screenshot?.url;
    return typeof url === "string" && url.startsWith("http") ? url : null;
  } catch {
    return null;
  }
}

export async function fetchWebsiteMetadata(
  rawUrl: string,
  options?: { skipScreenshot?: boolean }
): Promise<WebsiteMetadata | null> {
  if (!rawUrl || !rawUrl.trim()) return null;
  let normalized = rawUrl.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  const parsed = await resolvePublicHttpUrl(normalized);
  if (!parsed) {
    return null;
  }

  const domain = parsed.hostname;
  const fallbackFavicon = domain.endsWith(".vercel.app")
    ? null
    : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        "User-Agent": "WakeupBot/2.0 (+https://github.com/CoderKavyaG/wakeup)",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "manual",
      signal: controller.signal,
    });

    if (!res.ok) {
      const screenshot = options?.skipScreenshot ? null : await fetchMicrolinkScreenshot(parsed.toString());
      return {
        url: parsed.toString(),
        domain,
        title: null,
        description: null,
        faviconUrl: fallbackFavicon,
        ogImageUrl: null,
        previewImageUrl: screenshot,
      };
    }

    const html = (await res.text()).slice(0, 120_000);
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title = titleMatch?.[1]?.trim() || extractMetaTag(html, "og:title");
    const description =
      extractMetaTag(html, "description") ||
      extractMetaTag(html, "og:description") ||
      extractMetaTag(html, "twitter:description");

    const rawIcon = extractIconHref(html);
    const resolvedIcon = resolveUrl(res.url || parsed.toString(), rawIcon) || fallbackFavicon;

    const rawOgImage =
      extractMetaTag(html, "og:image") ||
      extractMetaTag(html, "twitter:image") ||
      extractMetaTag(html, "twitter:image:src");
    const candidateOg = resolveUrl(res.url || parsed.toString(), rawOgImage);
    const ogImageUrl = isIconLikeImageUrl(candidateOg, resolvedIcon) ? null : candidateOg;
    const screenshot =
      ogImageUrl || options?.skipScreenshot
        ? null
        : await fetchMicrolinkScreenshot(res.url || parsed.toString());

    return {
      url: res.url || parsed.toString(),
      domain,
      title: title || null,
      description: description || null,
      faviconUrl: resolvedIcon,
      ogImageUrl,
      previewImageUrl: ogImageUrl || screenshot,
    };
  } catch {
    const screenshot = options?.skipScreenshot ? null : await fetchMicrolinkScreenshot(parsed.toString());
    return {
      url: parsed.toString(),
      domain,
      title: null,
      description: null,
      faviconUrl: fallbackFavicon,
      ogImageUrl: null,
      previewImageUrl: screenshot,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseGithubRepoSlug(githubUrl: string | null | undefined): string | null {
  if (!githubUrl) return null;
  const cleaned = githubUrl
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return `${parts[0]}/${parts[1]}`;
}

export async function fetchGitHubRepoMetadata(
  githubUrl: string,
  githubToken?: string | null
): Promise<GitHubEnrichment | null> {
  const slug = parseGithubRepoSlug(githubUrl);
  if (!slug) return null;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Wakeup-OS/2.0",
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  try {
    const [repoRes, langRes, commitsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${slug}`, { headers }),
      fetch(`https://api.github.com/repos/${slug}/languages`, { headers }),
      fetch(`https://api.github.com/repos/${slug}/commits?per_page=5`, { headers }),
    ]);

    if (!repoRes.ok) return null;
    const repo = await repoRes.json();
    const langsObj = langRes.ok ? await langRes.json() : {};
    const commitsArr = commitsRes.ok ? await commitsRes.json() : [];

    const languages = Object.keys(langsObj || {}).slice(0, 6);
    const recentCommits = Array.isArray(commitsArr)
      ? commitsArr.slice(0, 5).map((c: any) => ({
          sha: String(c.sha || "").slice(0, 7),
          message: String(c.commit?.message || "").split("\n")[0],
          date: c.commit?.author?.date || "",
          author: c.commit?.author?.name || c.author?.login || "",
          url: c.html_url || "",
        }))
      : [];

    return {
      fullName: repo.full_name || slug,
      description: repo.description || null,
      defaultBranch: repo.default_branch || "main",
      homepage: repo.homepage || null,
      visibility: repo.private ? "private" : "public",
      stars: Number(repo.stargazers_count || 0),
      forks: Number(repo.forks_count || 0),
      openIssues: Number(repo.open_issues_count || 0),
      topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 8) : [],
      languages,
      recentCommits,
    };
  } catch {
    return null;
  }
}

export async function fetchVercelProjectMetadata(
  vercelProjectId: string,
  vercelToken: string
): Promise<VercelEnrichment | null> {
  if (!vercelProjectId || !vercelToken || vercelToken.startsWith("mock_")) return null;
  const headers = { Authorization: `Bearer ${vercelToken}` };

  try {
    let projRes = await fetch(`https://api.vercel.com/v9/projects/${vercelProjectId}`, { headers });
    let teamQuery = "";

    if (!projRes.ok) {
      const teamsRes = await fetch("https://api.vercel.com/v2/teams", { headers });
      if (teamsRes.ok) {
        const teamsData = await teamsRes.json();
        for (const team of teamsData.teams || []) {
          const candidate = await fetch(
            `https://api.vercel.com/v9/projects/${vercelProjectId}?teamId=${team.id}`,
            { headers }
          );
          if (candidate.ok) {
            projRes = candidate;
            teamQuery = `&teamId=${team.id}`;
            break;
          }
        }
      }
    }

    if (!projRes.ok) return null;
    const proj = await projRes.json();

    const depRes = await fetch(
      `https://api.vercel.com/v6/deployments?limit=5&projectId=${vercelProjectId}${teamQuery}`,
      { headers }
    );
    const depData = depRes.ok ? await depRes.json() : { deployments: [] };

    const productionDomain =
      proj.targets?.production?.alias?.[0] ||
      proj.alias?.[0] ||
      depData.deployments?.[0]?.url ||
      null;

    return {
      projectId: proj.id || vercelProjectId,
      name: proj.name || "",
      framework: proj.framework || null,
      productionDomain: productionDomain
        ? productionDomain.startsWith("http")
          ? productionDomain
          : `https://${productionDomain}`
        : null,
      webAnalyticsEnabled: Boolean(proj.webAnalytics?.enabledAt),
      recentDeployments: (depData.deployments || []).slice(0, 5).map((d: any) => ({
        uid: d.uid,
        state: d.state,
        url: d.url ? (d.url.startsWith("http") ? d.url : `https://${d.url}`) : null,
        target: d.target || null,
        createdAt: d.created || d.createdAt || null,
        branch: d.meta?.githubCommitRef || null,
        commitMessage: d.meta?.githubCommitMessage || d.name || null,
      })),
    };
  } catch {
    return null;
  }
}
