import { and, asc, count, desc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, fmtVN, todayVN } from "@/lib/dates";
import { PERIOD_TYPES, SEMESTER_PHASES, type PlanStatus } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areaTypes,
  areas,
  criteria,
  criteriaSets,
  cycleCriteriaSets,
  cycleUnits,
  cycles,
  planSchedules,
  unitPlans,
  units,
} from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import { selfAssessmentSummaryByUnit } from "./self-assessments";
import type { Actor } from "@/server/authz/actor";
import { assertCan, hasPerm } from "@/server/authz/authorize";
import { emit } from "@/server/events";
import { readSetting } from "@/server/settings/get-setting";
import { lockCriteriaSetInternal } from "./criteria";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

const dateStr = z.iso.date({ message: "Ngày không hợp lệ." });
const optDate = z.union([z.literal(""), z.null(), dateStr]).optional().transform((v) => (v ? v : null));

function assertUuid(id: string, what = "chu kỳ") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(`Không tìm thấy ${what}.`);
}

// ---------- Đọc ----------

/** Danh sách chu kỳ kèm số đơn vị và số kế hoạch đã nộp. Ban điều phối, lãnh đạo xem toàn trường. */
export async function listCycles(conn: DbOrTx, actor: ActorLike) {
  if (!hasPerm(actor, ["cycles.manage", "dashboard.school"])) assertCan(actor, "cycles.manage");
  const rows = await conn.select().from(cycles).orderBy(desc(cycles.startsOn), desc(cycles.createdAt));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const unitCounts = await conn
    .select({ cycleId: cycleUnits.cycleId, n: count() })
    .from(cycleUnits)
    .where(inArray(cycleUnits.cycleId, ids))
    .groupBy(cycleUnits.cycleId);
  const planCounts = await conn
    .select({ cycleId: unitPlans.cycleId, status: unitPlans.status, n: count() })
    .from(unitPlans)
    .where(inArray(unitPlans.cycleId, ids))
    .groupBy(unitPlans.cycleId, unitPlans.status);
  return rows.map((c) => {
    const plans = planCounts.filter((p) => p.cycleId === c.id);
    const n = (s: PlanStatus[]) => plans.filter((p) => s.includes(p.status)).reduce((a, p) => a + p.n, 0);
    return {
      ...c,
      unitCount: unitCounts.find((u) => u.cycleId === c.id)?.n ?? 0,
      plansSubmitted: n(["submitted", "approved"]),
      plansApproved: n(["approved"]),
    };
  });
}

export async function getCycle(conn: DbOrTx, id: string) {
  assertUuid(id);
  const cycle = await conn.query.cycles.findFirst({ where: eq(cycles.id, id) });
  if (!cycle) throw new NotFoundError("Không tìm thấy chu kỳ.");
  return cycle;
}

/** Chi tiết cho wizard: đơn vị tham gia, bộ tiêu chí đã chọn, loại khu vực cần có bộ. */
export async function loadCycleSetup(conn: DbOrTx, actor: ActorLike, id: string) {
  if (!hasPerm(actor, ["cycles.manage", "dashboard.school"])) assertCan(actor, "cycles.manage");
  const cycle = await getCycle(conn, id);
  const cus = await conn
    .select({
      unitId: units.id,
      code: units.code,
      name: units.name,
      selfAssessmentDueOn: cycleUnits.selfAssessmentDueOn,
      inspectionPlannedOn: cycleUnits.inspectionPlannedOn,
    })
    .from(cycleUnits)
    .innerJoin(units, eq(units.id, cycleUnits.unitId))
    .where(eq(cycleUnits.cycleId, id))
    .orderBy(asc(units.code));
  const chosen = await conn
    .select({
      areaTypeId: cycleCriteriaSets.areaTypeId,
      criteriaSetId: cycleCriteriaSets.criteriaSetId,
      versionLabel: criteriaSets.versionLabel,
      status: criteriaSets.status,
    })
    .from(cycleCriteriaSets)
    .innerJoin(criteriaSets, eq(criteriaSets.id, cycleCriteriaSets.criteriaSetId))
    .where(eq(cycleCriteriaSets.cycleId, id));
  const required = await requiredAreaTypes(conn, id);
  return { cycle, units: cus, chosen, required };
}

