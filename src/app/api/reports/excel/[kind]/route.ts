import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/server/authz/actor";
import { db } from "@/server/db";
import { CorrectiveExcel, EXCEL_KINDS, RankingExcel, RedTagsExcel, ScoresExcel, type ExcelKind } from "@/server/reports/excel";
import { correctiveRowsFor, redTagRowsFor, reportData } from "@/server/services/reports";
import { errorResponse, fileResponse } from "../../_respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Xuất Excel kỳ đã đóng: bảng điểm, xếp hạng, khắc phục, thẻ đỏ. Đơn vị chỉ nhận dữ liệu đơn vị mình. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ kind: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { kind } = await ctx.params;
  if (!EXCEL_KINDS.includes(kind as ExcelKind)) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  try {
    const d = await reportData(db, actor, req.nextUrl.searchParams.get("cycle"));
    if (!d) return NextResponse.json({ error: "Chưa có kỳ nào đã đóng" }, { status: 404 });
    const unitId = d.scope.kind === "unit" ? d.scope.unitId : undefined;
    const exporter =
      kind === "scores"
        ? new ScoresExcel(d)
        : kind === "ranking"
          ? new RankingExcel(d)
          : kind === "corrective"
            ? new CorrectiveExcel(d, await correctiveRowsFor(db, d.cycle.id, unitId))
            : new RedTagsExcel(d, await redTagRowsFor(db, d.cycle, unitId));
    return fileResponse(await exporter.render());
  } catch (e) {
    return errorResponse(e, "excel report");
  }
}
