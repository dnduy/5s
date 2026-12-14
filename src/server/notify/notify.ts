import { and, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import { notifications, roles, user, userRoles } from "@/server/db/schema";
import type { RoleCode } from "@/lib/labels";

export interface NotificationPayload {
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

/** Ghi thông báo in-app (kênh chính thức, BR-31). Email và Zalo bổ sung ở P06. */
export async function notifyInApp(tx: DbOrTx, userIds: string[], p: NotificationPayload): Promise<number> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length === 0) return 0;
  await tx.insert(notifications).values(
    ids.map((userId) => ({ userId, type: p.type, title: p.title, body: p.body ?? null, link: p.link ?? null })),
  );
  return ids.length;
}

/** Người dùng đang hoạt động của một đơn vị có một trong các vai trò. */
export async function unitUsersWithRoles(conn: DbOrTx, unitIds: string[], roleCodes: RoleCode[]): Promise<{ id: string; unitId: string }[]> {
  if (unitIds.length === 0) return [];
  const rows = await conn
    .selectDistinct({ id: user.id, unitId: user.unitId })
    .from(user)
    .innerJoin(userRoles, eq(userRoles.userId, user.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(inArray(user.unitId, unitIds), inArray(roles.code, roleCodes), eq(user.isActive, true)));
  return rows.filter((r): r is { id: string; unitId: string } => !!r.unitId);
}

/** Người dùng đang hoạt động có vai trò toàn trường (vd coordinator). */
export async function usersWithRoles(conn: DbOrTx, roleCodes: RoleCode[]): Promise<string[]> {
  const rows = await conn
    .selectDistinct({ id: user.id })
    .from(user)
    .innerJoin(userRoles, eq(userRoles.userId, user.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(inArray(roles.code, roleCodes), eq(user.isActive, true)));
  return rows.map((r) => r.id);
}
