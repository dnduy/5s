import { and, eq, inArray } from "drizzle-orm";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areaAssignments, areas, criteriaSets, cycles, dailyLogs, unitPlans, units } from "@/server/db/schema";
import { loadActor } from "@/server/authz/actor";
import { createCycle, openCycle, requiredAreaTypes, setCycleCriteriaSets } from "@/server/services/cycles";
import { addSchedule, submitPlan } from "@/server/services/plans";
import { readSetting } from "@/server/settings/get-setting";
import { DEMO_CRITERIA_VERSION, DEMO_PREFIX } from "./demo-criteria";

export const DEMO_CYCLE_CODE = "DEMO-2026-2027-HK1";

/**
 * DỮ LIỆU MẪU P03: một chu kỳ đang mở dùng 9 bộ tiêu chí mẫu, người phụ trách các khu vực Khoa Nhiệt,
 * kế hoạch Khoa Nhiệt đã nộp chờ duyệt, vài nhật ký 5 phút. Bỏ qua nếu đã có.
 */
export async function seedDemoCycle(
  conn: DbOrTx,
  ids: { coordinator?: string; unit_focal?: string; member?: string },
): Promise<boolean> {
  if (!ids.coordinator || !ids.unit_focal || !ids.member) return false;
  if (await conn.query.cycles.findFirst({ where: eq(cycles.code, DEMO_CYCLE_CODE) })) return false;
  const coord = await loadActor(conn, ids.coordinator);
  const focal = await loadActor(conn, ids.unit_focal);
  if (!coord || !focal) return false;
  const today = todayVN();
  const startsOn = addDaysISO(today, -14);

  const nhiet = await conn.query.units.findFirst({ where: eq(units.code, "K-NHIET") });
  const nhietAreas = nhiet ? await conn.select().from(areas).where(eq(areas.unitId, nhiet.id)) : [];
  for (const a of nhietAreas) {
    await conn.insert(areaAssignments).values({
      areaId: a.id,
      userId: a.code.endsWith("XUONG") ? ids.member : ids.unit_focal,
      effectiveFrom: addDaysISO(startsOn, -30),
      assignedBy: ids.coordinator,
    });
  }

  const unitRows = await conn.selectDistinct({ id: areas.unitId }).from(areas).where(eq(areas.isActive, true));
  const cycle = await createCycle(conn, coord, {
    code: DEMO_CYCLE_CODE,
    name: `${DEMO_PREFIX} Học kỳ 1 năm học 2026-2027`,
    periodType: "semester",
    semesterPhase: "early",
    startsOn,
    endsOn: addDaysISO(startsOn, 120),
    feedbackWindowDays: 5,
    unitIds: unitRows.map((u) => u.id),
  });
  await conn.update(cycles).set({ isDemo: true }).where(eq(cycles.id, cycle.id));
  const types = await requiredAreaTypes(conn, cycle.id);
  const sets = await conn
    .select()
    .from(criteriaSets)
    .where(and(eq(criteriaSets.versionLabel, DEMO_CRITERIA_VERSION), inArray(criteriaSets.areaTypeId, types.map((t) => t.id))));
  await setCycleCriteriaSets(conn, coord, cycle.id, Object.fromEntries(sets.map((s) => [s.areaTypeId, s.id])));
  await openCycle(conn, coord, cycle.id);

  if (nhiet && nhietAreas.length) {
    const plan = await conn.query.unitPlans.findFirst({
      where: and(eq(unitPlans.cycleId, cycle.id), eq(unitPlans.unitId, nhiet.id)),
    });
    if (plan) {
      const xuong = nhietAreas.find((a) => a.code.endsWith("XUONG")) ?? nhietAreas[0]!;
      await addSchedule(conn, focal, plan.id, { areaId: xuong.id, kind: "self_clean", scheduledOn: addDaysISO(startsOn, 4), repeatWeekly: true, note: "Tổng vệ sinh cuối tuần" });
      for (const a of nhietAreas)
        await addSchedule(conn, focal, plan.id, { areaId: a.id, kind: "self_check", scheduledOn: addDaysISO(startsOn, 25) });
      await submitPlan(conn, focal, plan.id, { note: `${DEMO_PREFIX} Kế hoạch mẫu, chờ Trưởng khoa duyệt.` });
    }
    const items = await readSetting("daily_log_items", conn);
    const xuong = nhietAreas.find((a) => a.code.endsWith("XUONG"));
    if (xuong)
      for (let i = 1; i <= 3; i++)
        for (const session of ["start", "end"] as const)
          await conn.insert(dailyLogs).values({
            areaId: xuong.id,
            userId: ids.member,
            logDate: addDaysISO(today, -i),
            session,
            checkedItems: items.map((item, k) => ({ item, ok: !(i === 2 && k === 0) })),
            note: i === 2 && session === "end" ? `${DEMO_PREFIX} Lối đi còn để thùng vật tư, đã dọn.` : null,
          });
  }
  return true;
}