/** Loại khu vực có trong các đơn vị tham gia (khu vực đang hoạt động) và số khu vực mỗi loại. */
export async function requiredAreaTypes(conn: DbOrTx, cycleId: string) {
  return conn
    .select({ id: areaTypes.id, code: areaTypes.code, name: areaTypes.name, areaCount: count(areas.id) })
    .from(areas)
    .innerJoin(cycleUnits, and(eq(cycleUnits.unitId, areas.unitId), eq(cycleUnits.cycleId, cycleId)))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .where(and(eq(areas.isActive, true), isNull(areas.deletedAt)))
    .groupBy(areaTypes.id, areaTypes.code, areaTypes.name)
    .orderBy(asc(areaTypes.name));
}

/** Phiên bản có thể chọn cho từng loại khu vực (có ít nhất 1 tiêu chí). */
export async function selectableSets(conn: DbOrTx, areaTypeIds: string[]) {
  if (areaTypeIds.length === 0) return [];
  return conn
    .select({
      id: criteriaSets.id,
      areaTypeId: criteriaSets.areaTypeId,
      versionLabel: criteriaSets.versionLabel,
      status: criteriaSets.status,
      isDemo: criteriaSets.isDemo,
      criteriaCount: count(criteria.id),
    })
    .from(criteriaSets)
    .leftJoin(criteria, eq(criteria.criteriaSetId, criteriaSets.id))
    .where(inArray(criteriaSets.areaTypeId, areaTypeIds))
    .groupBy(criteriaSets.id)
    .having(sql`count(${criteria.id}) > 0`)
    .orderBy(desc(criteriaSets.createdAt));
}

// ---------- Tạo, sửa chu kỳ nháp ----------

const cycleInfoBase = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{3,40}$/, "Mã chu kỳ 3-40 ký tự, chỉ chữ không dấu, số và dấu gạch ngang, vd 2026-2027-HK1."),
  name: z.string().trim().min(3, "Tên chu kỳ ít nhất 3 ký tự.").max(200),
  periodType: z.enum(PERIOD_TYPES, { message: "Chọn loại kỳ." }),
  startsOn: dateStr,
  endsOn: dateStr,
  semesterPhase: z
    .union([z.literal(""), z.null(), z.enum(SEMESTER_PHASES)])
    .optional()
    .transform((v) => (v ? v : null)),
  feedbackWindowDays: z.coerce.number().int("Nhập số nguyên.").min(0, "Không được âm.").max(60, "Tối đa 60 ngày."),
  planDueOn: optDate,
  unitIds: z.array(z.uuid()).min(1, "Chọn ít nhất 1 đơn vị tham gia."),
});
export const cycleInfoSchema = cycleInfoBase
  .refine((v) => v.endsOn >= v.startsOn, {
    message: "Ngày kết thúc phải từ ngày bắt đầu trở đi.",
  })
  .refine((v) => !v.planDueOn || (v.planDueOn >= v.startsOn && v.planDueOn <= v.endsOn), {
    message: "Hạn nộp kế hoạch phải nằm trong chu kỳ.",
    path: ["planDueOn"],
  });
export type CycleInfoInput = z.input<typeof cycleInfoSchema>;

async function assertUnitsExist(tx: DbOrTx, unitIds: string[]) {
  const found = await tx.select({ id: units.id }).from(units).where(and(inArray(units.id, unitIds), eq(units.isActive, true)));
  if (found.length !== new Set(unitIds).size) throw new ValidationError("Có đơn vị không tồn tại hoặc đã ngừng hoạt động.");
}

export async function createCycle(tx: DbOrTx, actor: ActorLike, input: CycleInfoInput) {
  assertCan(actor, "cycles.manage");
  const v = cycleInfoSchema.parse(input);
  const dup = await tx.query.cycles.findFirst({ where: eq(cycles.code, v.code) });
  if (dup) throw new ValidationError(`Mã chu kỳ ${v.code} đã tồn tại.`);
  const unitIds = [...new Set(v.unitIds)];
  await assertUnitsExist(tx, unitIds);
  const { unitIds: _u, ...info } = v;
  const [row] = await tx.insert(cycles).values({ ...info, createdBy: actor.id }).returning();
  const due = await defaultDueOn(tx, row!.startsOn, row!.endsOn);
  await tx.insert(cycleUnits).values(unitIds.map((unitId) => ({ cycleId: row!.id, unitId, selfAssessmentDueOn: due })));
  await auditLog(tx, { userId: actor.id, action: "create", type: "cycle", id: row!.id, after: { ...row, unitIds } });
  return row!;
}

/** Hạn tự đánh giá gợi ý: ngày bắt đầu + tham số, không quá ngày kết thúc. */
async function defaultDueOn(tx: DbOrTx, startsOn: string, endsOn: string) {
  const days = await readSetting("self_assessment_default_days", tx);
  const d = addDaysISO(startsOn, days);
  return d > endsOn ? endsOn : d;
}

