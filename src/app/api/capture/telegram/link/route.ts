import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit } from "@/lib/ratelimit";
import { issueTelegramLinkToken, type TelegramLinkStore } from "@/lib/telegramLink";

export const dynamic = "force-dynamic";

function createPrismaTelegramLinkStore(): TelegramLinkStore {
  return {
    async invalidateUserTokens(userId, now) {
      await prisma.telegramLinkToken.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: now },
      });
    },
    async insertToken({ userId, tokenHash, expiresAt }) {
      await prisma.telegramLinkToken.create({
        data: { userId, tokenHash, expiresAt },
      });
    },
    async consumeTokenAtomically() {
      throw new Error("Use webhook redemption");
    },
    async upsertTelegramLink() {
      throw new Error("Use webhook redemption");
    },
  };
}

export async function POST() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const userId = session.user.id;

    const { allowed } = await checkDistributedRateLimit({
      key: `telegram-link-gen:${userId}`,
      limit: 5,
      windowMs: 10 * 60_000,
      failClosed: true,
    });
    if (!allowed) {
      return NextResponse.json(
        { error: "Too many link code requests. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const issued = await issueTelegramLinkToken(
      createPrismaTelegramLinkStore(),
      userId
    );

    return NextResponse.json({
      code: issued.code,
      expiresAt: issued.expiresAt.toISOString(),
    });
  } catch (error) {
    console.error("Failed to generate Telegram link token:", error);
    return NextResponse.json(
      { error: "Failed to generate Telegram link code" },
      { status: 500 }
    );
  }
}
