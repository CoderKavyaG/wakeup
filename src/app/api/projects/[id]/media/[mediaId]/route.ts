import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { isInternalMediaUrl, resolveMediaStorageAdapter } from "@/lib/mediaStorage";

export const dynamic = "force-dynamic";

const PRIVATE_IMAGE_HEADERS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  "Content-Disposition": "inline",
} as const;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; mediaId: string }> }
) {
  const betaGate = await requireBetaSession();
  if (!betaGate.ok) {
    return betaGate.response;
  }

  const { id, mediaId } = await context.params;
  if (!id || !mediaId) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: PRIVATE_IMAGE_HEADERS });
  }

  const project = await prisma.project.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });
  if (!project || project.userId !== betaGate.userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: PRIVATE_IMAGE_HEADERS });
  }

  const item = await prisma.mediaItem.findUnique({
    where: { id: mediaId },
    select: { id: true, projectId: true, userId: true, url: true },
  });
  if (!item || item.projectId !== id || item.userId !== betaGate.userId) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: PRIVATE_IMAGE_HEADERS });
  }

  if (!isInternalMediaUrl(item.url)) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: PRIVATE_IMAGE_HEADERS });
  }

  let storage;
  try {
    storage = resolveMediaStorageAdapter();
  } catch {
    return NextResponse.json(
      { error: "Media storage not configured" },
      { status: 503, headers: PRIVATE_IMAGE_HEADERS }
    );
  }

  const obj = await storage.readObject({
    url: item.url,
    userId: betaGate.userId,
    projectId: id,
  });
  if (!obj) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: PRIVATE_IMAGE_HEADERS });
  }

  return new NextResponse(Buffer.from(obj.bytes), {
    status: 200,
    headers: {
      "Content-Type": obj.contentType,
      "Content-Length": String(obj.bytes.byteLength),
      ...PRIVATE_IMAGE_HEADERS,
    },
  });
}
