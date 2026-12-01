import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { spawn } from "child_process";
import path from "path";
import { agentFetch } from "@/lib/agentFetch";

export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Local agent restart is only available in local development" },
      { status: 403 }
    );
  }
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    await agentFetch("/restart", { method: "POST", timeoutMs: 1500 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 600));

    const agentDir = path.join(process.cwd(), "wakeup-agent");
    const entryFile = path.join(agentDir, "index.js");
    const child = spawn(process.execPath, [entryFile], {
      cwd: agentDir,
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();

    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const res = await agentFetch("/health", { timeoutMs: 800 });
        if (res.ok) {
          return NextResponse.json({ success: true, message: "Agent restarted" });
        }
      } catch {}
    }

    return NextResponse.json({ success: true, message: "Agent restart initiated" });
  } catch {
    return NextResponse.json({ error: "Failed to restart agent" }, { status: 503 });
  }
}
