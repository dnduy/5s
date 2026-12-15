import { aliasedTable, and, asc, count, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, fmtVN, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areaAssignments, areas, areaTypes, units, user } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, assertCanViewUnit, scopeOf, scopeOrgView } from "@/server/authz/authorize";
import { readSetting } from "@/server/settings/get-setting";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

/** Điều kiện "bản ghi phụ trách còn hiệu lực vào ngày d". */
function activeOn(d: string): SQL {
  return and(
    lte(areaAssignments.effectiveFrom, d),
    or(isNull(areaAssignments.effectiveTo), gte(areaAssignments.effectiveTo, d)),
  )!;
}

/** Người phụ trách khu vực vào một ngày (docs/03: area_assignments theo ngày hiệu lực). */
export async function responsibleOn(conn: DbOrTx, areaId: string, day: string) {
  const [row] = await conn
    .select({ id: user.id, name: user.name, email: user.email, unitId: user.unitId })
    .from(areaAssignments)
    .innerJoin(user, eq(user.id, areaAssignments.userId))
    .where(and(eq(areaAssignments.areaId, areaId), activeOn(day)))
    .orderBy(desc(areaAssignments.effectiveFrom))
    .limit(1);
  return row ?? null;
}

export interface AreaFilters {
  unitId?: string;
  areaTypeId?: string;
  q?: string;
  missingResponsible?: boolean;
  includeInactive?: boolean;
}

export async function listAreas(conn: DbOrTx, actor: ActorLike, f: AreaFilters = {}, day = todayVN()) {
  const resp = aliasedTable(user, "resp");
  const conds: (SQL | undefined)[] = [
    isNull(areas.deletedAt),
    scopeOrgView(actor, areas.unitId),
    f.includeInactive ? undefined : eq(areas.isActive, true),
    f.unitId ? eq(areas.unitId, f.unitId) : undefined,
    f.areaTypeId ? eq(areas.areaTypeId, f.areaTypeId) : undefined,
    f.q ? or(ilike(areas.name, `%${f.q}%`), ilike(areas.code, `%${f.q}%`)) : undefined,
    f.missingResponsible ? isNull(areaAssignments.id) : undefined,
  ];
  return conn
    .select({
      id: areas.id,
      code: areas.code,
      name: areas.name,
      notes: areas.notes,
      isActive: areas.isActive,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      areaTypeId: areaTypes.id,
      areaTypeCode: areaTypes.code,
      areaTypeName: areaTypes.name,
      riskLevel: areaTypes.riskLevel,
      isPublicSpace: areaTypes.isPublicSpace,
      responsibleId: resp.id,
      responsibleName: resp.name,
    })
    .from(areas)
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .leftJoin(areaAssignments, and(eq(areaAssignments.areaId, areas.id), activeOn(day)))
    .leftJoin(resp, eq(resp.id, areaAssignments.userId))
    .where(and(...conds))
    .orderBy(asc(units.code), asc(areas.code));
}

/** Khu vực đang hoạt động của một đơn vị kèm người phụ trách; dùng nội bộ sau khi đã kiểm tra quyền ở nơi gọi. */
export async function listUnitAreas(conn: DbOrTx, unitId: string, day = todayVN()) {
  const internal: ActorLike = { id: "", unitId: null, perms: new Map([["units.manage", "global"]]) };
  return listAreas(conn, internal, { unitId }, day);
}

export async function getArea(conn: DbOrTx, actor: ActorLike, id: string) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) throw new NotFoundError("Không tìm thấy khu vực.");
  const [a] = await conn
    .select({
      id: areas.id,
      code: areas.code,
      name: areas.name,
      notes: areas.notes,
      isActive: areas.isActive,
      unitId: areas.unitId,
      unitName: units.name,
      unitCode: units.code,
      areaTypeId: areas.areaTypeId,
      areaTypeName: areaTypes.name,
      areaTypeCode: areaTypes.code,
      riskLevel: areaTypes.riskLevel,
      isPublicSpace: areaTypes.isPublicSpace,
    })
    .from(areas)
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .where(and(eq(areas.id, id), isNull(areas.deletedAt)));
  if (!a) throw new NotFoundError("Không tìm thấy khu vực.");
  assertCanViewUnit(actor, a.unitId);
  return a;
}

export async function assignmentHistory(conn: DbOrTx, areaId: string) {
  const who = aliasedTable(user, "who");
  return conn
    .select({
      id: areaAssignments.id,
      userId: who.id,
      userName: who.name,
      effectiveFrom: areaAssignments.effectiveFrom,
      effectiveTo: areaAssignments.effectiveTo,
      assignedByName: sql<string | null>`(select u2.name from "user" u2 where u2.id = ${areaAssignments.assignedBy})`,
      createdAt: areaAssignments.createdAt,
    })
    .from(areaAssignments)
    .innerJoin(who, eq(who.id, areaAssignments.userId))
    .where(eq(areaAssignments.areaId, areaId))
    .orderBy(desc(areaAssignments.effectiveFrom));
}

