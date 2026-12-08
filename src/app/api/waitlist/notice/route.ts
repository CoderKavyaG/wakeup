import { NextRequest, NextResponse } from "next/server";
import { getPublicAppOrigin } from "@/lib/email/resend";
import {
  WK_NOTICE_COOKIE,
  verifyNoticeCookieValue,
} from "@/lib/waitlistSession";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t");
  const parsed = verifyNoticeCookieValue(token);
  const origin = getPublicAppOrigin();
  const redirectRes = NextResponse.redirect(`${origin}/`, { status: 302 });

  if (parsed && token) {
    redirectRes.cookies.set(WK_NOTICE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 10,
      secure: process.env.NODE_ENV === "production",
    });
  }

  return redirectRes;
}
