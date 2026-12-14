import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/server/db";
import { areaTypes, areas, units } from "@/server/db/schema";
import { loadActor, type Actor } from "@/server/authz/actor";
import { grantRoleByCode } from "@/server/services/roles";
import { createUserWithPassword } from "@/server/services/user-accounts";

const ROLLBACK = Symbol("rollback");

/** Chạy test trong transaction rồi hoàn tác để các test không ảnh hưởng nhau. */
export async function inRollback(fn: (tx: DbOrTx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await fn(tx);
      throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
}

export async function unitId(conn: DbOrTx, code: string): Promise<string> {
  const u = await conn.query.units.findFirst({ where: eq(units.code, code) });
  if (!u) throw new Error(`Không có đơn vị ${code}`);
  return u.id;
}

export async function areaTypeId(conn: DbOrTx, code: string): Promise<string> {
  const t = await conn.query.areaTypes.findFirst({ where: eq(areaTypes.code, code) });
  if (!t) throw new Error(`Không có loại khu vực ${code}`);
  return t.id;
}

export async function areaByCode(conn: DbOrTx, code: string) {
  const a = await conn.query.areas.findFirst({ where: eq(areas.code, code) });
  if (!a) throw new Error(`Không có khu vực ${code}`);
  return a;
}

/** Tạo người dùng với vai trò và đơn vị, trả về Actor đã nạp quyền từ DB. */
export async function makeActor(conn: DbOrTx, roles: string[], unitCode?: string, name?: string): Promise<Actor> {
  const uid = unitCode ? await unitId(conn, unitCode) : null;
  const { id } = await createUserWithPassword(conn, {
    email: `t-${randomUUID().slice(0, 8)}@test.local`,
    name: name ?? `Người thử ${roles.join("+")}`,
    password: "password-123",
    mustChangePassword: false,
    unitId: uid,
  });
  for (const r of roles) await grantRoleByCode(conn, id, r);
  const a = await loadActor(conn, id);
  if (!a) throw new Error("Không nạp được actor");
  return a;
}

/** Người chấm đã hoàn thành khóa 5S cơ bản và Kiểm tra viên nội bộ (BR-24, BR-29.6; P10 dựa trên enrollments). */
export async function certifyScorer(conn: DbOrTx, userId: string): Promise<void> {
  const { COURSE_CODES, recordCompletion } = await import("@/server/services/training");
  await recordCompletion(conn, { courseCode: COURSE_CODES.basic, userId });
  await recordCompletion(conn, { courseCode: COURSE_CODES.auditor, userId });
}
