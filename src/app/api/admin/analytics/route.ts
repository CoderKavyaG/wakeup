import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/betaAccess";
import { getAdminAnalyticsOverview } from "@/lib/analytics/adminAnalyticsQuery";

export const dynamic = "force-dynamic";

const ALLOWED_RANGES = new Set([
  "today",
  "yesterday",
  "7d",
  "14d",
  "30d",
  "90d",
  "custom",
]);

export async function GET(request: NextRequest) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const sp = request.nextUrl.searchParams;
  const rawRange = sp.get("range")?.trim().toLowerCase() || "30d";
  if (!ALLOWED_RANGES.has(rawRange)) {
    return NextResponse.json(
      { error: "Invalid range parameter." },
      { status: 400, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const from = sp.get("from");
  const to = sp.get("to");
  if (rawRange === "custom" && from && to) {
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (
      Number.isNaN(fromDate.getTime()) ||
      Number.isNaN(toDate.getTime()) ||
      fromDate > toDate
    ) {
      return NextResponse.json(
        { error: "Invalid custom date window." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }
  }

  const source = sp.get("source")?.slice(0, 80) || null;
  const campaign = sp.get("campaign")?.slice(0, 120) || null;
  const includeVercel = sp.get("includeVercel") !== "0";

  const payload = await getAdminAnalyticsOverview({
    range: rawRange,
    from,
    to,
    source,
    campaign,
    includeVercel,
  });

  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store, private" },
  });
}
