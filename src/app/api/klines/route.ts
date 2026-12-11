import { NextRequest, NextResponse } from "next/server";
import { AssetCategory } from "@/types/asset";
import {
  AdjustMode,
  fetchKlinesDirectly,
  KlinePeriod,
} from "@/lib/klinesService";

export const dynamic = "force-dynamic";

export type { AdjustMode, CandlePoint, KlinePeriod } from "@/lib/klinesService";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const symbol = searchParams.get("symbol") ?? "";
  const category = (searchParams.get("category") ?? "A_SHARE") as AssetCategory;
  const period = (searchParams.get("period") ?? "day") as KlinePeriod;
  const fq = (searchParams.get("fq") ?? "qfq") as AdjustMode;

  const candles = await fetchKlinesDirectly(symbol, category, period, fq);

  return NextResponse.json({
    ok: true,
    symbol,
    category,
    period,
    fq,
    candles,
  });
}
