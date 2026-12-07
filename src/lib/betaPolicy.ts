export const INITIAL_ADMIN_EMAIL = (
  process.env.INITIAL_ADMIN_EMAIL || "codecraftkavya@gmail.com"
)
  .trim()
  .toLowerCase();

export type AccessStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REVOKED";
export type LaunchMode = "PRIVATE_BETA" | "OPEN_REGISTRATION" | "PAUSED";
export type UserRole = "user" | "admin";

export interface BetaUserSnapshot {
  id: string;
  email: string;
  name: string | null;
  role: string;
  accessStatus: string;
}

export interface LaunchConfigSnapshot {
  id: string;
  mode: string;
  emergencyPaused: boolean;
}

export type AccessDenialReason =
  | "access_suspended"
  | "access_revoked"
  | "beta_access_required"
  | "launch_paused"
  | "launch_config_missing";

export type AccessDecision =
  | { allowed: true; isAdmin: boolean }
  | {
      allowed: false;
      status: 403;
      reason: AccessDenialReason;
      message: string;
    };

export function normalizeEmail(email: string | null | undefined): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isInitialAdminEmail(email: string | null | undefined): boolean {
  const normalized = normalizeEmail(email);
  return Boolean(normalized && normalized === INITIAL_ADMIN_EMAIL);
}

/**
 * Pure policy evaluation for unit testing and server-side enforcement.
 * Fails closed whenever launchConfig is missing or invalid.
 */
export function evaluateAccessPolicy(input: {
  user: Pick<BetaUserSnapshot, "email" | "role" | "accessStatus">;
  launchConfig: Pick<LaunchConfigSnapshot, "mode" | "emergencyPaused"> | null;
}): AccessDecision {
  const { user, launchConfig } = input;
  const status = (user.accessStatus || "PENDING").toUpperCase();
  const isAdmin = user.role === "admin";

  if (status === "SUSPENDED") {
    return {
      allowed: false,
      status: 403,
      reason: "access_suspended",
      message: "Your Wakeup access has been suspended.",
    };
  }

  if (status === "REVOKED") {
    return {
      allowed: false,
      status: 403,
      reason: "access_revoked",
      message: "Your Wakeup beta access has been revoked.",
    };
  }

  // Administrators retain control-plane access so they can unpause or manage beta access.
  if (isAdmin && status === "ACTIVE") {
    return { allowed: true, isAdmin: true };
  }

  if (!launchConfig) {
    return {
      allowed: false,
      status: 403,
      reason: "launch_config_missing",
      message: "Wakeup workspace access is currently unavailable.",
    };
  }

  if (launchConfig.emergencyPaused || launchConfig.mode === "PAUSED") {
    return {
      allowed: false,
      status: 403,
      reason: "launch_paused",
      message: "Wakeup workspace access is temporarily paused.",
    };
  }

  if (launchConfig.mode === "OPEN_REGISTRATION") {
    if (status === "ACTIVE" || status === "PENDING") {
      return { allowed: true, isAdmin: false };
    }
  }

  // Default / PRIVATE_BETA mode: fail closed unless explicitly ACTIVE
  if (launchConfig.mode === "PRIVATE_BETA" && status === "ACTIVE") {
    return { allowed: true, isAdmin: false };
  }

  return {
    allowed: false,
    status: 403,
    reason: "beta_access_required",
    message: "Wakeup is currently in private beta. Your account is not approved yet.",
  };
}
