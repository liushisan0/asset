import { NextRequest, NextResponse } from "next/server";
import { getUserBySessionToken, getUserPortfolio } from "@/lib/db";
import { getSessionTokenFromRequest } from "@/lib/authCookie";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = getSessionTokenFromRequest(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    return NextResponse.json({ ok: true, authenticated: false, user: null });
  }

  const portfolio = getUserPortfolio(user.id);
  return NextResponse.json({
    ok: true,
    authenticated: true,
    user,
    portfolio: portfolio.state,
    updatedAt: portfolio.updatedAt,
    version: portfolio.version,
  });
}
