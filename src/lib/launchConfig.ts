import type { LaunchConfigSnapshot } from "./betaPolicy";

export const GLOBAL_LAUNCH_CONFIG_ID = "global" as const;

export const DEFAULT_GLOBAL_LAUNCH_CONFIG: LaunchConfigSnapshot = {
  id: GLOBAL_LAUNCH_CONFIG_ID,
  mode: "PRIVATE_BETA",
  emergencyPaused: false,
};

export interface LaunchConfigInitActor {
  userId?: string | null;
  email?: string | null;
}

export interface LaunchConfigInitResult {
  created: boolean;
  config: LaunchConfigSnapshot;
}

export interface LaunchConfigInitStore {
  insertGlobalIfMissing(input: {
    id: string;
    mode: string;
    emergencyPaused: boolean;
    actorUserId: string | null;
  }): Promise<LaunchConfigSnapshot | null>;
  findGlobal(): Promise<LaunchConfigSnapshot | null>;
  recordInitAudit(input: {
    actorUserId: string;
    actorEmail: string;
    config: LaunchConfigSnapshot;
  }): Promise<void>;
}

/**
 * Safely and idempotently ensures the canonical global LaunchConfig row exists.
 * - Creates ('global', 'PRIVATE_BETA', false) ONLY when missing.
 * - Never overwrites an existing mode or emergencyPaused flag.
 * - Concurrent calls race safely via ON CONFLICT DO NOTHING; at most one writes the audit entry.
 */
export async function ensureGlobalLaunchConfig(
  store: LaunchConfigInitStore,
  actor?: LaunchConfigInitActor
): Promise<LaunchConfigInitResult> {
  const inserted = await store.insertGlobalIfMissing({
    id: GLOBAL_LAUNCH_CONFIG_ID,
    mode: DEFAULT_GLOBAL_LAUNCH_CONFIG.mode,
    emergencyPaused: DEFAULT_GLOBAL_LAUNCH_CONFIG.emergencyPaused,
    actorUserId: actor?.userId ?? null,
  });

  if (inserted) {
    await store.recordInitAudit({
      actorUserId: actor?.userId || "system",
      actorEmail: actor?.email || "system@wakeup.local",
      config: inserted,
    });
    return { created: true, config: inserted };
  }

  const existing = await store.findGlobal();
  if (!existing) {
    throw new Error("LaunchConfig initialization check failed: global row still missing.");
  }

  return { created: false, config: existing };
}

export function createPrismaLaunchConfigStore(prismaClient: {
  $queryRaw: (...args: any[]) => Promise<any>;
  launchConfig: { findUnique: (args: any) => Promise<LaunchConfigSnapshot | null> };
  adminAuditLog: { create: (args: any) => Promise<any> };
}): LaunchConfigInitStore {
  return {
    async insertGlobalIfMissing({ id, mode, emergencyPaused, actorUserId }) {
      const rows = (await prismaClient.$queryRaw`
        INSERT INTO "LaunchConfig" ("id", "mode", "emergencyPaused", "updatedByUserId", "updatedAt", "createdAt")
        VALUES (${id}, ${mode}, ${emergencyPaused}, ${actorUserId}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        ON CONFLICT ("id") DO NOTHING
        RETURNING "id", "mode", "emergencyPaused"
      `) as LaunchConfigSnapshot[];
      return rows[0] ?? null;
    },
    async findGlobal() {
      return prismaClient.launchConfig.findUnique({
        where: { id: GLOBAL_LAUNCH_CONFIG_ID },
        select: { id: true, mode: true, emergencyPaused: true },
      });
    },
    async recordInitAudit({ actorUserId, actorEmail, config }) {
      await prismaClient.adminAuditLog.create({
        data: {
          actorUserId,
          actorEmail,
          action: "LAUNCH_CONFIG_INITIALIZED",
          targetType: "LaunchConfig",
          targetId: config.id,
          summary: `Initialized global LaunchConfig (mode=${config.mode}, emergencyPaused=${config.emergencyPaused})`,
          metadata: { next: config },
        },
      });
    },
  };
}
