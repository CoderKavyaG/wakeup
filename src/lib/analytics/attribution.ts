export type NormalizedSource =
  | "linkedin"
  | "x"
  | "reddit"
  | "github"
  | "producthunt"
  | "hackernews"
  | "youtube"
  | "instagram"
  | "google"
  | "bing"
  | "newsletter"
  | "direct"
  | "referral"
  | "other";

export type AcquisitionChannel =
  | "organic_social"
  | "paid_social"
  | "organic_search"
  | "paid_search"
  | "email_newsletter"
  | "referral"
  | "direct"
  | "campaign"
  | "unknown";

export interface ParsedAttribution {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  refCode: string | null;
  referrerHost: string | null;
  landingPath: string;
  normalizedSource: NormalizedSource;
  channel: AcquisitionChannel;
  isMeaningfulCampaignOrExternal: boolean;
}

export interface VisitorTouchSnapshot {
  firstTouchSource: string | null;
  firstTouchMedium: string | null;
  firstTouchCampaign: string | null;
  firstTouchContent: string | null;
  firstTouchTerm: string | null;
  firstTouchRef: string | null;
  firstTouchChannel: string | null;
  firstReferrerHost: string | null;
  firstLandingPath: string | null;
  lastTouchSource: string | null;
  lastTouchMedium: string | null;
  lastTouchCampaign: string | null;
  lastTouchContent: string | null;
  lastTouchTerm: string | null;
  lastTouchRef: string | null;
  lastTouchChannel: string | null;
  lastReferrerHost: string | null;
  lastLandingPath: string | null;
}

const INTERNAL_HOSTS = new Set([
  "wakeup.kavi.live",
  "www.wakeup.kavi.live",
  "wakeup.local",
  "localhost",
  "127.0.0.1",
]);

function cleanParam(val: unknown, maxLen = 120): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  // Strip control characters and potential email/token patterns
  const safe = trimmed.replace(/[\x00-\x1f\x7f]/g, "").slice(0, maxLen);
  if (!safe || /@/.test(safe)) return null;
  return safe;
}

