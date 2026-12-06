import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import {
  generateSecureToken,
  hashToken,
  isValidWaitlistEmail,
  normalizeWaitlistEmail,
  sanitizeAttribution,
} from "@/lib/waitlistTokens";
import { getPublicAppOrigin, sendAndRecordEmail } from "@/lib/email/resend";
import { renderWaitlistVerificationEmail } from "@/lib/email/templates";

export const dynamic = "force-dynamic";

const GENERIC_SUCCESS_MESSAGE =
  "Check your inbox for a confirmation link to complete your waitlist signup.";

function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = await checkDistributedRateLimit({
      key: `waitlist-signup-ip:${ip}`,
      limit: 10,
      windowMs: 10 * 60_000,
    });
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again shortly." },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    // Honeypot bot trap
    if (typeof body.website === "string" && body.website.trim().length > 0) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    if (!isValidWaitlistEmail(body.email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const email = normalizeWaitlistEmail(body.email);
    const emailLimit = await checkDistributedRateLimit({
      key: `waitlist-signup-email:${email}`,
      limit: 5,
      windowMs: 60 * 60_000,
    });
    if (!emailLimit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts for this email. Please check your inbox or wait." },
        { status: 429 }
      );
    }

    const attribution = sanitizeAttribution(body as Record<string, unknown>);
    const marketingConsent = body.marketingConsent !== false;
    const rawVerifyToken = generateSecureToken();
    const verifyTokenHash = hashToken(rawVerifyToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const existing = await prisma.waitlistLead.findUnique({
      where: { email },
      select: {
        id: true,
        status: true,
        confirmedAt: true,
        bouncedAt: true,
        complainedAt: true,
      },
    });

    // Never reveal subscriber existence or send to suppressed/already-confirmed leads
    if (existing && (existing.bouncedAt || existing.complainedAt)) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
    }

    if (
      existing &&
      (existing.status === "CONFIRMED" ||
        existing.status === "INVITED" ||
        existing.status === "ACTIVATED")
    ) {
      return NextResponse.json({
        ok: true,
        alreadyConfirmed: true,
        message: GENERIC_SUCCESS_MESSAGE,
      });
    }

    const rawUnsubToken = generateSecureToken();
    const unsubTokenHash = hashToken(rawUnsubToken);

    const lead = await prisma.$transaction(async (tx) => {
      const targetLead = existing
        ? await tx.waitlistLead.update({
            where: { id: existing.id },
            data: {
              status: "PENDING_VERIFICATION",
              marketingConsent,
              unsubscribedAt: null,
              unsubscribeTokenHash: unsubTokenHash,
              ...attribution,
            },
          })
        : await tx.waitlistLead.create({
            data: {
              email,
              status: "PENDING_VERIFICATION",
              marketingConsent,
              unsubscribeTokenHash: unsubTokenHash,
              ...attribution,
            },
          });

      await tx.waitlistVerificationToken.create({
        data: {
          leadId: targetLead.id,
          tokenHash: verifyTokenHash,
          expiresAt,
        },
      });

      return targetLead;
    });

    const origin = getPublicAppOrigin();
    const verifyUrl = `${origin}/waitlist/verify?token=${encodeURIComponent(rawVerifyToken)}`;
    const unsubscribeUrl = `${origin}/waitlist/unsubscribe?token=${encodeURIComponent(rawUnsubToken)}`;
    const rendered = renderWaitlistVerificationEmail({ verifyUrl, unsubscribeUrl });

    await sendAndRecordEmail({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      templateKey: "waitlist_verification",
      leadId: lead.id,
      idempotencyKey: `waitlist-verify:${lead.id}:${verifyTokenHash.slice(0, 16)}`,
      unsubscribeUrl,
    });

    return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE });
  } catch (err) {
    console.error("[/api/waitlist] error:", err);
    return NextResponse.json(
      { error: "Unable to process waitlist signup right now." },
      { status: 500 }
    );
  }
}
