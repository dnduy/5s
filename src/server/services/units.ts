import { and, asc, count, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { UNIT_TYPES } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { areas, units, user } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, assertCanViewUnit, scopeOrgView } from "@/server/authz/authorize";
import { userRoleCodes } from "./roles";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export async function listUnits(conn: DbOrTx, actor: ActorLike, opts: { includeInactive?: boolean } = {}) {
  const rows = await conn
    .select({
      id: units.id,
      code: units.code,
      name: units.name,
      type: units.type,
      isActive: units.isActive,
      headUserId: units.headUserId,
      focalUserId: units.coordinatorUserId,
    })
    .from(units)
    .where(
      and(isNull(units.deletedAt), scopeOrgView(actor, units.id), opts.includeInactive ? undefined : eq(units.isActive, true)),
    )
    .orderBy(asc(units.type), asc(units.code));
  const areaCounts = await conn
    .select({ unitId: areas.unitId, n: count() })
    .from(areas)
    .where(and(eq(areas.isActive, true), isNull(areas.deletedAt)))
    .groupBy(areas.unitId);
  const userCounts = await conn
    .select({ unitId: user.unitId, n: count() })
    .from(user)
    .where(eq(user.isActive, true))
    .groupBy(user.unitId);
  const ac = new Map(areaCounts.map((r) => [r.unitId, r.n]));
  const uc = new Map(userCounts.map((r) => [r.unitId, r.n]));
  return rows.map((r) => ({ ...r, areaCount: ac.get(r.id) ?? 0, userCount: uc.get(r.id) ?? 0 }));
}

export async function getUnit(conn: DbOrTx, actor: ActorLike, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("Không tìm thấy đơn vị.");
  const u = await conn.query.units.findFirst({ where: and(eq(units.id, id), isNull(units.deletedAt)) });
  if (!u) throw new NotFoundError("Không tìm thấy đơn vị.");
  assertCanViewUnit(actor, u.id);
  return u;
}

export const unitInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Mã đơn vị tối thiểu 2 ký tự.")
    .max(20, "Mã đơn vị tối đa 20 ký tự.")
    .regex(/^[A-Za-z0-9_-]+$/, "Mã chỉ gồm chữ không dấu, số, gạch nối.")
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2, "Nhập tên đơn vị.").max(200),
  type: z.enum(UNIT_TYPES, { message: "Chọn loại đơn vị." }),
});

export async function createUnit(tx: DbOrTx, actor: ActorLike, input: z.input<typeof unitInputSchema>) {
  assertCan(actor, "units.manage");
  const v = unitInputSchema.parse(input);
  if (await tx.query.units.findFirst({ where: eq(units.code, v.code) }))
    throw new ValidationError(`Mã đơn vị ${v.code} đã tồn tại.`);
  const [u] = await tx.insert(units).values(v).returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "unit", id: u!.id, after: u });
  return u!;
}

export const unitUpdateSchema = z.object({
  name: z.string().trim().min(2, "Nhập tên đơn vị.").max(200),
  type: z.enum(UNIT_TYPES),
  isActive: z.boolean(),
  headUserId: z.union([z.uuid(), z.literal("")]).optional().transform((s) => s || null),
  focalUserId: z.union([z.uuid(), z.literal("")]).optional().transform((s) => s || null),
});

/**
 * Cập nhật đơn vị và gán trưởng đơn vị, đầu mối 5S. Không tự cấp vai trò (roles.assign chỉ của quản trị);
 * trả về cảnh báo nếu người được chọn chưa có vai trò tương ứng.
 */
export async function updateUnit(tx: DbOrTx, actor: ActorLike, unitId: string, input: z.input<typeof unitUpdateSchema>) {
  assertCan(actor, "units.manage");
  const v = unitUpdateSchema.parse(input);
  const before = await tx.query.units.findFirst({ where: eq(units.id, unitId) });
  if (!before) throw new NotFoundError("Không tìm thấy đơn vị.");
  const warnings: string[] = [];
  for (const [uid, role, label] of [
    [v.headUserId, "unit_head", "Trưởng đơn vị"],
    [v.focalUserId, "unit_focal", "Đầu mối 5S đơn vị"],
  ] as const) {
    if (!uid) continue;
    const u = await tx.query.user.findFirst({ where: eq(user.id, uid) });
    if (!u || !u.isActive) throw new ValidationError("Người được chọn không tồn tại hoặc đã bị khóa.");
    if (u.unitId !== unitId) throw new ValidationError(`${u.name} không thuộc đơn vị này.`);
    if (!(await userRoleCodes(tx, uid)).includes(role))
      warnings.push(`${u.name} chưa có vai trò ${label}. Quản trị hệ thống cần gán vai trò để người này thao tác được.`);
  }
  const [after] = await tx
    .update(units)
    .set({ name: v.name, type: v.type, isActive: v.isActive, headUserId: v.headUserId, coordinatorUserId: v.focalUserId })
    .where(eq(units.id, unitId))
    .returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "unit", id: unitId, before, after });
  return { unit: after!, warnings };
}

export async function unitMembers(conn: DbOrTx, unitId: string) {
  return conn
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(and(eq(user.unitId, unitId), eq(user.isActive, true)))
    .orderBy(asc(user.name));
}