export function extractExternalReferrerHost(
  rawReferrer: unknown,
  currentOriginHost?: string | null
): string | null {
  if (typeof rawReferrer !== "string" || !rawReferrer.trim()) return null;
  try {
    const parsed = new URL(rawReferrer.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host) return null;
    if (INTERNAL_HOSTS.has(host)) return null;
    if (currentOriginHost) {
      const normalizedCurrent = currentOriginHost
        .toLowerCase()
        .replace(/^www\./, "")
        .split(":")[0];
      if (host === normalizedCurrent) return null;
    }
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

export function normalizeSource(
  rawSource: string | null,
  referrerHost: string | null,
  hasCampaignOrRef = false
): NormalizedSource {
  const s = (rawSource || "").toLowerCase().trim();
  const ref = (referrerHost || "").toLowerCase().trim();

  const matchDomainOrToken = (val: string): NormalizedSource | null => {
    if (!val) return null;
    if (val === "linkedin" || val === "lnkd.in" || val.endsWith("linkedin.com")) {
      return "linkedin";
    }
    if (
      val === "x" ||
      val === "twitter" ||
      val === "t.co" ||
      val === "x.com" ||
      val.endsWith(".x.com") ||
      val === "twitter.com" ||
      val.endsWith(".twitter.com")
    ) {
      return "x";
    }
    if (val === "reddit" || val === "redd.it" || val.endsWith("reddit.com")) {
      return "reddit";
    }
    if (val === "github" || val === "gh" || val.endsWith("github.com") || val === "github.io") {
      return "github";
    }
    if (val === "producthunt" || val === "ph" || val.endsWith("producthunt.com")) {
      return "producthunt";
    }
    if (
      val === "hackernews" ||
      val === "hn" ||
      val === "news.ycombinator.com" ||
      val.endsWith("ycombinator.com")
    ) {
      return "hackernews";
    }
    if (val === "youtube" || val === "yt" || val === "youtu.be" || val.endsWith("youtube.com")) {
      return "youtube";
    }
    if (
      val === "instagram" ||
      val === "ig" ||
      val === "l.instagram.com" ||
      val.endsWith("instagram.com")
    ) {
      return "instagram";
    }
    if (val === "google" || val === "google.com" || val.includes(".google.")) {
      return "google";
    }
    if (val === "bing" || val.endsWith("bing.com")) {
      return "bing";
    }
    if (
      val === "newsletter" ||
      val === "email" ||
      val === "substack" ||
      val.endsWith("substack.com") ||
      val === "resend"
    ) {
      return "newsletter";
    }
    if (val === "direct") return "direct";
    if (val === "referral") return "referral";
    return null;
  };

  const fromSource = matchDomainOrToken(s);
  if (fromSource) return fromSource;
  if (s) return "other";

  const fromRef = matchDomainOrToken(ref);
  if (fromRef) return fromRef;
  if (ref) return "referral";
  if (hasCampaignOrRef) return "other";
  return "direct";
}

const SOCIAL_SOURCES = new Set<NormalizedSource>([
  "linkedin",
  "x",
  "reddit",
  "youtube",
  "instagram",
  "producthunt",
  "hackernews",
]);
const SEARCH_SOURCES = new Set<NormalizedSource>(["google", "bing"]);

export function classifyChannel(input: {
  normalizedSource: NormalizedSource;
  utmMedium: string | null;
  utmCampaign: string | null;
  refCode: string | null;
  referrerHost: string | null;
}): AcquisitionChannel {
  const med = (input.utmMedium || "").toLowerCase().trim();

  if (med === "email" || med === "newsletter" || input.normalizedSource === "newsletter") {
    return "email_newsletter";
  }
  if (med === "paid_social" || med === "paidsocial" || (SOCIAL_SOURCES.has(input.normalizedSource) && (med === "cpc" || med === "paid" || med === "ads"))) {
    return "paid_social";
  }
  if (med === "paid_search" || med === "ppc" || (SEARCH_SOURCES.has(input.normalizedSource) && (med === "cpc" || med === "paid"))) {
    return "paid_search";
  }
  if (med === "organic_social" || med === "social" || SOCIAL_SOURCES.has(input.normalizedSource)) {
    return "organic_social";
  }
  if (med === "organic_search" || med === "organic" || SEARCH_SOURCES.has(input.normalizedSource)) {
    return "organic_search";
  }
  if (input.utmCampaign || input.refCode || (med && med !== "direct" && med !== "none")) {
    if (med === "referral" || input.normalizedSource === "github") return "referral";
    return "campaign";
  }
  if (input.normalizedSource === "github" || input.normalizedSource === "referral" || input.referrerHost) {
    return "referral";
  }
  return "direct";
}

export function parseAttributionFromInput(input: {
  path: string;
  searchParams?: Record<string, string | null | undefined>;
  referrer?: string | null;
  currentOriginHost?: string | null;
}): ParsedAttribution {
  const queryIdx = (input.path || "").indexOf("?");
  const pathSp =
    queryIdx >= 0
      ? Object.fromEntries(new URLSearchParams(input.path.slice(queryIdx + 1)).entries())
      : {};
  const sp = { ...pathSp, ...(input.searchParams || {}) };
  const utmSource = cleanParam(sp.utm_source);
  const utmMedium = cleanParam(sp.utm_medium);
  const utmCampaign = cleanParam(sp.utm_campaign);
  const utmContent = cleanParam(sp.utm_content);
  const utmTerm = cleanParam(sp.utm_term);
  const refCode = cleanParam(sp.ref);
  const referrerHost = extractExternalReferrerHost(input.referrer, input.currentOriginHost);

  const hasCampaignOrRef = Boolean(utmSource || utmMedium || utmCampaign || utmContent || utmTerm || refCode);
  const normalizedSource = normalizeSource(utmSource, referrerHost, hasCampaignOrRef);
  const channel = classifyChannel({
    normalizedSource,
    utmMedium,
    utmCampaign,
    refCode,
    referrerHost,
  });

  const cleanPath = (input.path || "/").split("?")[0].split("#")[0] || "/";
  const landingPath = cleanPath.startsWith("/") ? cleanPath.slice(0, 200) : `/${cleanPath.slice(0, 199)}`;

  return {
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    utmTerm,
    refCode,
    referrerHost,
    landingPath,
    normalizedSource,
    channel,
    isMeaningfulCampaignOrExternal: Boolean(hasCampaignOrRef || referrerHost),
  };
}

/**
 * First-touch is preserved forever once set.
 * Last-touch is updated ONLY when a meaningful external referrer or campaign/UTM is present,
 * never overwritten by internal navigation or stripped direct returns.
 */
export function mergeVisitorTouch(
  existing: VisitorTouchSnapshot | null,
  incoming: ParsedAttribution
): VisitorTouchSnapshot {
  if (!existing) {
    return {
      firstTouchSource: incoming.normalizedSource,
      firstTouchMedium: incoming.utmMedium,
      firstTouchCampaign: incoming.utmCampaign,
      firstTouchContent: incoming.utmContent,
      firstTouchTerm: incoming.utmTerm,
      firstTouchRef: incoming.refCode,
      firstTouchChannel: incoming.channel,
      firstReferrerHost: incoming.referrerHost,
      firstLandingPath: incoming.landingPath,
      lastTouchSource: incoming.normalizedSource,
      lastTouchMedium: incoming.utmMedium,
      lastTouchCampaign: incoming.utmCampaign,
      lastTouchContent: incoming.utmContent,
      lastTouchTerm: incoming.utmTerm,
      lastTouchRef: incoming.refCode,
      lastTouchChannel: incoming.channel,
      lastReferrerHost: incoming.referrerHost,
      lastLandingPath: incoming.landingPath,
    };
  }

  const shouldUpdateLastTouch = incoming.isMeaningfulCampaignOrExternal;
  return {
    firstTouchSource: existing.firstTouchSource,
    firstTouchMedium: existing.firstTouchMedium,
    firstTouchCampaign: existing.firstTouchCampaign,
    firstTouchContent: existing.firstTouchContent,
    firstTouchTerm: existing.firstTouchTerm,
    firstTouchRef: existing.firstTouchRef,
    firstTouchChannel: existing.firstTouchChannel,
    firstReferrerHost: existing.firstReferrerHost,
    firstLandingPath: existing.firstLandingPath,
    lastTouchSource: shouldUpdateLastTouch ? incoming.normalizedSource : existing.lastTouchSource,
    lastTouchMedium: shouldUpdateLastTouch ? incoming.utmMedium : existing.lastTouchMedium,
    lastTouchCampaign: shouldUpdateLastTouch ? incoming.utmCampaign : existing.lastTouchCampaign,
    lastTouchContent: shouldUpdateLastTouch ? incoming.utmContent : existing.lastTouchContent,
    lastTouchTerm: shouldUpdateLastTouch ? incoming.utmTerm : existing.lastTouchTerm,
    lastTouchRef: shouldUpdateLastTouch ? incoming.refCode : existing.lastTouchRef,
    lastTouchChannel: shouldUpdateLastTouch ? incoming.channel : existing.lastTouchChannel,
    lastReferrerHost: shouldUpdateLastTouch ? incoming.referrerHost : existing.lastReferrerHost,
    lastLandingPath: shouldUpdateLastTouch ? incoming.landingPath : existing.lastLandingPath,
  };
}

export interface CampaignPreset {
  id: string;
  label: string;
  source: NormalizedSource | string;
  medium: string;
  defaultCampaign: string;
  contentPlaceholder: string;
}

export const CAMPAIGN_PRESETS: CampaignPreset[] = [
  {
    id: "linkedin",
    label: "LinkedIn Post",
    source: "linkedin",
    medium: "organic_social",
    defaultCampaign: "private_beta_launch",
    contentPlaceholder: "launch_post_01",
  },
  {
    id: "x",
    label: "X / Twitter Post",
    source: "x",
    medium: "organic_social",
    defaultCampaign: "private_beta_launch",
    contentPlaceholder: "x_launch_post_01",
  },
  {
    id: "reddit",
    label: "Reddit Post",
    source: "reddit",
    medium: "organic_social",
    defaultCampaign: "build_in_public",
    contentPlaceholder: "reddit_sideproject_01",
  },
  {
    id: "github",
    label: "GitHub README",
    source: "github",
    medium: "referral",
    defaultCampaign: "github_readme",
    contentPlaceholder: "repo_traffic",
  },
  {
    id: "producthunt",
    label: "Product Hunt",
    source: "producthunt",
    medium: "organic_social",
    defaultCampaign: "ph_launch",
    contentPlaceholder: "ph_listing",
  },
  {
    id: "hackernews",
    label: "Hacker News",
    source: "hackernews",
    medium: "organic_social",
    defaultCampaign: "show_hn",
    contentPlaceholder: "show_hn_01",
  },
  {
    id: "youtube",
    label: "YouTube",
    source: "youtube",
    medium: "organic_social",
    defaultCampaign: "demo_video",
    contentPlaceholder: "yt_walkthrough_01",
  },
  {
    id: "newsletter",
    label: "Newsletter / Email",
    source: "newsletter",
    medium: "email",
    defaultCampaign: "founder_dispatch",
    contentPlaceholder: "issue_01",
  },
];

export function buildCampaignUrl(
  input: {
    destinationUrl: string;
    source: string;
    medium: string;
    campaign: string;
    content?: string | null;
    term?: string | null;
    refCode?: string | null;
  },
  allowedOrigin = "https://wakeup.kavi.live"
): { ok: true; url: string; normalizedDestination: string } | { ok: false; error: string } {
  const rawDest = (input.destinationUrl || "").trim();
  if (!rawDest) {
    return { ok: false, error: "Destination URL is required." };
  }

  let base: URL;
  let allowed: URL;
  try {
    allowed = new URL(allowedOrigin);
    if (rawDest.startsWith("/") && !rawDest.startsWith("//") && !rawDest.startsWith("/\\")) {
      base = new URL(rawDest, allowed.origin);
    } else {
      base = new URL(rawDest);
    }
  } catch {
    return { ok: false, error: "Invalid destination URL." };
  }

  if (base.protocol !== "https:" && base.protocol !== "http:") {
    return { ok: false, error: "Destination URL must use HTTP or HTTPS." };
  }

  const allowedHosts = new Set([allowed.hostname.toLowerCase(), "wakeup.kavi.live", "localhost", "127.0.0.1"]);
  if (!allowedHosts.has(base.hostname.toLowerCase())) {
    return { ok: false, error: "Destination URL must point to Wakeup." };
  }

  const source = cleanParam(input.source, 64);
  const medium = cleanParam(input.medium, 64);
  const campaign = cleanParam(input.campaign, 80);
  if (!source || !medium || !campaign) {
    return { ok: false, error: "Source, medium, and campaign are required." };
  }

  base.searchParams.set("utm_source", source);
  base.searchParams.set("utm_medium", medium);
  base.searchParams.set("utm_campaign", campaign);

  const content = cleanParam(input.content, 80);
  const term = cleanParam(input.term, 80);
  const ref = cleanParam(input.refCode, 64);
  if (content) base.searchParams.set("utm_content", content);
  if (term) base.searchParams.set("utm_term", term);
  if (ref) base.searchParams.set("ref", ref);

  return {
    ok: true,
    url: base.toString(),
    normalizedDestination: `${base.origin}${base.pathname}`,
  };
}

export function detectDeviceBrowserOs(userAgent: string): {
  deviceType: "desktop" | "mobile" | "tablet";
  browser: string;
  os: string;
} {
  const ua = userAgent || "";
  const lower = ua.toLowerCase();

  let deviceType: "desktop" | "mobile" | "tablet" = "desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/.test(lower)) {
    deviceType = "tablet";
  } else if (/mobile|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/.test(lower)) {
    deviceType = "mobile";
  }

  let browser = "Other";
  if (lower.includes("edg/")) browser = "Edge";
  else if (lower.includes("opr/") || lower.includes("opera")) browser = "Opera";
  else if (lower.includes("chrome/") && !lower.includes("chromium")) browser = "Chrome";
  else if (lower.includes("firefox/")) browser = "Firefox";
  else if (lower.includes("safari/") && !lower.includes("chrome")) browser = "Safari";

  let os = "Other";
  if (lower.includes("windows")) os = "Windows";
  else if (lower.includes("iphone") || lower.includes("ipad")) os = "iOS";
  else if (lower.includes("android")) os = "Android";
  else if (lower.includes("mac os x") || lower.includes("macintosh")) os = "macOS";
  else if (lower.includes("linux")) os = "Linux";

  return { deviceType, browser, os };
}
