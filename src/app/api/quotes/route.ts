import { NextRequest, NextResponse } from "next/server";
import {
  fetchQuotesDirectly,
  QuoteRequestItem,
} from "@/lib/quotesService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { holdings?: QuoteRequestItem[] };
    const holdings = Array.isArray(body?.holdings) ? body.holdings : [];
    const payload = await fetchQuotesDirectly(holdings);
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Quote fetch failed",
      },
      { status: 500 }
    );
  }
}
