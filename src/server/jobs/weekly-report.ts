import { and, count, eq, isNull } from "drizzle-orm";
import { fmtVN } from "@/lib/dates";
import { severityLabels } from "@/lib/labels";
import { db, type DbOrTx } from "@/server/db";
import { alertRecipients, alerts } from "@/server/db/schema";
import { notifyInApp, usersWithRoles } from "@/server/notify/notify";
import { overdueSince } from "@/server/services/corrective";
import { readSetting } from "@/server/settings/get-setting";

/**
 * Báo cáo tuần (thứ Hai 07:00): việc quá hạn từ mốc leo thang cuối (mặc định 7 ngày) và số cảnh báo
 * đã leo thang còn mở. Gửi Ban Điều phối và Lãnh đạo (BR-27).
 */
export async function buildWeeklyReport(runDate: string, conn: DbOrTx = db) {
  const esc = await readSetting("escalate_after_days", conn);
  const last = Math.max(...esc, 0);
  const overdue = await overdueSince(conn, runDate, last);
  const [escOpen] = await conn.select({ n: count() }).from(alerts).where(and(eq(alerts.status, "open"), eq(alerts.level, "escalated")));
  const [unread] = await conn
    .select({ n: count() })
    .from(alertRecipients)
    .innerJoin(alerts, eq(alerts.id, alertRecipients.alertId))
    .where(and(eq(alerts.status, "open"), isNull(alertRecipients.readAt)));
  const lines = overdue
    .slice(0, 15)
    .map((o) => `- ${o.code} ${severityLabels[o.severity]}, ${o.areaName} (${o.unitName}), hạn ${fmtVN(o.dueOn)}`);
  if (overdue.length > 15) lines.push(`- và ${overdue.length - 15} việc khác.`);
  return {
    overdueCount: overdue.length,
    escalatedOpen: escOpen?.n ?? 0,
    unreadRecipients: unread?.n ?? 0,
    minDays: last,
    body: [
      `Việc khắc phục quá hạn từ ${last} ngày trở lên: ${overdue.length}.`,
      `Cảnh báo đã leo thang còn mở: ${escOpen?.n ?? 0}. Lượt nhận chưa bấm Đã đọc: ${unread?.n ?? 0}.`,
      ...lines,
    ].join("\n"),
  };
}

export async function runWeeklyReport(runDate: string, conn: DbOrTx = db) {
  const r = await buildWeeklyReport(runDate, conn);
  const to = await usersWithRoles(conn, ["coordinator", "leadership"]);
  await notifyInApp(conn, to, {
    type: "weekly_report",
    title: `Báo cáo tuần 5S ngày ${fmtVN(runDate)}: ${r.overdueCount} việc quá hạn từ ${r.minDays} ngày`,
    body: r.body,
    link: "/corrective?view=overdue",
  });
  return { processed: to.length, report: r };
}
