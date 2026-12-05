import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Public password registration is disabled. Sign in with Google." },
    { status: 410 }
  );
}

export async function GET() {
  return NextResponse.json(
    { error: "Public password registration is disabled." },
    { status: 410 }
  );
}
