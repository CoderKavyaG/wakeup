import type { AccessDenialReason } from "./betaPolicy";

export type BetaGateTone = "pending" | "paused" | "blocked";
export type BetaGateKey =
  | "pending"
  | "suspended"
  | "revoked"
  | "paused"
  | "unavailable"
  | "restricted";

export interface BetaReasonUi {
  gateKey: BetaGateKey;
  tone: BetaGateTone;
  badge: string;
  title: string;
  description: string;
  canJoinWaitlist: boolean;
}

/**
 * Exhaustively maps backend AccessDenialReason values (and canonical URL gate aliases)
 * to deterministic, non-privileged UI states. Unknown codes fail closed to "restricted".
 */
export function mapAccessReasonToUi(reason?: string | null): BetaReasonUi {
  const normalized = typeof reason === "string" ? reason.trim().toLowerCase() : "";

  switch (normalized satisfies AccessDenialReason | "pending" | "suspended" | "revoked" | "paused" | "unavailable" | string) {
    case "beta_access_required":
    case "pending":
      return {
        gateKey: "pending",
        tone: "pending",
        badge: "Private Beta",
        title: "Wakeup is in private beta",
        description:
          "Your Google account is signed in, but it does not yet have an active private-beta invite. Join the waitlist below or redeem an invitation sent to this email.",
        canJoinWaitlist: true,
      };

    case "access_suspended":
    case "suspended":
      return {
        gateKey: "suspended",
        tone: "blocked",
        badge: "Access Suspended",
        title: "Account access suspended",
        description:
          "Your access to Wakeup has been suspended by an administrator. If you believe this is a mistake, contact @goelsahhab on X.",
        canJoinWaitlist: false,
      };

    case "access_revoked":
    case "revoked":
      return {
        gateKey: "revoked",
        tone: "blocked",
        badge: "Access Revoked",
        title: "Beta access revoked",
        description:
          "Your private-beta access has been revoked. Your existing workspace data remains preserved, and you can sign out or switch accounts below.",
        canJoinWaitlist: false,
      };

    case "launch_paused":
    case "paused":
      return {
        gateKey: "paused",
        tone: "paused",
        badge: "Workspace Paused",
        title: "Workspace temporarily paused",
        description:
          "Wakeup workspace access is temporarily paused while the founder performs launch maintenance. Please check back shortly.",
        canJoinWaitlist: false,
      };

    case "launch_config_missing":
    case "unavailable":
      return {
        gateKey: "unavailable",
        tone: "paused",
        badge: "Unavailable",
        title: "Workspace access unavailable",
        description:
          "Workspace access is currently unavailable while launch configuration is being initialized. Please check back shortly.",
        canJoinWaitlist: false,
      };

    default:
      return {
        gateKey: "restricted",
        tone: "blocked",
        badge: "Access Restricted",
        title: "Workspace access unavailable",
        description:
          "Your account cannot currently open a Wakeup workspace. Reach out to @goelsahhab on X if you need assistance.",
        canJoinWaitlist: false,
      };
  }
}
