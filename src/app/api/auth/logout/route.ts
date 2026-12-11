import { NextRequest, NextResponse } from "next/server";
import { deleteSession } from "@/lib/db";
import {
  clearSessionCookie,
  getSessionTokenFromRequest,
} from "@/lib/authCookie";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const token = getSessionTokenFromRequest(req);
  deleteSession(token);
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
