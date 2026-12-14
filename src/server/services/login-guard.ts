import { and, eq, sql } from "drizzle-orm";
import { db, type DbOrTx } from "@/server/db";
import { user } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import { readSetting } from "@/server/settings/get-setting";

export interface FailedLoginResult {
  count: number;
  locked: boolean;
}

/**
 * Ghi một lần đăng nhập sai (P12). Đủ `login_max_failed` lần liên tiếp thì khóa tài khoản
 * (is_active = false, quản trị mở lại ở màn hình Người dùng). Đăng nhập đúng đặt lại bộ đếm
 * (hook tạo session trong src/server/auth). Email không tồn tại thì bỏ qua, không lộ thông tin.
 */
export async function recordFailedLogin(
  email: string,
  meta: { ip?: string | null; userAgent?: string | null } = {},
  conn: DbOrTx = db,
): Promise<FailedLoginResult | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  return conn.transaction(async (tx) => {
    const [u] = await tx
      .update(user)
      .set({ failedLoginCount: sql`${user.failedLoginCount} + 1` })
      .where(eq(sql`lower(${user.email})`, normalized))
      .returning({ id: user.id, count: user.failedLoginCount, isActive: user.isActive });
    if (!u) return null;
    const max = await readSetting("login_max_failed", tx);
    if (max > 0 && u.count >= max && u.isActive) {
      const locked = await tx
        .update(user)
        .set({ isActive: false })
        .where(and(eq(user.id, u.id), eq(user.isActive, true)))
        .returning({ id: user.id });
      if (locked.length > 0) {
        await auditLog(tx, {
          userId: null,
          action: "lock",
          type: "user",
          id: u.id,
          before: { isActive: true },
          after: { isActive: false, reason: "failed_login", failedLoginCount: u.count },
          ip: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
        });
        return { count: u.count, locked: true };
      }
    }
    return { count: u.count, locked: !u.isActive };
  });
}
