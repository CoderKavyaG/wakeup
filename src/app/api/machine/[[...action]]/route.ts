import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { agentFetch } from "@/lib/agentFetch";

export const dynamic = "force-dynamic";

function extractAgentPath(requestUrl: string): string {
  const { pathname, searchParams } = new URL(requestUrl);
  const subPath = pathname.replace(/^\/api\/machine/, "") || "/";
  const query = searchParams.toString() ? `?${searchParams.toString()}` : "";
  return `${subPath}${query}`;
}

export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const agentPath = extractAgentPath(request.url);
    const res = await agentFetch(agentPath, { method: "GET" });
    const payload = await res.json().catch(() => ({ error: "Invalid agent response" }));

    return NextResponse.json(payload, { status: res.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Wakeup Agent is offline";
    const isTimeout = message.toLowerCase().includes("timed out");
    return NextResponse.json(
      { error: isTimeout ? "Agent request timed out" : "Wakeup Agent is offline", code: isTimeout ? "timeout" : "offline" },
      { status: isTimeout ? 504 : 503 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const agentPath = extractAgentPath(request.url);
    const body = await request.json().catch(() => ({}));
    const res = await agentFetch(agentPath, { method: "POST", body });
    const payload = await res.json().catch(() => ({ error: "Invalid agent response" }));

    return NextResponse.json(payload, { status: res.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Wakeup Agent is offline";
    const isTimeout = message.toLowerCase().includes("timed out");
    return NextResponse.json(
      { error: isTimeout ? "Agent request timed out" : "Wakeup Agent is offline", code: isTimeout ? "timeout" : "offline" },
      { status: isTimeout ? 504 : 503 }
    );
  }
}
