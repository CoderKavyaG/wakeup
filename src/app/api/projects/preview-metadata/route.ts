import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { prisma } from "@/lib/prisma";
import { decrypt } from "@/lib/encryption";
import { fetchGitHubRepoMetadata, fetchWebsiteMetadata } from "@/lib/projectEnrichment";

export async function POST(request: Request) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const { githubUrl, liveUrl } = await request.json().catch(() => ({}));
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { githubToken: true },
  });
  const githubToken = user?.githubToken ? decrypt(user.githubToken) : null;

  const [github, website] = await Promise.all([
    typeof githubUrl === "string" && githubUrl.trim()
      ? fetchGitHubRepoMetadata(githubUrl.trim(), githubToken)
      : Promise.resolve(null),
    typeof liveUrl === "string" && liveUrl.trim()
      ? fetchWebsiteMetadata(liveUrl.trim())
      : Promise.resolve(null),
  ]);

  const suggestedName =
    github?.fullName?.split("/")[1] ||
    website?.title?.split(/[-|–—:]/)[0]?.trim() ||
    "";

  const suggestedDescription = website?.description || github?.description || "";
  const suggestedLiveUrl =
    website?.url ||
    (github?.homepage && github.homepage.startsWith("http") ? github.homepage : "") ||
    "";

  return NextResponse.json({
    suggestedName,
    suggestedDescription,
    suggestedLiveUrl,
    techStack: github?.languages || [],
    topics: github?.topics || [],
    faviconUrl: website?.faviconUrl || null,
    ogImageUrl: website?.ogImageUrl || null,
    previewImageUrl: website?.previewImageUrl || null,
    github,
    website,
  });
}
