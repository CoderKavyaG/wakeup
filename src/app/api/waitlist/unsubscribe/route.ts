import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/waitlistTokens";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const rawToken = typeof body?.token === "string" ? body.token.trim() : "";

  if (rawToken.length < 16) {
    return NextResponse.json({ error: "Invalid unsubscribe token." }, { status: 400 });
  }

  const tokenHash = hashToken(rawToken);
  const lead = await prisma.waitlistLead.findUnique({
    where: { unsubscribeTokenHash: tokenHash },
    select: { id: true },
  });

  if (!lead) {
    return NextResponse.json({ error: "Invalid or expired unsubscribe link." }, { status: 404 });
  }

  await prisma.waitlistLead.update({
    where: { id: lead.id },
    data: {
      status: "UNSUBSCRIBED",
      marketingConsent: false,
      unsubscribedAt: new Date(),
    },
  });

  return NextResponse.json({ ok: true });
}
