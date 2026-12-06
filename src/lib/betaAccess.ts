import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  INITIAL_ADMIN_EMAIL,
  normalizeEmail,
  isInitialAdminEmail,
  evaluateAccessPolicy,
  type AccessStatus,
  type LaunchMode,
  type UserRole,
  type BetaUserSnapshot,
  type LaunchConfigSnapshot,
  type AccessDecision,
} from "@/lib/betaPolicy";

export {
  INITIAL_ADMIN_EMAIL,
  normalizeEmail,
  isInitialAdminEmail,
  evaluateAccessPolicy,
  type AccessStatus,
  type LaunchMode,
  type UserRole,
  type BetaUserSnapshot,
  type LaunchConfigSnapshot,
  type AccessDecision,
};

export async function getLaunchConfigSafe(): Promise<LaunchConfigSnapshot | null> {
  try {
    const config = await prisma.launchConfig.findUnique({
      where: { id: "global" },
      select: { id: true, mode: true, emergencyPaused: true },
    });
    return config;
  } catch {
    return null;
  }
}

/**
 * Bootstraps the initial admin account strictly for verified Google OAuth identity.
 */
export async function ensureInitialAdminBootstrap(input: {
  userId: string;
  email: string;
  emailVerified: boolean;
}): Promise<void> {
  if (!input.emailVerified || !isInitialAdminEmail(input.email)) {
    return;
  }

  const existing = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { role: true, accessStatus: true },
  });
  if (!existing) return;

  if (existing.accessStatus === "SUSPENDED" || existing.accessStatus === "REVOKED") {
    return;
  }

  if (existing.role !== "admin" || existing.accessStatus !== "ACTIVE") {
    await prisma.user.update({
      where: { id: input.userId },
      data: {
        role: "admin",
        accessStatus: "ACTIVE",
        approvedAt: new Date(),
        accessNote: "Initial administrator bootstrap",
      },
    });
  }
}

export interface BetaSessionResult {
  ok: true;
  userId: string;
  user: BetaUserSnapshot;
  launchConfig: LaunchConfigSnapshot | null;
  isAdmin: boolean;
}

export interface BetaSessionFailure {
  ok: false;
  response: NextResponse;
  status: 401 | 403;
  reason: string;
}

const PRIVATE_NO_STORE = { "Cache-Control": "no-store, private" } as const;

export async function requireBetaSession(): Promise<BetaSessionResult | BetaSessionFailure> {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      ok: false,
      status: 401,
      reason: "unauthorized",
      response: NextResponse.json(
        { error: "unauthorized" },
        { status: 401, headers: PRIVATE_NO_STORE }
      ),
    };
  }

  const [user, launchConfig] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        accessStatus: true,
      },
    }),
    getLaunchConfigSafe(),
  ]);

  if (!user) {
    return {
      ok: false,
      status: 401,
      reason: "unauthorized",
      response: NextResponse.json(
        { error: "unauthorized" },
        { status: 401, headers: PRIVATE_NO_STORE }
      ),
    };
  }

  const decision = evaluateAccessPolicy({ user, launchConfig });
  if (!decision.allowed) {
    return {
      ok: false,
      status: decision.status,
      reason: decision.reason,
      response: NextResponse.json(
        { error: decision.reason, message: decision.message },
        { status: decision.status, headers: PRIVATE_NO_STORE }
      ),
    };
  }

  return {
    ok: true,
    userId: user.id,
    user,
    launchConfig,
    isAdmin: decision.isAdmin,
  };
}

export async function requireAdminSession(): Promise<BetaSessionResult | BetaSessionFailure> {
  const gate = await requireBetaSession();
  if (!gate.ok) return gate;

  if (!gate.isAdmin || gate.user.role !== "admin") {
    return {
      ok: false,
      status: 403,
      reason: "admin_required",
      response: NextResponse.json(
        { error: "admin_required", message: "Administrator access required." },
        { status: 403, headers: PRIVATE_NO_STORE }
      ),
    };
  }

  return gate;
}

/**
 * Used by Machine Gateway, Telegram webhook, and IDE bridge to verify
 * that a linked userId currently holds active beta access.
 */
export async function assertUserHasBetaAccess(userId: string): Promise<AccessDecision> {
  const [user, launchConfig] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, role: true, accessStatus: true },
    }),
    getLaunchConfigSafe(),
  ]);

  if (!user) {
    return {
      allowed: false,
      status: 403,
      reason: "beta_access_required",
      message: "User not found.",
    };
  }

  return evaluateAccessPolicy({ user, launchConfig });
}

export async function getAuthenticatedBetaStatus(): Promise<{
  authenticated: boolean;
  user: BetaUserSnapshot | null;
  launchConfig: LaunchConfigSnapshot | null;
  decision: AccessDecision | null;
}> {
  const session = await auth();
  if (!session?.user?.id) {
    return { authenticated: false, user: null, launchConfig: null, decision: null };
  }

  const [user, launchConfig] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        accessStatus: true,
      },
    }),
    getLaunchConfigSafe(),
  ]);

  if (!user) {
    return { authenticated: false, user: null, launchConfig, decision: null };
  }

  return {
    authenticated: true,
    user,
    launchConfig,
    decision: evaluateAccessPolicy({ user, launchConfig }),
  };
}