async function lockCycleRow(tx: DbOrTx, id: string) {
  assertUuid(id);
  await tx.execute(sql`select id from ${cycles} where ${cycles.id} = ${id} for update`);
  return getCycle(tx, id);
}

async function lockDraftCycle(tx: DbOrTx, id: string) {
  const c = await lockCycleRow(tx, id);
  if (c.status !== "draft") throw new ValidationError("Chu kỳ đã mở, không sửa thông tin và đơn vị tham gia được nữa.");
  return c;
}

export async function updateCycleInfo(tx: DbOrTx, actor: ActorLike, id: string, input: CycleInfoInput) {
  assertCan(actor, "cycles.manage");
  const before = await lockDraftCycle(tx, id);
  const v = cycleInfoSchema.parse(input);
  if (v.code !== before.code) {
    const dup = await tx.query.cycles.findFirst({ where: eq(cycles.code, v.code) });
    if (dup) throw new ValidationError(`Mã chu kỳ ${v.code} đã tồn tại.`);
  }
  const unitIds = [...new Set(v.unitIds)];
  await assertUnitsExist(tx, unitIds);
  const { unitIds: _u, ...info } = v;
  const [after] = await tx.update(cycles).set(info).where(eq(cycles.id, id)).returning();
  const existing = await tx.select({ unitId: cycleUnits.unitId }).from(cycleUnits).where(eq(cycleUnits.cycleId, id));
  const beforeUnits = existing.map((e) => e.unitId);
  await tx.delete(cycleUnits).where(and(eq(cycleUnits.cycleId, id), notInArray(cycleUnits.unitId, unitIds)));
  const added = unitIds.filter((u) => !beforeUnits.includes(u));
  if (added.length) {
    const due = await defaultDueOn(tx, after!.startsOn, after!.endsOn);
    await tx.insert(cycleUnits).values(added.map((unitId) => ({ cycleId: id, unitId, selfAssessmentDueOn: due })));
  }
  // Loại khu vực không còn trong đơn vị tham gia thì bỏ lựa chọn bộ tiêu chí tương ứng.
  const req = (await requiredAreaTypes(tx, id)).map((r) => r.id);
  await tx
    .delete(cycleCriteriaSets)
    .where(and(eq(cycleCriteriaSets.cycleId, id), req.length ? notInArray(cycleCriteriaSets.areaTypeId, req) : undefined));
  await auditLog(tx, {
    userId: actor.id,
    action: "update",
    type: "cycle",
    id,
    before: { ...before, unitIds: beforeUnits },
    after: { ...after, unitIds },
  });
  return after!;
}

export async function deleteDraftCycle(tx: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "cycles.manage");
  const before = await lockDraftCycle(tx, id);
  await tx.delete(cycles).where(eq(cycles.id, id));
  await auditLog(tx, { userId: actor.id, action: "delete", type: "cycle", id, before });
}

/** Bước 2: chọn phiên bản tiêu chí cho từng loại khu vực. Ô trống = bỏ chọn. */
export async function setCycleCriteriaSets(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  choice: Record<string, string | null | undefined>,
) {
  assertCan(actor, "cycles.manage");
  await lockDraftCycle(tx, id);
  const before = await tx.select().from(cycleCriteriaSets).where(eq(cycleCriteriaSets.cycleId, id));
  const required = new Set((await requiredAreaTypes(tx, id)).map((r) => r.id));
  for (const [areaTypeId, setId] of Object.entries(choice)) {
    if (!required.has(areaTypeId)) continue;
    if (!setId) {
      await tx.delete(cycleCriteriaSets).where(and(eq(cycleCriteriaSets.cycleId, id), eq(cycleCriteriaSets.areaTypeId, areaTypeId)));
      continue;
    }
    assertUuid(setId, "bộ tiêu chí");
    const set = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, setId) });
    if (!set || set.areaTypeId !== areaTypeId) throw new ValidationError("Bộ tiêu chí không thuộc loại khu vực đã chọn.");
    await tx
      .insert(cycleCriteriaSets)
      .values({ cycleId: id, areaTypeId, criteriaSetId: setId })
      .onConflictDoUpdate({
        target: [cycleCriteriaSets.cycleId, cycleCriteriaSets.areaTypeId],
        set: { criteriaSetId: setId },
      });
  }
  const after = await tx.select().from(cycleCriteriaSets).where(eq(cycleCriteriaSets.cycleId, id));
  await auditLog(tx, {
    userId: actor.id,
    action: "update",
    type: "cycle_criteria_sets",
    id,
    before: before.map((b) => ({ areaTypeId: b.areaTypeId, criteriaSetId: b.criteriaSetId })),
    after: after.map((b) => ({ areaTypeId: b.areaTypeId, criteriaSetId: b.criteriaSetId })),
  });
}

