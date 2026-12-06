import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { agentFetch } from "@/lib/agentFetch";

export const dynamic = "force-dynamic";

const BLOCKED_PASS_THROUGH = ["/ws-token", "/restart"];

function extractAgentPath(requestUrl: string): { path: string; pathname: string } {
  const { pathname, searchParams } = new URL(requestUrl);
  const subPath = pathname.replace(/^\/api\/machine/, "") || "/";
  const query = searchParams.toString() ? `?${searchParams.toString()}` : "";
  return { path: `${subPath}${query}`, pathname: subPath };
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Legacy local agent proxy is only available in local development" },
      { status: 403 }
    );
  }
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

    const { path: agentPath, pathname } = extractAgentPath(request.url);
    if (BLOCKED_PASS_THROUGH.includes(pathname)) {
      return NextResponse.json({ error: "Endpoint is blocked" }, { status: 403 });
    }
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
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Legacy local agent proxy is only available in local development" },
      { status: 403 }
    );
  }
  try {
    const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

    const { path: agentPath, pathname } = extractAgentPath(request.url);
    if (BLOCKED_PASS_THROUGH.includes(pathname)) {
      return NextResponse.json({ error: "Endpoint is blocked" }, { status: 403 });
    }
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
