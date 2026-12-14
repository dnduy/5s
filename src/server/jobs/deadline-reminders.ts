import { and, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { addDaysISO, fmtVN } from "@/lib/dates";
import { db, type DbOrTx } from "@/server/db";
import { cycleUnits, cycles, notifications, unitPlans, units } from "@/server/db/schema";
import { notifyInApp, unitUsersWithRoles } from "@/server/notify/notify";
import { readSetting } from "@/server/settings/get-setting";

export type PlanReminderStage = "before" | "due" | "overdue";

/**
 * Mốc nhắc hạn nộp kế hoạch (P09): trong `remind_before_days` ngày trước hạn, đúng ngày hạn, và một lần sau hạn.
 * Ngoài các mốc này không nhắc.
 */
export function planReminderStage(dueOn: string, runDate: string, remindBeforeDays: number): PlanReminderStage | null {
  if (runDate > dueOn) return "overdue";
  if (runDate === dueOn) return "due";
  if (runDate >= addDaysISO(dueOn, -remindBeforeDays)) return "before";
  return null;
}

const OPEN_PLAN = ["draft", "returned"] as const;

/**
 * Nhắc hạn nộp kế hoạch 5S cho trưởng đơn vị và đầu mối của đơn vị chưa nộp. Mỗi người nhận một thông báo
 * cho mỗi mốc của mỗi kỳ (dò trùng theo loại + đường dẫn), nên chạy lại trong ngày không gửi lặp.
 * Hạn tự đánh giá nhắc qua cảnh báo `late_self_assessment` của job cảnh báo (BR-29).
 */
export async function runDeadlineReminders(runDate: string, conn: DbOrTx = db) {
  const remindBeforeDays = await readSetting("remind_before_days", conn);
  const rows = await conn
    .select({
      cycleId: cycles.id,
      cycleName: cycles.name,
      dueOn: cycles.planDueOn,
      unitId: cycleUnits.unitId,
      unitName: units.name,
      planId: unitPlans.id,
      planStatus: unitPlans.status,
    })
    .from(cycles)
    .innerJoin(cycleUnits, eq(cycleUnits.cycleId, cycles.id))
    .innerJoin(units, eq(units.id, cycleUnits.unitId))
    .leftJoin(unitPlans, and(eq(unitPlans.cycleId, cycles.id), eq(unitPlans.unitId, cycleUnits.unitId)))
    .where(
      and(
        eq(cycles.status, "open"),
        isNotNull(cycles.planDueOn),
        lte(cycles.planDueOn, addDaysISO(runDate, remindBeforeDays)),
        gte(cycles.endsOn, runDate),
      ),
    );

  let sent = 0;
  for (const r of rows) {
    if (r.planStatus && !(OPEN_PLAN as readonly string[]).includes(r.planStatus)) continue;
    const stage = planReminderStage(r.dueOn!, runDate, remindBeforeDays);
    if (!stage) continue;
    const type = `deadline_plan_${stage}`;
    const link = r.planId ? `/plans/${r.planId}` : "/plans";
    const people = (await unitUsersWithRoles(conn, [r.unitId], ["unit_head", "unit_focal"])).map((p) => p.id);
    if (people.length === 0) continue;
    const already = await conn
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(inArray(notifications.userId, people), eq(notifications.type, type), eq(notifications.link, link)));
    const done = new Set(already.map((a) => a.userId));
    const to = people.filter((p) => !done.has(p));
    if (to.length === 0) continue;
    const due = fmtVN(r.dueOn);
    sent += await notifyInApp(conn, to, {
      type,
      title:
        stage === "overdue"
          ? `Kế hoạch 5S kỳ ${r.cycleName} của ${r.unitName} đã quá hạn nộp (${due})`
          : stage === "due"
            ? `Hôm nay là hạn nộp kế hoạch 5S kỳ ${r.cycleName}`
            : `Sắp đến hạn nộp kế hoạch 5S kỳ ${r.cycleName} (${due})`,
      body: `${r.unitName} chưa nộp kế hoạch. Mở Kế hoạch đơn vị để hoàn thiện và nộp cho Ban Điều phối.`,
      link,
    });
  }
  return { sent };
}