const unitDatesSchema = z.array(
  z.object({ unitId: z.uuid(), selfAssessmentDueOn: optDate, inspectionPlannedOn: optDate }),
);

/** Bước 3: hạn tự đánh giá và ngày kiểm tra dự kiến từng đơn vị. Sửa được cả khi chu kỳ đang mở (có audit). */
export async function setCycleUnitDates(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  input: z.input<typeof unitDatesSchema>,
) {
  assertCan(actor, "cycles.manage");
  const cycle = await lockCycleRow(tx, id);
  if (cycle.status === "closed") throw new ValidationError("Chu kỳ đã đóng.");
  const rows = unitDatesSchema.parse(input);
  const outOfRange = (d: string | null) => d !== null && (d < cycle.startsOn || d > cycle.endsOn);
  const changes: unknown[] = [];
  for (const r of rows) {
    if (outOfRange(r.selfAssessmentDueOn) || outOfRange(r.inspectionPlannedOn))
      throw new ValidationError(
        `Ngày phải nằm trong chu kỳ, từ ${fmtVN(cycle.startsOn)} đến ${fmtVN(cycle.endsOn)}.`,
      );
    const cur = await tx.query.cycleUnits.findFirst({
      where: and(eq(cycleUnits.cycleId, id), eq(cycleUnits.unitId, r.unitId)),
    });
    if (!cur) throw new ValidationError("Đơn vị không tham gia chu kỳ này.");
    if (cur.selfAssessmentDueOn === r.selfAssessmentDueOn && cur.inspectionPlannedOn === r.inspectionPlannedOn) continue;
    await tx
      .update(cycleUnits)
      .set({ selfAssessmentDueOn: r.selfAssessmentDueOn, inspectionPlannedOn: r.inspectionPlannedOn })
      .where(eq(cycleUnits.id, cur.id));
    changes.push({
      unitId: r.unitId,
      before: { selfAssessmentDueOn: cur.selfAssessmentDueOn, inspectionPlannedOn: cur.inspectionPlannedOn },
      after: { selfAssessmentDueOn: r.selfAssessmentDueOn, inspectionPlannedOn: r.inspectionPlannedOn },
    });
  }
  if (changes.length)
    await auditLog(tx, { userId: actor.id, action: "update", type: "cycle_units", id, after: { changes } });
  return changes.length;
}

// ---------- Mở chu kỳ (Quy trình 1, BR-08) ----------

/** Lý do chưa mở được; rỗng = mở được. Dùng cho cả wizard (hiện trước) và openCycle (chặn). */
export async function openBlockers(conn: DbOrTx, cycleId: string): Promise<string[]> {
  const cycle = await getCycle(conn, cycleId);
  const out: string[] = [];
  if (cycle.status !== "draft") out.push("Chu kỳ đã mở trước đó, không mở lần nữa.");
  const cus = await conn.select().from(cycleUnits).where(eq(cycleUnits.cycleId, cycleId));
  if (cus.length === 0) out.push("Chưa có đơn vị tham gia.");
  const required = await requiredAreaTypes(conn, cycleId);
  if (cus.length > 0 && required.length === 0) out.push("Các đơn vị tham gia chưa có khu vực nào đang hoạt động.");
  const chosen = await conn
    .select({ areaTypeId: cycleCriteriaSets.areaTypeId })
    .from(cycleCriteriaSets)
    .where(eq(cycleCriteriaSets.cycleId, cycleId));
  const missing = required.filter((r) => !chosen.some((c) => c.areaTypeId === r.id));
  if (missing.length) out.push(`Chưa chọn bộ tiêu chí cho: ${missing.map((m) => m.name).join(", ")}.`);
  const noDue = cus.filter((c) => !c.selfAssessmentDueOn).length;
  if (noDue) out.push(`Còn ${noDue} đơn vị chưa có hạn tự đánh giá.`);
  return out;
}

/**
 * Mở chu kỳ: khóa các bộ tiêu chí được chọn (BR-08), tạo kế hoạch nháp cho từng đơn vị,
 * ghi audit, gửi thông báo in-app tới Trưởng đơn vị và Đầu mối 5S.
 */
