import { NextRequest, NextResponse } from "next/server";
import {
  executeJianguoyunDirectly,
  JianguoyunRequestPayload,
} from "@/lib/jianguoyunService";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as JianguoyunRequestPayload;
    const result = await executeJianguoyunDirectly(body);
    const { status, ...json } = result;
    return NextResponse.json(json, { status });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "坚果云请求异常",
      },
      { status: 500 }
    );
  }
}
