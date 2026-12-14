import { and, desc, eq, lt } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import { cycles } from "@/server/db/schema";

/**
 * PreviousPeriodResolver (BR-05): khu vực đã có phiếu chính thức ở kỳ liền trước chưa.
 * Kỳ liền trước = chu kỳ đã đóng, cùng loại kỳ, kết thúc trước ngày bắt đầu kỳ này.
 * Kết quả chính thức (cycle_results) có từ P08; trước đó luôn trả false, nghĩa là
 * tiêu chí "so với kỳ trước" được đặt N/A tự động ở kỳ đầu tiên.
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

/** P08 thay phần thân bằng truy vấn cycle_results của kỳ trước. */
export async function hasOfficialPrevious(conn: DbOrTx, _areaId: string, cycleId: string): Promise<boolean> {
  const prev = await previousCycle(conn, cycleId);
  if (!prev) return false;
  return false;
}
