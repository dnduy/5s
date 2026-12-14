import { ZodError } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { afterCommitEmails } from "@/server/notify/email";

/** Bọc service: AppError/ZodError → thông báo tiếng Việt; lỗi khác ghi log, trả thông báo chung. */
export async function runAction<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    // Email là kênh bổ trợ: gửi sau khi thao tác đã commit, lỗi không làm hỏng thao tác (BR-31).
    afterCommitEmails();
    return { ok: true, data };
  } catch (e) {
    if (e instanceof AppError) {
      const issues = "issues" in e && Array.isArray(e.issues) ? (e.issues as string[]) : undefined;
      return { ok: false, error: e.message, issues };
    }
    if (e instanceof ZodError) {
      const issues = e.issues.map((i) => i.message);
      return { ok: false, error: issues[0] ?? "Dữ liệu không hợp lệ.", issues };
    }
    // Lớp bảo vệ ở DB (RAISE EXCEPTION, mã P0001) mang sẵn thông báo tiếng Việt.
    const dbMsg = guardMessage(e);
    if (dbMsg) return { ok: false, error: dbMsg };
    // redirect()/notFound() của Next.js phải được ném tiếp.
    if (e && typeof e === "object" && "digest" in e && typeof (e as { digest: unknown }).digest === "string") throw e;
    logger.error("action_failed", { err: e instanceof Error ? e.message : String(e) });
    return { ok: false, error: "Có lỗi xảy ra, vui lòng thử lại. Nếu lặp lại, báo quản trị hệ thống." };
  }
}

/** Đọc FormData thành object; trường lặp lại (checkbox nhiều lựa chọn) thành mảng khi có hậu tố []. */
export function formToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (typeof v !== "string") continue;
    if (k.endsWith("[]")) {
      const key = k.slice(0, -2);
      out[key] = [...((out[key] as string[]) ?? []), v];
    } else out[k] = v;
  }
  return out;
}

/** Lấy thông báo từ trigger bảo vệ của Postgres (mã P0001), kể cả khi bị Drizzle bọc trong `cause`. */
export function guardMessage(e: unknown): string | null {
  for (let cur = e, i = 0; cur && typeof cur === "object" && i < 4; cur = (cur as { cause?: unknown }).cause, i++) {
    const c = cur as { code?: unknown; message?: unknown };
    if (c.code === "P0001" && typeof c.message === "string") return c.message;
  }
  return null;
}
