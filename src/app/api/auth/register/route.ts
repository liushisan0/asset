import { NextRequest, NextResponse } from "next/server";
import {
  createSession,
  createUser,
  findUserByUsername,
  getUserPortfolio,
} from "@/lib/db";
import { attachSessionCookie } from "@/lib/authCookie";
import { PortfolioState } from "@/types/asset";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      username?: string;
      password?: string;
      initialState?: PortfolioState;
    };
    const username = (body.username ?? "").trim();
    const password = body.password ?? "";

    if (username.length < 2 || username.length > 32) {
      return NextResponse.json(
        { ok: false, error: "用户名长度需在 2 到 32 个字符之间" },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { ok: false, error: "密码至少需要 6 位" },
        { status: 400 }
      );
    }
    if (findUserByUsername(username)) {
      return NextResponse.json(
        { ok: false, error: "该用户名已被注册，请直接登录或更换用户名" },
        { status: 409 }
      );
    }

    const user = createUser(username, password, body.initialState);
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
        error: err instanceof Error ? err.message : "注册失败",
      },
      { status: 500 }
    );
  }
}
