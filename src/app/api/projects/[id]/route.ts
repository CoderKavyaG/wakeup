import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { isBlockedIpOrHostname, safePublicFetchText } from "@/lib/publicUrlGuard";

export const dynamic = "force-dynamic";

// ── OG metadata fetcher (SSRF-safe, bounded, no redirects) ──
async function fetchOGImage(url: string): Promise<string | null> {
  try {
    const res = await safePublicFetchText(url, {
      timeoutMs: 6000,
      maxBytes: 256 * 1024,
      userAgent: "Wakeup/1.0",
    });
    if (!res) return null;
    const html = res.body;
    const rawOg =
      html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1] ||
      html.match(/<meta\s+content="([^"]+)"\s+property="og:image"/i)?.[1];
    if (!rawOg) return null;
    const resolved = new URL(rawOg.trim(), url);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    if (isBlockedIpOrHostname(resolved.hostname)) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function getFaviconUrl(urlString: string): string | null {
  try {
    let cleanUrl = urlString.trim();
    if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
      cleanUrl = "https://" + cleanUrl;
    }
    const url = new URL(cleanUrl);
    return `https://icons.duckduckgo.com/ip3/${url.hostname}.ico`;
  } catch {
    return null;
  }
}


export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;
    const { id } = await params;

    const body = await request.json();
    const { 
      phase, 
      name, 
      description, 
      status, 
      coverImageUrl, 
      ogImageUrl, 
      faviconUrl,
      role,
      goals,
      summary,
      architectureNotes,
      techStack,
      tags,
      vercelProjectId,
      liveUrl,
      workspace,
      type,
      priority,
      pinned,
      confidenceLevel,
      effortEstimate,
      potentialImpact,
      stage,
      githubUrl,
      folderPath
    } = body;

    // Verify ownership
    const project = await prisma.project.findUnique({
      where: { id },
    });
    if (!project || project.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const updatedProject = await prisma.project.update({
      where: { id },
      data: {
        ...(phase !== undefined && { phase }),
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(status !== undefined && { status }),
        ...(coverImageUrl !== undefined && { coverImageUrl }),
        ...(ogImageUrl !== undefined && { ogImageUrl }),
        ...(faviconUrl !== undefined && { faviconUrl }),
        ...(role !== undefined && { role }),
        ...(goals !== undefined && { goals }),
        ...(summary !== undefined && { summary }),
        ...(architectureNotes !== undefined && { architectureNotes }),
        ...(techStack !== undefined && { techStack }),
        ...(tags !== undefined && { tags }),
        ...(vercelProjectId !== undefined && { vercelProjectId }),
        ...(liveUrl !== undefined && { liveUrl }),
        ...(workspace !== undefined && { workspace }),
        ...(type !== undefined && { type }),
        ...(priority !== undefined && { priority }),
        ...(pinned !== undefined && { pinned }),
        ...(confidenceLevel !== undefined && { confidenceLevel }),
        ...(effortEstimate !== undefined && { effortEstimate }),
        ...(potentialImpact !== undefined && { potentialImpact }),
        ...(stage !== undefined && { stage }),
        ...(githubUrl !== undefined && { githubUrl }),
        ...(folderPath !== undefined && { folderPath }),
      },
    });

    // Auto-fetch OG image if liveUrl is set and ogImageUrl is still empty
    if (updatedProject.liveUrl && !updatedProject.ogImageUrl) {
      const fetchedOg = await fetchOGImage(updatedProject.liveUrl);
      if (fetchedOg) {
        const final = await prisma.project.update({
          where: { id },
          data: { ogImageUrl: fetchedOg },
        });
        return NextResponse.json(final);
      }
    }

    return NextResponse.json(updatedProject);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "An error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
