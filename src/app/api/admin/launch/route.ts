import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";
import {
  createPrismaLaunchConfigStore,
  ensureGlobalLaunchConfig,
} from "@/lib/launchConfig";

export const dynamic = "force-dynamic";

const ALLOWED_MODES = new Set(["PRIVATE_BETA", "OPEN_REGISTRATION", "PAUSED"]);

export async function GET() {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const config = await prisma.launchConfig.findUnique({ where: { id: "global" } });
  return NextResponse.json(
    {
      launchConfig: config || null,
      initialized: Boolean(config),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

/**
 * Safely initializes the canonical global LaunchConfig row ONLY if missing.
 * Never overwrites an existing admin configuration.
 */
export async function POST(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  if (body?.confirm !== true) {
    return NextResponse.json(
      { error: "Explicit confirmation is required to initialize launch controls." },
      { status: 400 }
    );
  }

  const store = createPrismaLaunchConfigStore(prisma);
  const result = await ensureGlobalLaunchConfig(store, {
    userId: gate.userId,
    email: gate.user.email,
  });

  return NextResponse.json(
    {
      created: result.created,
      initialized: true,
      launchConfig: result.config,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function PATCH(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  if (body?.confirm !== true) {
    return NextResponse.json(
      { error: "Explicit confirmation is required to change launch controls." },
      { status: 400 }
    );
  }

  const mode = typeof body?.mode === "string" ? body.mode : undefined;
  const emergencyPaused =
    typeof body?.emergencyPaused === "boolean" ? body.emergencyPaused : undefined;

  if (mode !== undefined && !ALLOWED_MODES.has(mode)) {
    return NextResponse.json({ error: "Invalid launch mode." }, { status: 400 });
  }

  const previous = await prisma.launchConfig.findUnique({ where: { id: "global" } });

  const updated = await prisma.$transaction(async (tx) => {
    const config = await tx.launchConfig.upsert({
      where: { id: "global" },
      create: {
        id: "global",
        mode: mode || "PRIVATE_BETA",
        emergencyPaused: emergencyPaused ?? false,
        updatedByUserId: gate.userId,
      },
      update: {
        ...(mode !== undefined ? { mode } : {}),
        ...(emergencyPaused !== undefined ? { emergencyPaused } : {}),
        updatedByUserId: gate.userId,
      },
    });

    await tx.adminAuditLog.create({
      data: {
        actorUserId: gate.userId,
        actorEmail: gate.user.email,
        action: "LAUNCH_CONFIG_UPDATED",
        targetType: "LaunchConfig",
        targetId: "global",
        summary: `Launch mode: ${previous?.mode || "NONE"} -> ${config.mode} (emergencyPaused=${config.emergencyPaused})`,
        metadata: { previous, next: config },
      },
    });

    return config;
  });

  return NextResponse.json(
    { launchConfig: updated, initialized: true },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}