const dateStr = z.iso.date({ message: "Ngày không hợp lệ." });

export const areaInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Mã khu vực tối thiểu 2 ký tự.")
    .max(30, "Mã khu vực tối đa 30 ký tự.")
    .regex(/^[A-Za-z0-9_-]+$/, "Mã chỉ gồm chữ không dấu, số, gạch nối.")
    .transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2, "Nhập tên khu vực.").max(200),
  unitId: z.uuid("Chọn đơn vị."),
  areaTypeId: z.uuid("Chọn loại khu vực."),
  notes: z.string().trim().max(2000).optional().transform((s) => s || null),
  responsibleUserId: z.union([z.uuid(), z.literal("")]).optional().transform((s) => s || null),
  effectiveFrom: dateStr.optional(),
});
export type AreaInput = z.input<typeof areaInputSchema>;

async function assertAssignableUser(conn: DbOrTx, actor: ActorLike, userId: string, areaUnitId: string) {
  const u = await conn.query.user.findFirst({ where: eq(user.id, userId) });
  if (!u || !u.isActive) throw new ValidationError("Người phụ trách không tồn tại hoặc đã bị khóa.");
  // Phạm vi ◐: trưởng đơn vị/đầu mối chỉ giao cho người của đơn vị mình.
  if (scopeOf(actor, "areas.assign_responsible") !== "global" && u.unitId !== areaUnitId)
    throw new ValidationError("Chỉ được giao cho người thuộc đơn vị của khu vực.");
  return u;
}

export async function createArea(tx: DbOrTx, actor: ActorLike, input: AreaInput) {
  assertCan(actor, "areas.manage");
  const v = areaInputSchema.parse(input);
  const t = await tx.query.areaTypes.findFirst({ where: eq(areaTypes.id, v.areaTypeId) });
  if (!t) throw new ValidationError("Loại khu vực không tồn tại.");
  const u = await tx.query.units.findFirst({ where: eq(units.id, v.unitId) });
  if (!u) throw new ValidationError("Đơn vị không tồn tại.");
  if (t.isPublicSpace && !v.responsibleUserId)
    throw new ValidationError("Khu vực công cộng bắt buộc có người phụ trách cá nhân.");
  const dup = await tx.query.areas.findFirst({ where: eq(areas.code, v.code) });
  if (dup) throw new ValidationError(`Mã khu vực ${v.code} đã tồn tại.`);
  const [a] = await tx
    .insert(areas)
    .values({ code: v.code, name: v.name, unitId: v.unitId, areaTypeId: v.areaTypeId, notes: v.notes })
    .returning();
  if (!a) throw new Error("Không tạo được khu vực");
  await auditLog(tx, { userId: actor.id, action: "create", type: "area", id: a.id, after: a });
  if (v.responsibleUserId) {
    await assignResponsible(tx, actor, {
      areaId: a.id,
      userId: v.responsibleUserId,
      effectiveFrom: v.effectiveFrom ?? todayVN(),
    });
  }
  return a;
}

export const areaUpdateSchema = z.object({
  name: z.string().trim().min(2, "Nhập tên khu vực.").max(200),
  /** Đổi đơn vị quản lý (VD phòng import gán tạm). Bỏ trống thì giữ nguyên. */
  unitId: z.union([z.uuid("Chọn đơn vị."), z.literal("")]).optional().transform((s) => s || undefined),
  areaTypeId: z.uuid("Chọn loại khu vực."),
  notes: z.string().trim().max(2000).optional().transform((s) => s || null),
  isActive: z.boolean(),
});

export async function updateArea(tx: DbOrTx, actor: ActorLike, areaId: string, input: z.input<typeof areaUpdateSchema>) {
  assertCan(actor, "areas.manage");
  const v = areaUpdateSchema.parse(input);
  const before = await tx.query.areas.findFirst({ where: eq(areas.id, areaId) });
  if (!before) throw new NotFoundError("Không tìm thấy khu vực.");
  const t = await tx.query.areaTypes.findFirst({ where: eq(areaTypes.id, v.areaTypeId) });
  if (!t) throw new ValidationError("Loại khu vực không tồn tại.");
  if (v.unitId && v.unitId !== before.unitId) {
    const u = await tx.query.units.findFirst({ where: eq(units.id, v.unitId) });
    if (!u || !u.isActive) throw new ValidationError("Đơn vị không tồn tại hoặc đã ngừng hoạt động.");
  }
  if (t.isPublicSpace && v.isActive && !(await responsibleOn(tx, areaId, todayVN())))
    throw new ValidationError("Khu vực công cộng bắt buộc có người phụ trách cá nhân. Gán người phụ trách trước khi đổi loại.");
  const [after] = await tx.update(areas).set(v).where(eq(areas.id, areaId)).returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "area", id: areaId, before, after });
  return after;
}

