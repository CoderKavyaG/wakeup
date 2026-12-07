import crypto from "node:crypto";
import path from "node:path";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";

export const MAX_MEDIA_UPLOAD_BYTES = 5 * 1024 * 1024;

export type VerifiedImageFormat = {
  ext: ".png" | ".jpg" | ".webp" | ".gif";
  mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
};

const ALLOWED_DECLARED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

/**
 * Inspect magic-byte signatures rather than trusting client extensions or MIME headers.
 * Rejects SVG/HTML/JS/executable payloads to prevent stored XSS and polyglot uploads.
 */
export function detectImageSignature(bytes: Uint8Array): VerifiedImageFormat | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: ".png", mimeType: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: ".jpg", mimeType: "image/jpeg" };
  }

  // GIF: GIF87a / GIF89a
  const gifHeader = String.fromCharCode(...bytes.slice(0, 6));
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return { ext: ".gif", mimeType: "image/gif" };
  }

  // WEBP: RIFF....WEBP
  const riff = String.fromCharCode(...bytes.slice(0, 4));
  const webp = String.fromCharCode(...bytes.slice(8, 12));
  if (riff === "RIFF" && webp === "WEBP") {
    return { ext: ".webp", mimeType: "image/webp" };
  }

  return null;
}

function sanitizeKeySegment(segment: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(segment)) {
    throw new Error("Invalid storage path segment");
  }
  return segment;
}

export function validateAndBuildMediaObject(input: {
  bytes: Uint8Array;
  declaredMimeType?: string | null;
  userId: string;
  projectId: string;
}): {
  objectKey: string;
  verified: VerifiedImageFormat;
} {
  if (input.bytes.byteLength === 0) {
    throw new Error("Empty file upload is not allowed");
  }
  if (input.bytes.byteLength > MAX_MEDIA_UPLOAD_BYTES) {
    throw new Error("File exceeds 5MB upload limit");
  }

  const declared = input.declaredMimeType?.toLowerCase().trim();
  if (declared && !ALLOWED_DECLARED_MIME.has(declared)) {
    throw new Error("Unsupported MIME type (PNG, JPG, WEBP, GIF only)");
  }

  const verified = detectImageSignature(input.bytes);
  if (!verified) {
    throw new Error("Invalid or unsupported image signature (PNG, JPG, WEBP, GIF only)");
  }

  if (
    declared &&
    declared !== verified.mimeType &&
    !(declared === "image/jpg" && verified.mimeType === "image/jpeg")
  ) {
    throw new Error("File content does not match declared MIME type");
  }

  const safeUser = sanitizeKeySegment(input.userId);
  const safeProject = sanitizeKeySegment(input.projectId);
  const randomName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${verified.ext}`;

  return {
    objectKey: `uploads/${safeUser}/${safeProject}/${randomName}`,
    verified,
  };
}

export interface MediaStorageAdapter {
  readonly isPersistent: boolean;
  putObject(input: {
    objectKey: string;
    bytes: Uint8Array;
    contentType: string;
  }): Promise<{ url: string }>;
  readObject(input: {
    url: string;
    userId: string;
    projectId: string;
  }): Promise<{ bytes: Uint8Array; contentType: string } | null>;
  deleteObject(input: { url: string; userId: string; projectId: string }): Promise<void>;
}

export function isInternalMediaUrl(url: string): boolean {
  return (
    url.startsWith("private://") ||
    url.startsWith("/uploads/") ||
    url.includes(".blob.vercel-storage.com/")
  );
}

export function toClientMediaUrl(item: {
  id: string;
  projectId: string;
  url: string;
}): string {
  if (isInternalMediaUrl(item.url)) {
    return `/api/projects/${encodeURIComponent(item.projectId)}/media/${encodeURIComponent(item.id)}`;
  }
  return item.url;
}

export function sanitizeMediaItemForClient<
  T extends { id: string; projectId: string; url: string }
>(item: T): T {
  return {
    ...item,
    url: toClientMediaUrl(item),
  };
}

export class StorageNotConfiguredError extends Error {
  constructor(message = "Persistent media storage is not configured (set BLOB_READ_WRITE_TOKEN).") {
    super(message);
    this.name = "StorageNotConfiguredError";
  }
}

export function createVercelBlobStorageAdapter(token: string): MediaStorageAdapter {
  return {
    isPersistent: true,
    async putObject({ objectKey, bytes, contentType }) {
      const res = await fetch(`https://blob.vercel-storage.com/${objectKey}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "content-type": contentType,
          "x-content-type": contentType,
          "x-add-random-suffix": "0",
          "x-access": "private",
        },
        body: Buffer.from(bytes),
      });
      if (!res.ok) {
        throw new Error(`Object storage upload failed (${res.status})`);
      }
      const data = (await res.json()) as { url?: string };
      if (!data?.url) {
        throw new Error("Object storage did not return a URL");
      }
      return { url: data.url };
    },
    async readObject({ url, userId, projectId }) {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return null;
      }
      if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".blob.vercel-storage.com")) {
        return null;
      }
      const safeUser = sanitizeKeySegment(userId);
      const safeProject = sanitizeKeySegment(projectId);
      const expectedPrefix = `/uploads/${safeUser}/${safeProject}/`;
      if (!parsed.pathname.startsWith(expectedPrefix) || parsed.pathname.includes("..")) {
        return null;
      }
      const res = await fetch(parsed.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const verified = detectImageSignature(bytes);
      if (!verified) return null;
      return { bytes, contentType: verified.mimeType };
    },
    async deleteObject({ url }) {
      if (!url.startsWith("https://")) return;
      await fetch("https://blob.vercel-storage.com/delete", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ urls: [url] }),
      }).catch(() => {});
    },
  };
}

