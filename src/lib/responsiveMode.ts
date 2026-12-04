export type DashboardViewportMode = "mobile" | "desktop";

export const MOBILE_WORKSPACE_BREAKPOINT_PX = 768;

/**
 * Responsive dashboard shell selector:
 * - Phones (<768px) render the purpose-built MobileWorkspaceShell.
 * - Tablets (>=768px portrait & landscape) and desktops render GridWorkspace.
 * - Never blocks access based purely on a user-agent string.
 */
export function getDashboardViewportMode(width: number): DashboardViewportMode {
  if (!Number.isFinite(width) || width <= 0) return "desktop";
  return width < MOBILE_WORKSPACE_BREAKPOINT_PX ? "mobile" : "desktop";
}

export function canUseReadOnlyMobileMachineSnapshot(machine: {
  online?: boolean;
  capabilities?: unknown;
} | null | undefined): boolean {
  if (!machine?.online) return false;
  if (!Array.isArray(machine.capabilities)) return false;
  return machine.capabilities.includes("machine.snapshot");
}
