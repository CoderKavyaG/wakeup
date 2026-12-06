import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { agentFetch } from "@/lib/agentFetch";

export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Local agent spawn is only available in local development" },
      { status: 403 }
    );
  }
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  // If already healthy, return immediately
  try {
    const health = await agentFetch("/health", { timeoutMs: 1200 });
    if (health.ok) {
      return NextResponse.json({ success: true, alreadyRunning: true });
    }
  } catch {}

  try {
    const agentDir = path.join(process.cwd(), "wakeup-agent");
    const entryFile = path.join(agentDir, "index.js");
    if (!fs.existsSync(entryFile)) {
      return NextResponse.json({ error: "wakeup-agent/index.js not found" }, { status: 500 });
    }

    const child = spawn(process.execPath, [entryFile], {
      cwd: agentDir,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();

    // Poll briefly until agent binds
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const res = await agentFetch("/health", { timeoutMs: 800 });
        if (res.ok) {
          return NextResponse.json({ success: true, message: "Agent started" });
        }
      } catch {}
    }

    return NextResponse.json({ success: true, message: "Agent spawn initiated" });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Failed to start agent";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
