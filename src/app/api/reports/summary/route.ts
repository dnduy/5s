import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/server/authz/actor";
import { db } from "@/server/db";
import { SummaryPdf } from "@/server/reports/summary-pdf";
import { reportData } from "@/server/services/reports";
import { errorResponse, fileResponse } from "../_respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Báo cáo tổng kết kỳ dạng PDF. */
export async function GET(req: NextRequest) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  try {
    const d = await reportData(db, actor, req.nextUrl.searchParams.get("cycle"));
    if (!d) return NextResponse.json({ error: "Chưa có kỳ nào đã đóng" }, { status: 404 });
    return fileResponse(await new SummaryPdf(d).render(), true);
  } catch (e) {
    return errorResponse(e, "summary report");
  }
}
