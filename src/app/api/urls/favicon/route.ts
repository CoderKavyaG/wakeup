import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { fetchWebsiteMetadata } from "@/lib/projectEnrichment";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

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
