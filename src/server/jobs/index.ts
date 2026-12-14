// Điểm nạp các handler job. Các giai đoạn sau import module đăng ký handler tại đây.
import { dispatchPendingEmails } from "@/server/notify/email";
import { isSweepCursor, runAlertSweep } from "./alert-sweep";
import { runDeadlineReminders } from "./deadline-reminders";
import { registerJob } from "./runner";
import { runWeeklyReport } from "./weekly-report";
import { db } from "@/server/db";
import { runForecastJob } from "@/server/services/forecast";

registerJob("alerts", async (ctx) => {
  const r = await runAlertSweep(ctx.runDate, {
    cursor: isSweepCursor(ctx.cursor) ? ctx.cursor : null,
    saveCursor: ctx.saveCursor,
  });
  if (r.done) await runDeadlineReminders(ctx.runDate);
  await dispatchPendingEmails();
  return { processed: r.processed, done: r.done, cursor: r.done ? undefined : r.cursor };
});

// docs/07 mục 4: 02:00 hằng ngày. Một transaction: dự báo cũ được thay trọn vẹn hoặc giữ nguyên.
registerJob("forecast", async () => {
  const r = await db.transaction((tx) => runForecastJob(tx));
  return { processed: r.processed, done: true };
});

registerJob("weekly-report", async (ctx) => {
  const r = await runWeeklyReport(ctx.runDate);
  await dispatchPendingEmails();
  return { processed: r.processed, done: true };
});

export { runJob, isJobName, JOB_NAMES, registerJob } from "./runner";
