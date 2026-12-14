import { and, desc, eq, lt } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import { assessments, cycles } from "@/server/db/schema";

/**
 * PreviousPeriodResolver (BR-05): khu vực đã có phiếu chính thức ở kỳ liền trước chưa.
 * Kỳ liền trước = chu kỳ đã đóng, cùng loại kỳ, kết thúc trước ngày bắt đầu kỳ này.
 * "Phiếu chính thức" = phiếu có `is_official = true` (gắn khi đóng kỳ ở P08). Chưa có kỳ trước
 * hoặc kỳ trước không có phiếu chính thức thì tiêu chí "so với kỳ trước" được đặt N/A tự động.
 */
export async function previousCycle(conn: DbOrTx, cycleId: string) {
  const cur = await conn.query.cycles.findFirst({ where: eq(cycles.id, cycleId) });
  if (!cur) return null;
  const [prev] = await conn
    .select()
    .from(cycles)
    .where(and(eq(cycles.status, "closed"), eq(cycles.periodType, cur.periodType), lt(cycles.endsOn, cur.startsOn)))
    .orderBy(desc(cycles.endsOn))
    .limit(1);
  return prev ?? null;
}

export async function hasOfficialPrevious(conn: DbOrTx, areaId: string, cycleId: string): Promise<boolean> {
  const prev = await previousCycle(conn, cycleId);
  if (!prev) return false;
  const [row] = await conn
    .select({ id: assessments.id })
    .from(assessments)
    .where(and(eq(assessments.cycleId, prev.id), eq(assessments.areaId, areaId), eq(assessments.isOfficial, true)))
    .limit(1);
  return Boolean(row);
}
