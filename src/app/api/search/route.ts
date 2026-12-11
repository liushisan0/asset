import { NextRequest, NextResponse } from "next/server";
import { searchAssetsDirectly } from "@/lib/searchService";

export const dynamic = "force-dynamic";

export type { SearchResultItem } from "@/lib/searchService";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const catFilter = searchParams.get("cat") ?? "ALL";

  const data = await searchAssetsDirectly(q, catFilter);
  return NextResponse.json(data);
}
