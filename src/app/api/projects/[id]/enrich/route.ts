import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import {
  fetchGitHubRepoMetadata,
  fetchVercelProjectMetadata,
  fetchWebsiteMetadata,
} from "@/lib/projectEnrichment";

export const dynamic = "force-dynamic";

async function gatherEnrichment(projectId: string, userId: string, skipScreenshot = false) {
  const [project, user] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { githubToken: true, vercelToken: true },
    }),
  ]);

  if (!project || project.userId !== userId) {
    return null;
  }

  const githubToken = user?.githubToken ? decrypt(user.githubToken) : null;
  const vercelToken = user?.vercelToken ? decrypt(user.vercelToken) : null;

  const [github, vercel, website] = await Promise.all([
    project.githubUrl ? fetchGitHubRepoMetadata(project.githubUrl, githubToken) : Promise.resolve(null),
    project.vercelProjectId && vercelToken
      ? fetchVercelProjectMetadata(project.vercelProjectId, vercelToken)
      : Promise.resolve(null),
    project.liveUrl ? fetchWebsiteMetadata(project.liveUrl, { skipScreenshot }) : Promise.resolve(null),
  ]);

  return { project, github, vercel, website, hasVercelToken: Boolean(user?.vercelToken) };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const { id } = await context.params;
  const result = await gatherEnrichment(id, session.user.id, true);
  if (!result) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  return NextResponse.json({
    github: result.github,
    vercel: result.vercel,
    website: result.website,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const force = Boolean(body?.force);

  const result = await gatherEnrichment(id, session.user.id);
  if (!result) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const { project, github, vercel, website, hasVercelToken } = result;
  const mergedTech = Array.from(
    new Set([
      ...(project.techStack || []),
      ...(github?.languages || []),
      ...(vercel?.framework ? [vercel.framework] : []),
    ])
  ).slice(0, 12);

  const resolvedLiveUrl =
    project.liveUrl ||
    website?.url ||
    vercel?.productionDomain ||
    (github?.homepage && github.homepage.startsWith("http") ? github.homepage : null) ||
    undefined;

  const autoDescription = website?.description || github?.description || "";
  const shouldUpdateDescription = force || !project.description?.trim();
  const staleOg =
    project.ogImageUrl?.includes("icons.duckduckgo.com") ||
    project.ogImageUrl?.includes("google.com/s2/favicons");

  const updated = await prisma.project.update({
    where: { id: project.id },
    data: {
      ...(shouldUpdateDescription && autoDescription ? { description: autoDescription } : {}),
      ...(resolvedLiveUrl && !project.liveUrl ? { liveUrl: resolvedLiveUrl } : {}),
      ...(website?.faviconUrl ? { faviconUrl: website.faviconUrl } : {}),
      ...(website?.ogImageUrl
        ? { ogImageUrl: website.ogImageUrl }
        : staleOg
        ? { ogImageUrl: null }
        : {}),
      ...(website?.previewImageUrl && (force || !project.coverImageUrl)
        ? { coverImageUrl: website.previewImageUrl }
        : {}),
      ...(mergedTech.length > 0 ? { techStack: mergedTech } : {}),
      ...(vercel ? { deploymentInfo: JSON.stringify(vercel) } : {}),
      lastSyncedAt: new Date(),
    },
  });

  const syncReport = {
    github: !project.githubUrl
      ? { status: "skipped", detail: "No GitHub URL" }
      : github
      ? { status: "synced", detail: `${github.fullName} (${github.recentCommits.length} commits)` }
      : { status: "unavailable", detail: "Repo inaccessible or rate-limited" },
    website: !project.liveUrl
      ? { status: "skipped", detail: "No live URL" }
      : website?.title || website?.description || website?.faviconUrl
      ? { status: "synced", detail: website.domain }
      : { status: "unavailable", detail: "Site metadata unreachable" },
    vercel: !project.vercelProjectId
      ? { status: "skipped", detail: "Not linked to Vercel" }
      : !hasVercelToken
      ? { status: "unavailable", detail: "Vercel token not configured" }
      : vercel
      ? { status: "synced", detail: `${vercel.name} (${vercel.recentDeployments.length} deploys)` }
      : { status: "unavailable", detail: "Vercel project unreachable" },
    images: website?.ogImageUrl
      ? { status: "synced", detail: "Open Graph preview" }
      : website?.previewImageUrl
      ? { status: "fallback", detail: "Live screenshot fallback" }
      : project.coverImageUrl
      ? { status: "synced", detail: "Existing cover image" }
      : { status: "unavailable", detail: "Branded metadata card" },
  };

  return NextResponse.json({
    project: updated,
    github,
    vercel,
    website,
    syncReport,
  });
}
