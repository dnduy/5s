import { and, asc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { ROLE_CODES, type RoleCode } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { roles, units, user, userRoles } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, scopeOrgView } from "@/server/authz/authorize";
import { setUserRoles } from "./roles";
import { createUserWithPassword, setPasswordHash } from "./user-accounts";
import { session } from "@/server/db/schema";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export interface UserFilters {
  unitId?: string;
  role?: string;
  q?: string;
  status?: "active" | "locked" | "all";
}

/** Danh sách người dùng cho màn hình quản trị (users.manage). */
export async function listUsers(conn: DbOrTx, actor: ActorLike, f: UserFilters = {}) {
  assertCan(actor, "users.manage");
  const conds: (SQL | undefined)[] = [
    f.unitId ? eq(user.unitId, f.unitId) : undefined,
    f.q ? or(ilike(user.name, `%${f.q}%`), ilike(user.email, `%${f.q}%`)) : undefined,
    f.status === "locked"
      ? eq(user.isActive, false)
      : f.status === "all"
        ? undefined
        : eq(user.isActive, true),
  ];
  if (f.role) {
    const r = await conn.query.roles.findFirst({ where: eq(roles.code, f.role) });
    const ids = r
      ? (await conn.select({ id: userRoles.userId }).from(userRoles).where(eq(userRoles.roleId, r.id))).map(
          (x) => x.id,
        )
      : [];
    conds.push(ids.length ? inArray(user.id, ids) : eq(user.id, "00000000-0000-0000-0000-000000000000"));
  }
  const rows = await conn
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      isActive: user.isActive,
      isDemo: user.isDemo,
      lastLoginAt: user.lastLoginAt,
      auditorCertifiedAt: user.auditorCertifiedAt,
      unitId: user.unitId,
      unitName: units.name,
      unitCode: units.code,
    })
    .from(user)
    .leftJoin(units, eq(units.id, user.unitId))
    .where(and(...conds))
    .orderBy(asc(units.code), asc(user.name));
  const roleRows = rows.length
    ? await conn
        .select({ userId: userRoles.userId, code: roles.code })
        .from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .where(
          inArray(
            userRoles.userId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  const byUser = new Map<string, RoleCode[]>();
  for (const r of roleRows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r.code as RoleCode]);
  return rows.map((r) => ({ ...r, roles: (byUser.get(r.id) ?? []).sort() }));
}

/** Người dùng đang hoạt động trong phạm vi xem của actor (để chọn người phụ trách). */
export async function pickableUsers(conn: DbOrTx, actor: ActorLike) {
  return conn
    .select({ id: user.id, name: user.name, email: user.email, unitId: user.unitId, unitCode: units.code })
    .from(user)
    .leftJoin(units, eq(units.id, user.unitId))
    .where(and(eq(user.isActive, true), scopeOrgView(actor, user.unitId)))
    .orderBy(asc(units.code), asc(user.name));
}

export async function getUserForAdmin(conn: DbOrTx, actor: ActorLike, id: string) {
  const [row] = await listUsersById(conn, actor, id);
  if (!row) throw new NotFoundError("Không tìm thấy người dùng.");
  return row;
}

async function listUsersById(conn: DbOrTx, actor: ActorLike, id: string) {
  if (!z.uuid().safeParse(id).success) return [];
  return (await listUsers(conn, actor, { status: "all" })).filter((u) => u.id === id);
}

const roleList = z.array(z.enum(ROLE_CODES)).default([]);
const optionalUuid = z
  .union([z.uuid(), z.literal("")])
  .optional()
  .transform((s) => s || null);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((s) => s || null);

export const userCreateSchema = z.object({
  email: z.email("Email không hợp lệ.").transform((s) => s.trim().toLowerCase()),
  name: z.string().trim().min(2, "Nhập họ tên.").max(120),
  unitId: optionalUuid,
  phone: optionalText(30),
  roles: roleList,
  password: z.string().min(8, "Mật khẩu tạm tối thiểu 8 ký tự."),
});

export async function createUser(tx: DbOrTx, actor: ActorLike, input: z.input<typeof userCreateSchema>) {
  assertCan(actor, "users.manage");
  const v = userCreateSchema.parse(input);
  if (await tx.query.user.findFirst({ where: eq(user.email, v.email) }))
    throw new ValidationError("Email đã được dùng cho tài khoản khác.");
  const { id } = await createUserWithPassword(tx, {
    email: v.email,
    name: v.name,
    password: v.password,
    mustChangePassword: true,
    unitId: v.unitId,
    phone: v.phone,
  });
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "user",
    id,
    after: { email: v.email, name: v.name, unitId: v.unitId, phone: v.phone },
  });
  let warnings: string[] = [];
  if (v.roles.length) {
    assertCan(actor, "roles.assign");
    ({ warnings } = await setUserRoles(tx, actor.id, id, v.roles));
  }
  return { id, warnings };
}

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2, "Nhập họ tên.").max(120),
  unitId: optionalUuid,
  phone: optionalText(30),
  roles: roleList,
  isActive: z.boolean(),
});

export async function updateUser(
  tx: DbOrTx,
  actor: ActorLike,
  userId: string,
  input: z.input<typeof userUpdateSchema>,
) {
  assertCan(actor, "users.manage");
  const v = userUpdateSchema.parse(input);
  const before = await tx.query.user.findFirst({ where: eq(user.id, userId) });
  if (!before) throw new NotFoundError("Không tìm thấy người dùng.");
  if (userId === actor.id && !v.isActive) throw new ValidationError("Không thể tự khóa tài khoản của mình.");
  if (userId === actor.id && !v.roles.includes("admin") && (await isAdmin(tx, userId)))
    throw new ValidationError("Không thể tự gỡ vai trò quản trị của mình.");
  await tx
    .update(user)
    .set({
      name: v.name,
      unitId: v.unitId,
      phone: v.phone,
      isActive: v.isActive,
      // Mở khóa thì đặt lại bộ đếm đăng nhập sai (P12).
      ...(!before.isActive && v.isActive ? { failedLoginCount: 0 } : {}),
    })
    .where(eq(user.id, userId));
  const changed = {
    name: v.name,
    unitId: v.unitId,
    phone: v.phone,
    isActive: v.isActive,
  };
  await auditLog(tx, {
    userId: actor.id,
    action: before.isActive && !v.isActive ? "lock" : "update",
    type: "user",
    id: userId,
    before: { name: before.name, unitId: before.unitId, phone: before.phone, isActive: before.isActive },
    after: changed,
  });
  if (before.isActive && !v.isActive) await tx.delete(session).where(eq(session.userId, userId));
  assertCan(actor, "roles.assign");
  return setUserRoles(tx, actor.id, userId, v.roles);
}

async function isAdmin(tx: DbOrTx, userId: string) {
  const r = await tx
    .select({ code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(userRoles.userId, userId), eq(roles.code, "admin")));
  return r.length > 0;
}

export async function resetUserPassword(tx: DbOrTx, actor: ActorLike, userId: string, password: string) {
  assertCan(actor, "users.manage");
  const p = z.string().min(8, "Mật khẩu tạm tối thiểu 8 ký tự.").parse(password);
  const u = await tx.query.user.findFirst({ where: eq(user.id, userId) });
  if (!u) throw new NotFoundError("Không tìm thấy người dùng.");
  await setPasswordHash(tx, userId, p, true);
  await tx.delete(session).where(eq(session.userId, userId));
  await auditLog(tx, {
    userId: actor.id,
    action: "update",
    type: "user_password",
    id: userId,
    after: { reset: true },
  });
}
