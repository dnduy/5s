import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import type { PermissionScope, RoleCode } from "@/lib/labels";
import { auth } from "@/server/auth";
import { db, type DbOrTx } from "@/server/db";
import { permissions, rolePermissions, roles, user, userRoles } from "@/server/db/schema";
import { mergeScopes } from "./permissions";

export interface Actor {
  id: string;
  name: string;
  email: string;
  unitId: string | null;
  mustChangePassword: boolean;
  auditorCertifiedAt: Date | null;
  roles: RoleCode[];
  /** permission code → phạm vi rộng nhất (global > unit > assigned). */
  perms: Map<string, PermissionScope>;
}

/** Nạp người dùng kèm vai trò và quyền (dùng cả trong test). Trả null nếu không tồn tại hoặc bị khóa. */
export async function loadActor(conn: DbOrTx, userId: string): Promise<Actor | null> {
  const u = await conn.query.user.findFirst({ where: eq(user.id, userId) });
  if (!u || !u.isActive) return null;
  const roleRows = await conn
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, userId));
  const permRows = await conn
    .select({ permission: permissions.code, scope: rolePermissions.scope })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(userRoles.userId, userId));
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    unitId: u.unitId,
    mustChangePassword: u.mustChangePassword,
    auditorCertifiedAt: u.auditorCertifiedAt,
    roles: roleRows.map((r) => r.code as RoleCode),
    perms: mergeScopes(permRows),
  };
}

/** Đọc người dùng hiện tại một lần cho mỗi request (React.cache). */
export const getActor = cache(async (): Promise<Actor | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  return loadActor(db, s.user.id);
});

/** Bắt buộc đăng nhập; chuyển về /login nếu chưa có phiên. */
export async function requireActor(): Promise<Actor> {
  const a = await getActor();
  if (!a) redirect("/login");
  return a;
}