export function createLocalDevStorageAdapter(
  basePrivateDir = path.join(process.cwd(), ".wakeup-uploads")
): MediaStorageAdapter {
  return {
    isPersistent: false,
    async putObject({ objectKey, bytes }) {
      const resolvedRoot = path.resolve(basePrivateDir, "uploads");
      const target = path.resolve(basePrivateDir, objectKey);
      if (!target.startsWith(`${resolvedRoot}${path.sep}`)) {
        throw new Error("Path traversal blocked");
      }
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, Buffer.from(bytes));
      return { url: `private://${objectKey.replace(/\\/g, "/")}` };
    },
    async readObject({ url, userId, projectId }) {
      const rel = url.startsWith("private://")
        ? url.slice("private://".length)
        : url.startsWith("/uploads/")
          ? url.replace(/^\/+/, "")
          : null;
      if (!rel) return null;
      const safeUser = sanitizeKeySegment(userId);
      const safeProject = sanitizeKeySegment(projectId);
      const uploadsRoot = path.resolve(basePrivateDir, "uploads", safeUser, safeProject);
      const resolvedPath = path.resolve(basePrivateDir, rel);
      if (!resolvedPath.startsWith(`${uploadsRoot}${path.sep}`)) {
        return null;
      }
      try {
        const buf = await readFile(/*turbopackIgnore: true*/ resolvedPath);
        const bytes = new Uint8Array(buf);
        const verified = detectImageSignature(bytes);
        if (!verified) return null;
        return { bytes, contentType: verified.mimeType };
      } catch {
        return null;
      }
    },
    async deleteObject({ url, userId, projectId }) {
      const rel = url.startsWith("private://")
        ? url.slice("private://".length)
        : url.startsWith("/uploads/")
          ? url.replace(/^\/+/, "")
          : null;
      if (!rel) return;
      const safeUser = sanitizeKeySegment(userId);
      const safeProject = sanitizeKeySegment(projectId);
      const uploadsRoot = path.resolve(basePrivateDir, "uploads", safeUser, safeProject);
      const resolvedPath = path.resolve(basePrivateDir, rel);
      if (resolvedPath.startsWith(`${uploadsRoot}${path.sep}`)) {
        await unlink(resolvedPath).catch(() => {});
      }
    },
  };
}

export function resolveMediaStorageAdapter(options?: {
  blobToken?: string;
  isServerlessOrProd?: boolean;
}): MediaStorageAdapter {
  const blobToken = options?.blobToken ?? process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (blobToken) {
    return createVercelBlobStorageAdapter(blobToken);
  }

  const isProdOrServerless =
    options?.isServerlessOrProd ??
    (process.env.NODE_ENV === "production" || process.env.VERCEL === "1");

  if (isProdOrServerless) {
    throw new StorageNotConfiguredError();
  }

  return createLocalDevStorageAdapter();
}
