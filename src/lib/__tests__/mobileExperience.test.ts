import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  detectDeterministicInputType,
  extractMentionedProject,
  parseDeterministicDate,
  parseDeterministicPriority,
  sanitizeExternalHttpUrl,
  toLocalDateString,
} from "../deterministicCapture";
import {
  canUseReadOnlyMobileMachineSnapshot,
  getDashboardViewportMode,
} from "../responsiveMode";

test("Responsive dashboard viewport selector handles phone, tablet, and desktop widths cleanly", () => {
  assert.equal(getDashboardViewportMode(390), "mobile");
  assert.equal(getDashboardViewportMode(430), "mobile");
  assert.equal(getDashboardViewportMode(767), "mobile");
  assert.equal(getDashboardViewportMode(768), "desktop");
  assert.equal(getDashboardViewportMode(1024), "desktop");
  assert.equal(getDashboardViewportMode(1280), "desktop");
  assert.equal(getDashboardViewportMode(1440), "desktop");
});

test("Read-only mobile machine snapshot gate only allows online machines with snapshot capability", () => {
  assert.equal(canUseReadOnlyMobileMachineSnapshot(null), false);
  assert.equal(canUseReadOnlyMobileMachineSnapshot({ online: false, capabilities: ["machine.snapshot"] }), false);
  assert.equal(canUseReadOnlyMobileMachineSnapshot({ online: true, capabilities: ["ports.list"] }), false);
  assert.equal(canUseReadOnlyMobileMachineSnapshot({ online: true, capabilities: ["machine.snapshot"] }), true);
});

test("MobileReadOnlyMachineCard exposes zero destructive or privileged RPC actions", () => {
  const cardSource = fs.readFileSync(
    path.join(process.cwd(), "src/components/mobile/MobileReadOnlyMachineCard.tsx"),
    "utf8"
  );
  const forbiddenActions = [
    "processes.stop",
    "workspace.launchScript",
    "workspace.open",
    "workspace.writeContext",
    "application.launch",
    "workspace.pickFolder",
    "workspace.register",
  ];
  for (const action of forbiddenActions) {
    assert.equal(cardSource.includes(action), false, `Forbidden mobile machine action found: ${action}`);
  }
});

test("Deterministic capture classifies tasks, parses relative dates, extracts @project, and blocks javascript URLs", () => {
  assert.equal(detectDeterministicInputType("Fix login redirect bug"), "task");
  assert.equal(detectDeterministicInputType("Deploy worker tomorrow"), "task");
  assert.equal(detectDeterministicInputType("Think about caching layers"), "unclear");

  const refDate = new Date(2026, 11, 4); // Dec 4, 2026
  const tomorrow = parseDeterministicDate("Fix bug tomorrow", refDate);
  assert.equal(tomorrow.stripped, "Fix bug");
  assert.equal(tomorrow.date ? toLocalDateString(tomorrow.date) : null, "2026-12-05");

  assert.equal(parseDeterministicPriority("Urgent fix on gateway"), "high");
  assert.equal(parseDeterministicPriority("Low priority cleanup"), "low");
  assert.equal(parseDeterministicPriority("Normal update"), "medium");

  const extracted = extractMentionedProject("Verify API routes @Wakeup", [
    { id: "p1", name: "Wakeup Core" },
    { id: "p2", name: "Other" },
  ]);
  assert.equal(extracted.matchedProject?.id, "p1");
  assert.equal(extracted.cleanedText, "Verify API routes");

  assert.equal(sanitizeExternalHttpUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeExternalHttpUrl("data:text/html,hi"), null);
  assert.equal(sanitizeExternalHttpUrl("wakeup.sh/docs"), "https://wakeup.sh/docs");
  assert.equal(sanitizeExternalHttpUrl("https://github.com/CoderKavyaG/wakeup"), "https://github.com/CoderKavyaG/wakeup");
});

test("All mobile-accessible API routes enforce authentication and ownership checks", () => {
  const files = [
    "src/app/api/tasks/route.ts",
    "src/app/api/notes/route.ts",
    "src/app/api/ideas/route.ts",
    "src/app/api/projects/route.ts",
    "src/app/api/projects/[id]/route.ts",
    "src/app/api/projects/[id]/tasks/route.ts",
    "src/app/api/projects/[id]/tasks/[taskId]/route.ts",
    "src/app/api/projects/[id]/ideas/route.ts",
    "src/app/api/machines/route.ts",
    "src/app/api/machines/[id]/command/route.ts",
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    assert.equal(
      content.includes("await auth()") || content.includes("requireBetaSession()"),
      true,
      `Missing auth() or requireBetaSession() in ${rel}`
    );
    assert.equal(
      content.includes("userId") || content.includes("ownerUserId"),
      true,
      `Missing ownership check in ${rel}`
    );
  }
});

test("Middleware permits AVIF poster and webmanifest while keeping protected routes gated", () => {
  const mw = fs.readFileSync(path.join(process.cwd(), "src/middleware.ts"), "utf8");
  assert.equal(mw.includes("avif"), true);
  assert.equal(mw.includes("webmanifest"), true);
  assert.equal(
    mw.includes("evaluatePageRouteAccess") || mw.includes("!isPublicRoute && !isLoggedIn"),
    true
  );
});
