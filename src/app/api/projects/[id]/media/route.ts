import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireBetaSession } from "@/lib/betaAccess";
import { resolvePublicHttpUrl, safePublicFetchText } from "@/lib/publicUrlGuard";
import {
  MAX_MEDIA_UPLOAD_BYTES,
  resolveMediaStorageAdapter,
  sanitizeMediaItemForClient,
  StorageNotConfiguredError,
  validateAndBuildMediaObject,
} from "@/lib/mediaStorage";

export const dynamic = "force-dynamic";

const MAX_MULTIPART_REQUEST_BYTES = 25 * 1024 * 1024;

async function readFileBounded(file: File, maxBytes: number): Promise<Uint8Array> {
  if (file.size > maxBytes) {
    throw new Error("File exceeds 5MB upload limit");
  }
  const reader = file.stream().getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error("File exceeds 5MB upload limit");
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

// ── OG metadata fetcher ──
async function fetchOGData(url: string) {
  try {
    const res = await safePublicFetchText(url, {
      timeoutMs: 8000,
      maxBytes: 512 * 1024,
      userAgent: "Wakeup/1.0",
    });
    if (!res) {
      return { ogImage: null, ogTitle: null, ogDesc: null };
    }
    const html = res.body;
    const rawOgImage = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1]
                 || html.match(/<meta\s+content="([^"]+)"\s+property="og:image"/i)?.[1];
    const safeOgImage = rawOgImage ? await resolvePublicHttpUrl(rawOgImage) : null;
    const ogTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)?.[1]
                 || html.match(/<meta\s+content="([^"]+)"\s+property="og:title"/i)?.[1]
                 || html.match(/<title>([^<]+)<\/title>/i)?.[1];
    const ogDesc  = html.match(/<meta\s+property="og:description"\s+content="([^"]+)"/i)?.[1]
                 || html.match(/<meta\s+content="([^"]+)"\s+property="og:description"/i)?.[1]
                 || html.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1];
    return { ogImage: safeOgImage?.toString() || null, ogTitle: ogTitle || null, ogDesc: ogDesc || null };
  } catch {
    return { ogImage: null, ogTitle: null, ogDesc: null };
  }
}

// GET /api/projects/[id]/media — list media items
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;
    const { id } = await params;

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const media = await prisma.mediaItem.findMany({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(media.map(sanitizeMediaItemForClient), {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch media" }, { status: 500 });
  }
}

// POST /api/projects/[id]/media
// Accepts either:
//   - multipart/form-data with file(s) + type field
//   - JSON with { url, type, title?, description? } for link previews / external URLs
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;
    const { id } = await params;

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") || "";

    // ── File upload (multipart/form-data) ──
    if (contentType.includes("multipart/form-data")) {
      const contentLength = Number(request.headers.get("content-length") || "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_REQUEST_BYTES) {
        return NextResponse.json({ error: "Upload payload too large" }, { status: 413 });
      }

      const formData = await request.formData();
      const files = formData.getAll("files") as File[];
      const type = (formData.get("type") as string) || "image";
      const title = (formData.get("title") as string) || undefined;

      if (!files || files.length === 0) {
        return NextResponse.json({ error: "No files provided" }, { status: 400 });
      }

      let storage;
      try {
        storage = resolveMediaStorageAdapter();
      } catch (err) {
        if (err instanceof StorageNotConfiguredError) {
          return NextResponse.json({ error: err.message }, { status: 503 });
        }
        throw err;
      }

      const created = [];
      for (const file of files) {
        let buffer: Uint8Array;
        let prepared;
        try {
          buffer = await readFileBounded(file, MAX_MEDIA_UPLOAD_BYTES);
          prepared = validateAndBuildMediaObject({
            bytes: buffer,
            declaredMimeType: file.type || null,
            userId,
            projectId: id,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Invalid file upload";
          return NextResponse.json(
            { error: msg },
            { status: msg.includes("5MB") ? 413 : 400 }
          );
        }

        const stored = await storage.putObject({
          objectKey: prepared.objectKey,
          bytes: buffer,
          contentType: prepared.verified.mimeType,
        });

        const media = await prisma.mediaItem.create({
          data: {
            type,
            url: stored.url,
            title: title || file.name,
            mimeType: prepared.verified.mimeType,
            sizeBytes: buffer.byteLength,
            projectId: id,
            userId,
          },
        });
        created.push(sanitizeMediaItemForClient(media));
      }

      return NextResponse.json(created.length === 1 ? created[0] : created, {
        headers: { "Cache-Control": "no-store, private" },
      });
    }

    // ── JSON body (link preview / external URL) ──
    const body = await request.json();
    const { type, url, title, description } = body;

    if (!url || typeof url !== "string") {
      return NextResponse.json({ error: "URL is required" }, { status: 400 });
    }
    const safeExternalUrl = await resolvePublicHttpUrl(url);
    if (!safeExternalUrl) {
      return NextResponse.json({ error: "Only valid public HTTP/HTTPS URLs are permitted" }, { status: 400 });
    }

    // For link previews, fetch OG metadata
    if (type === "link_preview") {
      const og = await fetchOGData(url);
      const media = await prisma.mediaItem.create({
        data: {
          type: "link_preview",
          url,
          thumbnailUrl: og.ogImage,
          title: og.ogTitle || title || url,
          description: og.ogDesc || description || null,
          projectId: id,
          userId,
        },
      });
      return NextResponse.json(sanitizeMediaItemForClient(media), {
      headers: { "Cache-Control": "no-store, private" },
    });
    }

    // Standard external URL
    const media = await prisma.mediaItem.create({
      data: {
        type: type || "image",
        url,
        title: title || null,
        description: description || null,
        projectId: id,
        userId,
      },
    });

    return NextResponse.json(sanitizeMediaItemForClient(media), {
      headers: { "Cache-Control": "no-store, private" },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to create media item";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// DELETE /api/projects/[id]/media?mediaId=X — delete media item + file on disk
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };
    const userId = session.user.id;
    const { id } = await params;

    const { searchParams } = new URL(request.url);
    const mediaId = searchParams.get("mediaId");

    if (!mediaId) {
      return NextResponse.json({ error: "Media ID is required" }, { status: 400 });
    }

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project || project.userId !== userId) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    // Get the item first so we can delete the file
    const item = await prisma.mediaItem.findUnique({ where: { id: mediaId } });
    if (!item || item.projectId !== id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    try {
      const storage = resolveMediaStorageAdapter({ isServerlessOrProd: false });
      await storage.deleteObject({ url: item.url, userId, projectId: id });
    } catch {}

    await prisma.mediaItem.delete({ where: { id: mediaId } });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Failed to delete media item" }, { status: 500 });
  }
}
