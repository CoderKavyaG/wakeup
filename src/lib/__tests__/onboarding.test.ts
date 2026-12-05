import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getGettingStartedStorageKey,
  shouldAutoShowGettingStarted,
} from "../onboardingState";

test("brand-new user with zero data and no integrations sees Getting Started", () => {
  assert.equal(
    shouldAutoShowGettingStarted({
      savedStatus: null,
      projectsCount: 0,
      tasksCount: 0,
      notesCount: 0,
      hasGithubToken: false,
      hasVercelToken: false,
      aiMode: "none",
      machinesCount: 0,
    }),
    true
  );
});

test("dismissed or completed Getting Started stays hidden across refreshes", () => {
  for (const status of ["dismissed", "completed"] as const) {
    assert.equal(
      shouldAutoShowGettingStarted({
        savedStatus: status,
        projectsCount: 0,
        tasksCount: 0,
        notesCount: 0,
        hasGithubToken: false,
        hasVercelToken: false,
        aiMode: "none",
        machinesCount: 0,
      }),
      false
    );
  }
});

test("existing users with projects, tasks, notes, integrations, BYOK, or machines do not auto-see Getting Started", () => {
  const base = {
    savedStatus: null,
    projectsCount: 0,
    tasksCount: 0,
    notesCount: 0,
    hasGithubToken: false,
    hasVercelToken: false,
    aiMode: "none" as const,
    machinesCount: 0,
  };

  assert.equal(shouldAutoShowGettingStarted({ ...base, projectsCount: 1 }), false);
  assert.equal(shouldAutoShowGettingStarted({ ...base, tasksCount: 1 }), false);
  assert.equal(shouldAutoShowGettingStarted({ ...base, notesCount: 1 }), false);
  assert.equal(shouldAutoShowGettingStarted({ ...base, hasGithubToken: true }), false);
  assert.equal(shouldAutoShowGettingStarted({ ...base, hasVercelToken: true }), false);
  assert.equal(shouldAutoShowGettingStarted({ ...base, aiMode: "byok" }), false);
  assert.equal(shouldAutoShowGettingStarted({ ...base, machinesCount: 1 }), false);
});

test("onboarding storage key is account-scoped", () => {
  assert.equal(getGettingStartedStorageKey("user_123"), "wakeup_getting_started_v1:user_123");
  assert.equal(getGettingStartedStorageKey(null), "wakeup_getting_started_v1:default");
});

test("onboarding fixes: no wakeup_onboarded deletion, no hardcoded path, no auto-popup settings", () => {
  const root = path.resolve(__dirname, "..", "..", "..");
  const guideSrc = fs.readFileSync(path.join(root, "src", "components", "layout", "OnboardingGuide.tsx"), "utf8");
  assert.equal(guideSrc.includes('removeItem("wakeup_onboarded")'), false);
  assert.equal(guideSrc.includes("C:\\\\Users\\\\Kavya"), false);

  const projectsSrc = fs.readFileSync(path.join(root, "src", "components", "widgets", "ProjectsWidget.tsx"), "utf8");
  assert.equal(projectsSrc.includes("wakeup_integrations_prompted"), false);

  const layoutSrc = fs.readFileSync(path.join(root, "src", "store", "useLayoutStore.ts"), "utf8");
  assert.match(layoutSrc, /i:\s*"projects-1",\s*x:\s*0,\s*y:\s*0,\s*w:\s*6/);
  assert.match(layoutSrc, /i:\s*"focus-1",\s*x:\s*6,\s*y:\s*0,\s*w:\s*6/);
  assert.match(layoutSrc, /i:\s*"machine-1",\s*x:\s*6,\s*y:\s*4,\s*w:\s*6/);
});

test("post-walkthrough polish: no coderkavyag default, no unpaired /api/machine/snapshot poll, avatar fallback", () => {
  const root = path.resolve(__dirname, "..", "..", "..");

  const ghSrc = fs.readFileSync(path.join(root, "src", "components", "widgets", "GithubWidget.tsx"), "utf8");
  assert.equal(ghSrc.includes("coderkavyag"), false);
  assert.match(ghSrc, /if\s*\(!userStatusLoaded\)\s*return/);

  const mcSrc = fs.readFileSync(path.join(root, "src", "lib", "machineConnection.ts"), "utf8");
  assert.match(mcSrc, /machines\.length === 0 && !allowLocalFallback/);
  assert.match(mcSrc, /no_paired_machines/);

  const shellSrc = fs.readFileSync(path.join(root, "src", "components", "layout", "DashboardShell.tsx"), "utf8");
  assert.match(shellSrc, /avatarError/);
  assert.match(shellSrc, /onError=\{\(\)\s*=>\s*setAvatarError\(true\)\}/);

  const projSrc = fs.readFileSync(path.join(root, "src", "components", "widgets", "ProjectsWidget.tsx"), "utf8");
  assert.match(projSrc, /userToggledTabRef/);
  assert.match(projSrc, /setActiveListTab\("local"\)/);
  assert.equal(projSrc.includes("coderkavyag"), false);

  const ambientSrc = fs.readFileSync(path.join(root, "src", "components", "layout", "AmbientBar.tsx"), "utf8");
  assert.equal(ambientSrc.includes("coderkavyag"), false);
});
