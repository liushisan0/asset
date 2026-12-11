import { NextRequest, NextResponse } from "next/server";
import {
  getUserBySessionToken,
  getUserPortfolio,
  saveUserPortfolio,
} from "@/lib/db";
import { getSessionTokenFromRequest } from "@/lib/authCookie";
import { PortfolioState } from "@/types/asset";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = getSessionTokenFromRequest(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "未登录" },
      { status: 401 }
    );
  }
  const portfolio = getUserPortfolio(user.id);
  return NextResponse.json({
    ok: true,
    state: portfolio.state,
    updatedAt: portfolio.updatedAt,
    version: portfolio.version,
  });
}

export async function PUT(req: NextRequest) {
  const token = getSessionTokenFromRequest(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "未登录" },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as { state?: PortfolioState };
    if (!body?.state || !Array.isArray(body.state.holdings)) {
      return NextResponse.json(
        { ok: false, error: "无效的资产数据格式" },
        { status: 400 }
      );
    }

    const saved = saveUserPortfolio(user.id, body.state);
    return NextResponse.json({
      ok: true,
      updatedAt: saved.updatedAt,
      version: saved.version,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "保存失败",
      },
      { status: 500 }
    );
  }
}
