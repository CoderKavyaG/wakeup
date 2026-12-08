import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import {
  buildCampaignUrl,
  CAMPAIGN_PRESETS,
} from "@/lib/analytics/attribution";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const links = await prisma.campaignLink.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json(
    { links, presets: CAMPAIGN_PRESETS },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function POST(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = (await request.json().catch(() => null)) as {
    name?: unknown;
    destinationUrl?: unknown;
    utmSource?: unknown;
    utmMedium?: unknown;
    utmCampaign?: unknown;
    utmContent?: unknown;
    utmTerm?: unknown;
    refCode?: unknown;
    notes?: unknown;
  } | null;

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const destinationUrl =
    typeof body.destinationUrl === "string" ? body.destinationUrl.trim() : "";
  const utmSource =
    typeof body.utmSource === "string" ? body.utmSource.trim().slice(0, 80) : "";
  const utmMedium =
    typeof body.utmMedium === "string" ? body.utmMedium.trim().slice(0, 80) : "";
  const utmCampaign =
    typeof body.utmCampaign === "string"
      ? body.utmCampaign.trim().slice(0, 120)
      : "";
  const utmContent =
    typeof body.utmContent === "string"
      ? body.utmContent.trim().slice(0, 120) || undefined
      : undefined;
  const utmTerm =
    typeof body.utmTerm === "string"
      ? body.utmTerm.trim().slice(0, 120) || undefined
      : undefined;
  const refCode =
    typeof body.refCode === "string"
      ? body.refCode.trim().slice(0, 64) || undefined
      : undefined;
  const notes =
    typeof body.notes === "string"
      ? body.notes.trim().slice(0, 400) || null
      : null;

  if (!name || !utmSource || !utmMedium || !utmCampaign) {
    return NextResponse.json(
      { error: "Name, utm_source, utm_medium, and utm_campaign are required." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const built = buildCampaignUrl({
    destinationUrl,
    source: utmSource,
    medium: utmMedium,
    campaign: utmCampaign,
    content: utmContent,
    term: utmTerm,
    refCode,
  });

  if (!built.ok) {
    return NextResponse.json(
      { error: built.error },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const link = await prisma.$transaction(async (tx) => {
    const created = await tx.campaignLink.create({
      data: {
        label: name,
        destinationUrl: built.normalizedDestination,
        source: utmSource,
        medium: utmMedium,
        campaign: utmCampaign,
        content: utmContent || null,
        term: utmTerm || null,
        refCode: refCode || null,
        generatedUrl: built.url,
        createdByUserId: gate.userId,
      },
    });

    await tx.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: "CAMPAIGN_LINK_CREATED",
        targetType: "CampaignLink",
        targetId: created.id,
        summary: `Created tracked campaign link "${name}" (${utmSource}/${utmCampaign})`,
      },
    });

    return created;
  });

  return NextResponse.json(
    { ok: true, link },
    { status: 201, headers: { "Cache-Control": "no-store, private" } }
  );
}
