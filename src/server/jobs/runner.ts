import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { jobRuns } from "@/server/db/schema";
import { logger } from "@/lib/logger";

export const JOB_NAMES = ["alerts", "forecast", "weekly-report"] as const;
export type JobName = (typeof JOB_NAMES)[number];

export interface JobContext {
  runDate: string;
  cursor: unknown;
  /** Lưu con trỏ khi gần hết thời gian, lần sau chạy tiếp. */
  saveCursor: (cursor: unknown, processed: number) => Promise<void>;
}
export interface JobResult {
  processed: number;
  done: boolean;
  cursor?: unknown;
}
export type JobHandler = (ctx: JobContext) => Promise<JobResult>;

const handlers = new Map<JobName, JobHandler>();

/** Đăng ký handler cho job (các giai đoạn sau gọi hàm này). */
export function registerJob(name: JobName, handler: JobHandler) {
  handlers.set(name, handler);
}

export function isJobName(s: string): s is JobName {
  return (JOB_NAMES as readonly string[]).includes(s);
}

/** Chạy job idempotent theo (job, run_date): đã xong thì bỏ qua; đang dở thì chạy tiếp từ con trỏ. */
export async function runJob(name: JobName, runDate: string): Promise<{ status: string; processed: number }> {
  await db.insert(jobRuns).values({ job: name, runDate, status: "running" }).onConflictDoNothing();
  const run = await db.query.jobRuns.findFirst({ where: and(eq(jobRuns.job, name), eq(jobRuns.runDate, runDate)) });
  if (!run) throw new Error("Không tạo được job_runs");
  if (run.status === "done") return { status: "skipped", processed: run.processed };

  const handler = handlers.get(name);
  try {
    await db.update(jobRuns).set({ status: "running", error: null }).where(eq(jobRuns.id, run.id));
    const result: JobResult = handler
      ? await handler({
          runDate,
          cursor: run.cursor,
          saveCursor: async (cursor, processed) => {
            await db.update(jobRuns).set({ cursor, processed }).where(eq(jobRuns.id, run.id));
          },
        })
      : { processed: 0, done: true };
    await db
      .update(jobRuns)
      .set({
        status: result.done ? "done" : "running",
        processed: run.processed + result.processed,
        cursor: result.cursor ?? null,
        finishedAt: result.done ? new Date() : null,
      })
      .where(eq(jobRuns.id, run.id));
    return { status: result.done ? "done" : "partial", processed: result.processed };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Job lỗi", { job: name, runDate, message });
    await db.update(jobRuns).set({ status: "failed", error: message }).where(eq(jobRuns.id, run.id));
    return { status: "failed", processed: 0 };
  }
}
