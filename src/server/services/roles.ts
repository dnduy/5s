import { and, eq, inArray } from "drizzle-orm";
import { ROLE_CODES, type RoleCode } from "@/lib/labels";
import { ValidationError } from "@/lib/errors";
import type { DbOrTx } from "@/server/db";
import { roles, userRoles } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";

export async function userRoleCodes(conn: DbOrTx, userId: string): Promise<RoleCode[]> {
  const rows = await conn
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, userId));
  return rows.map((r) => r.code as RoleCode).sort();
}

/** Gán thêm một vai trò (idempotent). Dùng cho seed và script tạo quản trị. */
export async function grantRoleByCode(conn: DbOrTx, userId: string, role: string, grantedBy: string | null = null) {
  const r = await conn.query.roles.findFirst({ where: eq(roles.code, role) });
  if (!r) throw new ValidationError(`Không có vai trò ${role}.`);
  await conn.insert(userRoles).values({ userId, roleId: r.id, grantedBy }).onConflictDoNothing();
}

/**
 * Đặt lại toàn bộ vai trò của người dùng, ghi audit role_change với danh sách trước/sau (docs/05 mục 4).
 * Trả về cảnh báo nếu vừa là quản trị vừa là Ban Điều phối (không chặn).
 */
export async function setUserRoles(
  tx: DbOrTx,
  actorId: string,
  userId: string,
  next: readonly string[],
): Promise<{ warnings: string[] }> {
  const wanted = [...new Set(next)].filter((c): c is RoleCode => (ROLE_CODES as readonly string[]).includes(c)).sort();
  const before = await userRoleCodes(tx, userId);
  const same = before.length === wanted.length && before.every((c, i) => c === wanted[i]);
  if (!same) {
    const all = await tx.select().from(roles);
    const id = new Map(all.map((r) => [r.code, r.id]));
    const removeIds = before.filter((c) => !wanted.includes(c)).map((c) => id.get(c)!);
    if (removeIds.length)
      await tx.delete(userRoles).where(and(eq(userRoles.userId, userId), inArray(userRoles.roleId, removeIds)));
    for (const c of wanted.filter((c) => !before.includes(c))) {
      await tx.insert(userRoles).values({ userId, roleId: id.get(c)!, grantedBy: actorId }).onConflictDoNothing();
    }
    await auditLog(tx, {
      userId: actorId,
      action: "role_change",
      type: "user",
      id: userId,
      before: { roles: before },
      after: { roles: wanted },
    });
  }
  const warnings: string[] = [];
  if (wanted.includes("admin") && wanted.includes("coordinator"))
    warnings.push("Người này vừa là Quản trị hệ thống vừa là Ban Điều phối 5S. Nên tách hai vai trò cho hai người khác nhau.");
  return { warnings };
}
