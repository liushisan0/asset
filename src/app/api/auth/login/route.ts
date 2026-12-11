import { NextRequest, NextResponse } from "next/server";
import {
  authenticateUser,
  createSession,
  getUserPortfolio,
} from "@/lib/db";
import { attachSessionCookie } from "@/lib/authCookie";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
    };
    const username = (body.username ?? "").trim();
    const password = body.password ?? "";

    if (!username || !password) {
      return NextResponse.json(
        { ok: false, error: "请输入用户名和密码" },
        { status: 400 }
      );
    }

    const user = authenticateUser(username, password);
    if (!user) {
      return NextResponse.json(
        { ok: false, error: "用户名或密码错误" },
        { status: 401 }
      );
    }

    const { token, expiresAt } = createSession(user.id);
    const portfolio = getUserPortfolio(user.id);

    const res = NextResponse.json({
      ok: true,
      user,
      portfolio: portfolio.state,
      updatedAt: portfolio.updatedAt,
      version: portfolio.version,
    });
    attachSessionCookie(res, token, expiresAt);
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "登录失败",
      },
      { status: 500 }
    );
  }
}