export async function openCycle(tx: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "cycles.manage");
  const before = await lockCycleRow(tx, id);
  const blockers = await openBlockers(tx, id);
  if (blockers.length) throw new ValidationError(blockers[0]!, blockers);
  const chosen = await tx.select().from(cycleCriteriaSets).where(eq(cycleCriteriaSets.cycleId, id));
  const lockedSetIds: string[] = [];
  for (const c of chosen) {
    const set = await lockCriteriaSetInternal(tx, actor.id, c.criteriaSetId);
    if (set.areaTypeId !== c.areaTypeId) throw new ValidationError("Bộ tiêu chí không khớp loại khu vực.");
    lockedSetIds.push(set.id);
  }
  const [after] = await tx
    .update(cycles)
    .set({ status: "open", openedBy: actor.id, openedAt: new Date() })
    .where(eq(cycles.id, id))
    .returning();
  const cus = await tx.select({ unitId: cycleUnits.unitId }).from(cycleUnits).where(eq(cycleUnits.cycleId, id));
  await tx
    .insert(unitPlans)
    .values(cus.map((c) => ({ cycleId: id, unitId: c.unitId })))
    .onConflictDoNothing();
  await auditLog(tx, {
    userId: actor.id,
    action: "open",
    type: "cycle",
    id,
    before: { status: before.status },
    after: { status: after!.status, lockedSetIds, unitIds: cus.map((c) => c.unitId) },
  });
  await emit(tx, "CycleOpened", { cycleId: id, actorId: actor.id });
  return after!;
}

// ---------- Tiến độ toàn trường ----------

/** Bảng theo dõi: đơn vị nào đã nộp/được duyệt kế hoạch. P04 bổ sung cột tự đánh giá. */
export async function cycleProgress(conn: DbOrTx, actor: ActorLike, cycleId: string, today = todayVN()) {
  if (!hasPerm(actor, ["cycles.manage", "dashboard.school"])) assertCan(actor, "cycles.manage");
  const cycle = await getCycle(conn, cycleId);
  const rows = await conn
    .select({
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      selfAssessmentDueOn: cycleUnits.selfAssessmentDueOn,
      inspectionPlannedOn: cycleUnits.inspectionPlannedOn,
      planId: unitPlans.id,
      planStatus: unitPlans.status,
      submittedAt: unitPlans.submittedAt,
      approvedAt: unitPlans.approvedAt,
      scheduleCount: sql<number>`(select count(*)::int from ${planSchedules} where ${planSchedules.unitPlanId} = ${unitPlans.id})`,
    })
    .from(cycleUnits)
    .innerJoin(units, eq(units.id, cycleUnits.unitId))
    .leftJoin(unitPlans, and(eq(unitPlans.cycleId, cycleUnits.cycleId), eq(unitPlans.unitId, cycleUnits.unitId)))
    .where(eq(cycleUnits.cycleId, cycleId))
    .orderBy(asc(units.code));
  const saByUnit = new Map((await selfAssessmentSummaryByUnit(conn, cycleId)).map((s) => [s.unitId, s]));
  const areaCounts = new Map(
    (
      await conn
        .select({ unitId: areas.unitId, n: sql<number>`count(*)::int` })
        .from(areas)
        .where(eq(areas.isActive, true))
        .groupBy(areas.unitId)
    ).map((r) => [r.unitId, r.n]),
  );
  const submitted = rows.filter((r) => r.planStatus === "submitted" || r.planStatus === "approved").length;
  const approved = rows.filter((r) => r.planStatus === "approved").length;
  return {
    cycle,
    rows: rows.map((r) => ({
      ...r,
      selfAssessment: {
        areas: areaCounts.get(r.unitId) ?? 0,
        started: saByUnit.get(r.unitId)?.started ?? 0,
        submitted: saByUnit.get(r.unitId)?.submitted ?? 0,
        approved: saByUnit.get(r.unitId)?.approved ?? 0,
        returned: saByUnit.get(r.unitId)?.returned ?? 0,
      },
      dueSoon: !!r.selfAssessmentDueOn && r.selfAssessmentDueOn >= today && r.selfAssessmentDueOn <= addDaysISO(today, 7),
      overdue: !!r.selfAssessmentDueOn && r.selfAssessmentDueOn < today,
    })),
    summary: { units: rows.length, submitted, approved, notSubmitted: rows.length - submitted },
  };
}

/** Chu kỳ đang mở (mới nhất trước). */
export async function openCycles(conn: DbOrTx) {
  return conn.select().from(cycles).where(eq(cycles.status, "open")).orderBy(desc(cycles.startsOn));
}
