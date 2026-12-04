import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import { validateEd25519PublicKeyPem } from "@/lib/machineAuth";

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const { allowed } = await checkDistributedRateLimit({
      key: `pair-init:${ip}`,
      limit: 10,
      windowMs: 60_000,
      failClosed: true,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Too many pairing requests. Please wait a minute." }, { status: 429 });
    }

    const body = await request.json();
    const { publicKey, hostname, platform, displayName } = body || {};

    const keyValidation = validateEd25519PublicKeyPem(publicKey);
    if (!keyValidation.ok) {
      return NextResponse.json({ error: keyValidation.error }, { status: 400 });
    }

    const codeSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const code = `WKUP-${codeSuffix}`;
    const pollSecret = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    await prisma.machinePairingToken.create({
      data: {
        code,
        pollSecret,
        publicKey: keyValidation.publicKey,
        hostname: typeof hostname === "string" ? hostname.slice(0, 64) : "unknown",
        platform: typeof platform === "string" ? platform.slice(0, 32) : "win32",
        displayName: typeof displayName === "string" ? displayName.slice(0, 64) : hostname || "My Computer",
        expiresAt,
      },
    });

    return NextResponse.json({
      code,
      pollSecret,
      expiresAt: expiresAt.toISOString(),
      verificationPath: `/pair?code=${encodeURIComponent(code)}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initiate pairing";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
