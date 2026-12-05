export type GettingStartedStatus = "active" | "minimized" | "dismissed" | "completed";

export interface NewUserCheckInput {
  savedStatus: GettingStartedStatus | null;
  projectsCount: number;
  tasksCount: number;
  notesCount: number;
  hasGithubToken: boolean;
  hasVercelToken: boolean;
  aiMode: "none" | "byok";
  machinesCount: number;
}

export function getGettingStartedStorageKey(userId: string | null | undefined): string {
  return `wakeup_getting_started_v1:${userId || "default"}`;
}

export function getCockpitExploredStorageKey(userId: string | null | undefined): string {
  return `wakeup_cockpit_explored_v1:${userId || "default"}`;
}

/**
 * Determines whether Getting Started should auto-open for a user.
 * - Never auto-opens if already dismissed or completed.
 * - Never auto-opens for returning users who already have projects, tasks, notes,
 *   integrations, AI keys/mode, or paired machines.
 */
export function shouldAutoShowGettingStarted(input: NewUserCheckInput): boolean {
  if (input.savedStatus === "dismissed" || input.savedStatus === "completed") {
    return false;
  }
  const hasPriorActivity =
    input.projectsCount > 0 ||
    input.tasksCount > 0 ||
    input.notesCount > 0 ||
    input.hasGithubToken ||
    input.hasVercelToken ||
    input.aiMode === "byok" ||
    input.machinesCount > 0;

  if (hasPriorActivity) {
    return false;
  }
  return true;
}
