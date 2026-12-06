import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/betaAccess";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const status = (searchParams.get("status") || "").trim();
  const source = (searchParams.get("source") || "").trim();
  const format = (searchParams.get("format") || "json").trim();
  const page = Math.max(1, Number(searchParams.get("page") || "1") || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || "25") || 25));

  const where: Record<string, any> = {};
  if (q) {
    where.OR = [
      { email: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
      { utmCampaign: { contains: q, mode: "insensitive" } },
    ];
  }
  if (status) where.status = status;
  if (source) where.source = source;

  if (format === "csv") {
    const all = await prisma.waitlistLead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 2000,
    });
    const header = "id,email,status,source,utmSource,utmMedium,utmCampaign,confirmedAt,createdAt";
    const rows = all.map((l) =>
      [
        l.id,
        l.email,
        l.status,
        l.source || "",
        l.utmSource || "",
        l.utmMedium || "",
        l.utmCampaign || "",
        l.confirmedAt ? l.confirmedAt.toISOString() : "",
        l.createdAt.toISOString(),
      ]
        .map((v) => {
          const s = String(v);
          const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
          return `"${safe.replace(/"/g, '""')}"`;
        })
        .join(",")
    );
    return new NextResponse([header, ...rows].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="wakeup-waitlist.csv"',
        "Cache-Control": "no-store, private",
      },
    });
  }

  const [total, leads] = await Promise.all([
    prisma.waitlistLead.count({ where }),
    prisma.waitlistLead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        emailRecipients: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            templateKey: true,
            status: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);

  return NextResponse.json(
    { total, page, limit, leads },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function PATCH(request: Request) {
  const gate = await requireAdminSession();
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json({ error: "Missing lead id" }, { status: 400 });
  }

  const data: Record<string, any> = {};
  if (typeof body.notes === "string") data.notes = body.notes.slice(0, 2000);
  if (Array.isArray(body.tags)) {
    data.tags = body.tags
      .filter((t: unknown): t is string => typeof t === "string")
      .map((t: string) => t.trim().slice(0, 32))
      .filter(Boolean)
      .slice(0, 20);
  }

  const updated = await prisma.waitlistLead.update({
    where: { id },
    data,
  });

  return NextResponse.json({ lead: updated });
}