export const assignSchema = z.object({
  areaId: z.uuid(),
  userId: z.uuid("Chọn người phụ trách."),
  effectiveFrom: dateStr,
});

/**
 * Đổi người phụ trách từ ngày hiệu lực. Bản ghi đang mở được đóng vào ngày trước đó (effective_to),
 * giữ nguyên lịch sử để tra "ai phụ trách vào ngày X".
 */
export async function assignResponsible(tx: DbOrTx, actor: ActorLike, input: z.input<typeof assignSchema>) {
  const v = assignSchema.parse(input);
  const area = await tx.query.areas.findFirst({ where: eq(areas.id, v.areaId) });
  if (!area) throw new NotFoundError("Không tìm thấy khu vực.");
  assertCan(actor, "areas.assign_responsible", { unitId: area.unitId });
  await assertAssignableUser(tx, actor, v.userId, area.unitId);

  // Khóa dòng khu vực để hai thao tác đổi người không chồng nhau.
  await tx.execute(sql`select id from ${areas} where ${areas.id} = ${v.areaId} for update`);
  const [latest] = await tx
    .select()
    .from(areaAssignments)
    .where(eq(areaAssignments.areaId, v.areaId))
    .orderBy(desc(areaAssignments.effectiveFrom))
    .limit(1);

  if (latest) {
    if (latest.effectiveTo === null && latest.userId === v.userId)
      throw new ValidationError("Người này đang phụ trách khu vực.");
    if (v.effectiveFrom < latest.effectiveFrom)
      throw new ValidationError(
        `Ngày hiệu lực phải từ ${fmtVN(latest.effectiveFrom)} trở đi (ngày bắt đầu của lần giao gần nhất).`,
      );
    if (latest.effectiveTo !== null && v.effectiveFrom <= latest.effectiveTo)
      throw new ValidationError(`Ngày hiệu lực phải sau ${fmtVN(latest.effectiveTo)}.`);
  }

  if (latest && latest.effectiveTo === null && latest.effectiveFrom === v.effectiveFrom) {
    // Cùng ngày bắt đầu: sửa người phụ trách của bản ghi (đính chính), không tạo khoảng rỗng.
    const [after] = await tx
      .update(areaAssignments)
      .set({ userId: v.userId, assignedBy: actor.id })
      .where(eq(areaAssignments.id, latest.id))
      .returning();
    await auditLog(tx, { userId: actor.id, action: "update", type: "area_assignment", id: latest.id, before: latest, after });
    return after!;
  }
  if (latest && latest.effectiveTo === null) {
    const closedTo = addDaysISO(v.effectiveFrom, -1);
    await tx.update(areaAssignments).set({ effectiveTo: closedTo }).where(eq(areaAssignments.id, latest.id));
    await auditLog(tx, {
      userId: actor.id,
      action: "update",
      type: "area_assignment",
      id: latest.id,
      before: latest,
      after: { ...latest, effectiveTo: closedTo },
    });
  }
  const [row] = await tx
    .insert(areaAssignments)
    .values({ areaId: v.areaId, userId: v.userId, effectiveFrom: v.effectiveFrom, assignedBy: actor.id })
    .returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "area_assignment", id: row!.id, after: row });
  return row!;
}

/** Cảnh báo cấu hình (P01): khu vực thiếu người phụ trách; người phụ trách quá nhiều khu vực. */
export async function configWarnings(conn: DbOrTx, actor: ActorLike, day = todayVN()) {
  const missing = (await listAreas(conn, actor, { missingResponsible: true }, day)).map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    unitName: a.unitName,
    isPublicSpace: a.isPublicSpace,
  }));
  const max = await readSetting("max_areas_per_person", conn);
  const overloaded = await conn
    .select({ userId: user.id, name: user.name, unitName: units.name, total: count(areaAssignments.id) })
    .from(areaAssignments)
    .innerJoin(user, eq(user.id, areaAssignments.userId))
    .innerJoin(areas, eq(areas.id, areaAssignments.areaId))
    .leftJoin(units, eq(units.id, user.unitId))
    .where(and(activeOn(day), eq(areas.isActive, true), isNull(areas.deletedAt), scopeOrgView(actor, areas.unitId)))
    .groupBy(user.id, user.name, units.name)
    .having(sql`count(${areaAssignments.id}) > ${max}`);
  return { missing, overloaded, max };
}

export async function listAreaTypes(conn: DbOrTx) {
  return conn.select().from(areaTypes).orderBy(asc(areaTypes.code));
}
