import { NextResponse } from "next/server";
import { requireBetaSession } from "@/lib/betaAccess";
import { fetchWebsiteMetadata } from "@/lib/projectEnrichment";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const betaGate = await requireBetaSession();
    if (!betaGate.ok) {
      return betaGate.response;
    }
    const session = { user: { id: betaGate.userId, email: betaGate.user.email, name: betaGate.user.name, role: betaGate.user.role } };

  const { searchParams } = new URL(request.url);
  const url = searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "url parameter is required" }, { status: 400 });
  }

  const meta = await fetchWebsiteMetadata(url);
  if (!meta) {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  return NextResponse.json(meta);
}
