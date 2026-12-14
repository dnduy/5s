import { scoringCertifiedIds } from "@/server/services/training";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { InspectionStatus, InspectionType, RoleCode } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areaAssignments,
  areaTypes,
  areas,
  assessmentFeedback,
  assessmentItemMedia,
  assessmentItems,
  assessments,
  criteria,
  crossCheckPairs,
  cycleCriteriaSets,
  cycleUnits,
  cycles,
  inspectionRounds,
  roles,
  units,
  user,
  userRoles,
} from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can, hasPerm, scopeOf } from "@/server/authz/authorize";
import { assertDutySegregation, dutyConflict, dutyMessage } from "@/server/authz/duty-segregation";
import { itemIssues } from "@/server/domain/assessment/item-rules";
import { inspectorExclusion, proposeCrossPairs, type PairingUnit } from "@/server/domain/cross-check/pairing";
import { classify } from "@/server/domain/scoring/classification";
import { calculateScore } from "@/server/domain/scoring/score-calculator";
import { emit } from "@/server/events";
import { saveEvidence } from "@/server/media/evidence-storage";
import { readSetting } from "@/server/settings/get-setting";
import { projectedScore, scoringRows, toItemScore } from "./assessment-core";
import { hasOfficialPrevious, previousCycle } from "./previous-period";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

function assertUuid(id: string, what = "phiếu kiểm tra") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(`Không tìm thấy ${what}.`);
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.");
const PUBLISHED: InspectionStatus[] = ["published", "has_feedback"];

/** Phạm vi xem kết quả kiểm tra: toàn trường, đơn vị mình (sau khi công bố), hoặc chỉ phiếu được giao. */
export function inspectionViewScope(actor: ActorLike): "global" | "unit" | "assigned" {
  if (scopeOf(actor, "inspections.schedule") === "global" || scopeOf(actor, "dashboard.school") === "global") return "global";
  if (actor.unitId && (scopeOf(actor, "inspections.feedback") === "unit" || scopeOf(actor, "dashboard.unit") === "unit"))
    return "unit";
  return "assigned";
}

/* ===================== Người chấm ===================== */

async function rolesOf(conn: DbOrTx, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, RoleCode[]>();
  const rows = await conn
    .select({ userId: userRoles.userId, code: roles.code })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(inArray(userRoles.userId, userIds));
  const m = new Map<string, RoleCode[]>();
  for (const r of rows) m.set(r.userId, [...(m.get(r.userId) ?? []), r.code as RoleCode]);
  return m;
}

/**
 * Người được giao chấm: Ban Điều phối, hoặc kiểm tra viên đã hoàn thành khóa Kiểm tra viên nội bộ (BR-24, P10:
 * dựa trên enrollments; cờ auditor_certified_at chỉ còn để tương thích khi chưa có khóa bắt buộc).
 * Tài khoản có vai trò quản trị không được chấm dù có vai trò khác (docs/05 mục 3.5).
 */
export async function eligibleAssessors(conn: DbOrTx) {
  const rows = await conn
    .select({ id: user.id, name: user.name, unitId: user.unitId, code: roles.code })
    .from(user)
    .innerJoin(userRoles, eq(userRoles.userId, user.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(user.isActive, true), inArray(roles.code, ["auditor", "coordinator"])));
  const ids = [...new Set(rows.map((r) => r.id))];
  const roleMap = await rolesOf(conn, ids);
  const certified = await scoringCertifiedIds(conn, ids);
  const seen = new Map<string, { id: string; name: string; unitId: string | null; isCoordinator: boolean; certified: boolean }>();
  for (const r of rows) {
    const rs = roleMap.get(r.id) ?? [];
    if (rs.includes("admin")) continue;
    const isCoordinator = rs.includes("coordinator");
    const ok = certified.has(r.id);
    if (!isCoordinator && !ok) continue;
    seen.set(r.id, { id: r.id, name: r.name, unitId: r.unitId, isCoordinator, certified: ok });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

/** Các đơn vị mà người này có quan hệ phụ trách trực tiếp: phụ trách khu vực, trưởng đơn vị, đầu mối 5S. */
async function responsibleUnitsOf(conn: DbOrTx, userIds: string[], day: string) {
  const out: Record<string, string[]> = {};
  if (userIds.length === 0) return out;
  const add = (u: string, unit: string) => {
    out[u] = [...new Set([...(out[u] ?? []), unit])];
  };
  const assigned = await conn
    .select({ userId: areaAssignments.userId, unitId: areas.unitId })
    .from(areaAssignments)
    .innerJoin(areas, eq(areas.id, areaAssignments.areaId))
    .where(
      and(
        inArray(areaAssignments.userId, userIds),
        lte(areaAssignments.effectiveFrom, day),
        or(isNull(areaAssignments.effectiveTo), gte(areaAssignments.effectiveTo, day)),
      ),
    );
  for (const a of assigned) add(a.userId, a.unitId);
  const led = await conn
    .select({ id: units.id, head: units.headUserId, focal: units.coordinatorUserId })
    .from(units)
    .where(or(inArray(units.headUserId, userIds), inArray(units.coordinatorUserId, userIds)));
  for (const u of led) {
    if (u.head && userIds.includes(u.head)) add(u.head, u.id);
    if (u.focal && userIds.includes(u.focal)) add(u.focal, u.id);
  }
  return out;
}

/** Người đang phụ trách đúng khu vực này. */
async function isResponsibleForArea(conn: DbOrTx, userId: string, areaId: string, day: string) {
  const [row] = await conn
    .select({ id: areaAssignments.id })
    .from(areaAssignments)
    .where(
      and(
        eq(areaAssignments.userId, userId),
        eq(areaAssignments.areaId, areaId),
        lte(areaAssignments.effectiveFrom, day),
        or(isNull(areaAssignments.effectiveTo), gte(areaAssignments.effectiveTo, day)),
      ),
    )
    .limit(1);
  return !!row;
}

/**
 * Kiểm tra một người có được giao chấm khu vực này không (BR-16, BR-23, BR-24, docs/05 mục 3).
 * Trả về lý do từ chối, hoặc null nếu được.
 */
async function assessorProblem(
  tx: DbOrTx,
  assessorId: string,
  area: { id: string; unitId: string },
  cycleId: string,
  type: InspectionType,
  creatorId: string,
  day: string,
): Promise<string | null> {
  const eligible = (await eligibleAssessors(tx)).find((e) => e.id === assessorId);
  if (!eligible) {
    const rs = (await rolesOf(tx, [assessorId])).get(assessorId) ?? [];
    if (rs.includes("admin")) return "Tài khoản quản trị không được giao chấm.";
    if (rs.includes("auditor") && !(await scoringCertifiedIds(tx, [assessorId])).has(assessorId))
      return "Kiểm tra viên chưa hoàn thành khóa Kiểm tra viên nội bộ nên chưa được giao chấm.";
    return "Người này không có vai trò kiểm tra viên hoặc Ban Điều phối.";
  }
  if (await isResponsibleForArea(tx, assessorId, area.id, day)) return "Người này đang phụ trách khu vực được chấm.";
  if (type === "cross") {
    const resp = await responsibleUnitsOf(tx, [assessorId, creatorId], day);
    const why = inspectorExclusion({ userId: assessorId, unitId: eligible.unitId }, area.unitId, { responsibleUnits: resp, creatorId });
    if (why) return why;
  }
  const conflict = await dutyConflict(tx, assessorId, area.id, cycleId, "score");
  if (conflict) return `${conflict === "review" ? "Người này đã duyệt" : "Người này đã đóng việc khắc phục ở"} khu vực trong kỳ (tách quyền).`;
  return null;
}

/* ===================== Đợt kiểm tra ===================== */

async function openCycleOrThrow(tx: DbOrTx, cycleId: string) {
  assertUuid(cycleId, "chu kỳ");
  const cycle = await tx.query.cycles.findFirst({ where: eq(cycles.id, cycleId) });
  if (!cycle) throw new NotFoundError("Không tìm thấy chu kỳ.");
  if (cycle.status !== "open") throw new ValidationError("Chỉ lập đợt kiểm tra trong chu kỳ đang diễn ra.");
  return cycle;
}

/** Tạo phiếu kiểm tra cho một khu vực: dùng bộ tiêu chí của chu kỳ (BR-07), N/A tự động như phiếu tự đánh giá (BR-05). */
async function createInspectionAssessment(
  tx: DbOrTx,
  input: { roundId: string; type: InspectionType; cycleId: string; area: { id: string; areaTypeId: string }; assessorId: string; isDemo: boolean },
) {
  const ccs = await tx.query.cycleCriteriaSets.findFirst({
    where: and(eq(cycleCriteriaSets.cycleId, input.cycleId), eq(cycleCriteriaSets.areaTypeId, input.area.areaTypeId)),
  });
  if (!ccs) return null;
  const list = await tx
    .select({ id: criteria.id, comparesPrevious: criteria.comparesPrevious })
    .from(criteria)
    .where(eq(criteria.criteriaSetId, ccs.criteriaSetId));
  if (list.length === 0) return null;
  const hasPrev = await hasOfficialPrevious(tx, input.area.id, input.cycleId);
  const [row] = await tx
    .insert(assessments)
    .values({
      kind: "inspection",
      inspectionType: input.type,
      inspectionRoundId: input.roundId,
      cycleId: input.cycleId,
      areaId: input.area.id,
      criteriaSetId: ccs.criteriaSetId,
      assessorId: input.assessorId,
      status: "not_started",
      isDemo: input.isDemo,
    })
    .returning({ id: assessments.id });
  await tx.insert(assessmentItems).values(
    list.map((c) => {
      const auto = c.comparesPrevious && !hasPrev;
      return { assessmentId: row!.id, criterionId: c.id, isNotApplicable: auto, naAuto: auto };
    }),
  );
  return row!.id;
}

export const roundSchema = z.object({
  cycleId: z.uuid("Chọn chu kỳ."),
  type: z.enum(["periodic", "surprise"]),
  name: z.string().trim().min(3, "Tên đợt tối thiểu 3 ký tự.").max(200),
  plannedOn: isoDate,
  assignments: z
    .array(z.object({ unitId: z.uuid(), assessorId: z.uuid("Chọn người chấm.") }))
    .min(1, "Chọn ít nhất một đơn vị và người chấm."),
});

/**
 * Ban Điều phối lập đợt kiểm tra định kỳ hoặc đột xuất: mỗi đơn vị giao một người chấm,
 * hệ thống tạo phiếu kiểm tra cho mọi khu vực đang hoạt động của đơn vị (BR-13: phiếu riêng).
 */
export async function createInspectionRound(tx: DbOrTx, actor: ActorLike, input: unknown, today = todayVN()) {
  assertCan(actor, "inspections.schedule", undefined, "Chỉ Ban Điều phối được lập đợt kiểm tra.");
  const v = roundSchema.parse(input);
  const cycle = await openCycleOrThrow(tx, v.cycleId);
  const units_ = new Set<string>();
  for (const a of v.assignments) {
    if (units_.has(a.unitId)) throw new ValidationError("Mỗi đơn vị chỉ giao một người chấm trong một đợt.");
    units_.add(a.unitId);
  }
  const [round] = await tx
    .insert(inspectionRounds)
    .values({ cycleId: v.cycleId, type: v.type, name: v.name, plannedOn: v.plannedOn, createdBy: actor.id, isDemo: cycle.isDemo })
    .returning();
  const created = await createForUnits(tx, actor, round!, v.assignments, cycle.isDemo, today);
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "inspection_round",
    id: round!.id,
    after: { type: v.type, cycleId: v.cycleId, assessments: created.length },
  });
  return { id: round!.id, assessments: created.length };
}

async function createForUnits(
  tx: DbOrTx,
  actor: ActorLike,
  round: typeof inspectionRounds.$inferSelect,
  assignments: { unitId: string; assessorId: string }[],
  isDemo: boolean,
  today: string,
) {
  const created: string[] = [];
  for (const a of assignments) {
    const cu = await tx.query.cycleUnits.findFirst({
      where: and(eq(cycleUnits.cycleId, round.cycleId), eq(cycleUnits.unitId, a.unitId)),
    });
    const unit = await tx.query.units.findFirst({ where: eq(units.id, a.unitId) });
    if (!cu || !unit) throw new ValidationError("Đơn vị không tham gia chu kỳ này.");
    const list = await tx
      .select()
      .from(areas)
      .where(and(eq(areas.unitId, a.unitId), eq(areas.isActive, true), isNull(areas.deletedAt)))
      .orderBy(asc(areas.code));
    if (list.length === 0) throw new ValidationError(`${unit.name} chưa có khu vực nào để kiểm tra.`);
    for (const area of list) {
      const problem = await assessorProblem(tx, a.assessorId, area, round.cycleId, round.type, actor.id, today);
      if (problem) throw new ValidationError(`${unit.name} - ${area.name}: ${problem}`);
      const id = await createInspectionAssessment(tx, {
        roundId: round.id,
        type: round.type,
        cycleId: round.cycleId,
        area,
        assessorId: a.assessorId,
        isDemo,
      });
      if (id) {
        created.push(id);
        await emit(tx, "InspectionAssigned", { assessmentId: id, actorId: actor.id });
      }
    }
  }
  return created;
}

/** Nhóm so sánh chủ đạo của từng đơn vị (theo loại khu vực nhiều nhất). */
async function unitPeerGroups(conn: DbOrTx) {
  const rows = await conn
    .select({ unitId: areas.unitId, peerGroup: areaTypes.peerGroup, n: count() })
    .from(areas)
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .where(eq(areas.isActive, true))
    .groupBy(areas.unitId, areaTypes.peerGroup);
  const best = new Map<string, { g: string; n: number }>();
  for (const r of rows) {
    const cur = best.get(r.unitId);
    if (!cur || r.n > cur.n || (r.n === cur.n && r.peerGroup < cur.g)) best.set(r.unitId, { g: r.peerGroup, n: r.n });
  }
  return new Map([...best].map(([k, v]) => [k, v.g]));
}

/** Đề xuất cặp kiểm tra chéo cho chu kỳ (BR-16). Chưa lưu gì: Ban Điều phối xem lại rồi mới tạo đợt. */
export async function crossPairingProposal(conn: DbOrTx, actor: ActorLike, cycleId: string, today = todayVN()) {
  assertCan(actor, "inspections.schedule", undefined, "Chỉ Ban Điều phối được lập đợt kiểm tra.");
  assertUuid(cycleId, "chu kỳ");
  const cycle = await conn.query.cycles.findFirst({ where: eq(cycles.id, cycleId) });
  if (!cycle) throw new NotFoundError("Không tìm thấy chu kỳ.");
  const participating = await conn
    .select({ id: units.id, code: units.code, name: units.name })
    .from(cycleUnits)
    .innerJoin(units, eq(units.id, cycleUnits.unitId))
    .where(eq(cycleUnits.cycleId, cycleId))
    .orderBy(asc(units.code));
  const assessors = await eligibleAssessors(conn);
  const peer = await unitPeerGroups(conn);
  const resp = await responsibleUnitsOf(
    conn,
    [...new Set([...assessors.map((a) => a.id), actor.id])],
    today,
  );
  const prev = await previousCycle(conn, cycleId);
  const previousPairs = prev
    ? await conn
        .select({ inspectorUnitId: crossCheckPairs.inspectorUnitId, inspectedUnitId: crossCheckPairs.inspectedUnitId })
        .from(crossCheckPairs)
        .innerJoin(inspectionRounds, eq(inspectionRounds.id, crossCheckPairs.inspectionRoundId))
        .where(eq(inspectionRounds.cycleId, prev.id))
    : [];
  // Người chấm chéo là người của đơn vị khác; Ban Điều phối (thuộc phòng) cũng có thể được xếp.
  const allUnitIds = new Set([...participating.map((u) => u.id), ...assessors.map((a) => a.unitId).filter((x): x is string => !!x)]);
  const allUnits = await conn
    .select({ id: units.id, code: units.code, name: units.name })
    .from(units)
    .where(inArray(units.id, [...allUnitIds]));
  const inspected = new Set(participating.map((u) => u.id));
  const pu: PairingUnit[] = allUnits.map((u) => ({
    ...u,
    peerGroup: peer.get(u.id) ?? null,
    inspectors: assessors.filter((a) => a.unitId === u.id).map((a) => ({ userId: a.id, name: a.name })),
    inspected: inspected.has(u.id),
  }));
  const result = proposeCrossPairs({ units: pu, responsibleUnits: resp, previousPairs, creatorId: actor.id });
  const unitName = new Map(allUnits.map((u) => [u.id, u.name]));
  const userName = new Map(assessors.map((a) => [a.id, a.name]));
  return {
    cycle,
    pairs: result.pairs.map((p) => ({
      ...p,
      inspectedName: unitName.get(p.inspectedUnitId) ?? "",
      inspectorUnitName: unitName.get(p.inspectorUnitId) ?? "",
      inspectorName: userName.get(p.inspectorUserId) ?? "",
      // Người khác có thể thay: cùng điều kiện loại trừ.
      alternatives: assessors
        .filter((a) => !inspectorExclusion({ userId: a.id, unitId: a.unitId }, p.inspectedUnitId, { responsibleUnits: resp, creatorId: actor.id }))
        .map((a) => ({ id: a.id, name: a.name, unitName: a.unitId ? (unitName.get(a.unitId) ?? "") : "" })),
    })),
    exclusions: result.exclusions
      .filter((e) => e.candidateUnitId !== e.inspectedUnitId)
      .map((e) => ({
        ...e,
        inspectedName: unitName.get(e.inspectedUnitId) ?? "",
        candidateName: unitName.get(e.candidateUnitId) ?? "",
        userName: e.userId ? (userName.get(e.userId) ?? "") : null,
      })),
    unpaired: result.unpaired.map((u) => ({ ...u, inspectedName: unitName.get(u.inspectedUnitId) ?? "" })),
  };
}

export const crossRoundSchema = z.object({
  cycleId: z.uuid("Chọn chu kỳ."),
  name: z.string().trim().min(3, "Tên đợt tối thiểu 3 ký tự.").max(200),
  plannedOn: isoDate,
  pairs: z
    .array(z.object({ inspectedUnitId: z.uuid(), inspectorUserId: z.uuid("Chọn người chấm."), reason: z.string().max(500).optional() }))
    .min(1, "Chưa có cặp nào."),
});

/** Lưu đợt kiểm tra chéo từ các cặp Ban Điều phối đã duyệt; kiểm tra lại toàn bộ điều kiện BR-16. */
export async function createCrossRound(tx: DbOrTx, actor: ActorLike, input: unknown, today = todayVN()) {
  assertCan(actor, "inspections.schedule", undefined, "Chỉ Ban Điều phối được lập đợt kiểm tra.");
  const v = crossRoundSchema.parse(input);
  const cycle = await openCycleOrThrow(tx, v.cycleId);
  const [round] = await tx
    .insert(inspectionRounds)
    .values({ cycleId: v.cycleId, type: "cross", name: v.name, plannedOn: v.plannedOn, createdBy: actor.id, isDemo: cycle.isDemo })
    .returning();
  for (const p of v.pairs) {
    const inspector = await tx.query.user.findFirst({ where: eq(user.id, p.inspectorUserId) });
    if (!inspector?.unitId) throw new ValidationError("Người chấm chéo phải thuộc một đơn vị.");
    if (inspector.unitId === p.inspectedUnitId) throw new ValidationError("Không xếp đơn vị tự chấm mình.");
    await tx.insert(crossCheckPairs).values({
      inspectionRoundId: round!.id,
      inspectorUnitId: inspector.unitId,
      inspectedUnitId: p.inspectedUnitId,
      inspectorUserId: p.inspectorUserId,
      reason: p.reason ?? null,
    });
  }
  const created = await createForUnits(
    tx,
    actor,
    round!,
    v.pairs.map((p) => ({ unitId: p.inspectedUnitId, assessorId: p.inspectorUserId })),
    cycle.isDemo,
    today,
  );
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "inspection_round",
    id: round!.id,
    after: { type: "cross", cycleId: v.cycleId, pairs: v.pairs.length, assessments: created.length },
  });
  return { id: round!.id, assessments: created.length };
}

/** Dữ liệu cho form lập đợt: chu kỳ đang mở, đơn vị tham gia, người chấm đủ điều kiện. */
export async function roundFormOptions(conn: DbOrTx, actor: ActorLike) {
  assertCan(actor, "inspections.schedule");
  const open = await conn.select().from(cycles).where(eq(cycles.status, "open")).orderBy(desc(cycles.startsOn));
  const unitRows = open.length
    ? await conn
        .select({
          cycleId: cycleUnits.cycleId,
          unitId: units.id,
          code: units.code,
          name: units.name,
          plannedOn: cycleUnits.inspectionPlannedOn,
          areaCount: sql<number>`(select count(*)::int from ${areas} where ${areas.unitId} = ${units.id} and ${areas.isActive})`,
        })
        .from(cycleUnits)
        .innerJoin(units, eq(units.id, cycleUnits.unitId))
        .where(inArray(cycleUnits.cycleId, open.map((c) => c.id)))
        .orderBy(asc(units.code))
    : [];
  return { cycles: open, units: unitRows, assessors: await eligibleAssessors(conn) };
}

/* ===================== Danh sách ===================== */

const listCols = {
  id: assessments.id,
  status: assessments.status,
  type: assessments.inspectionType,
  score: assessments.score,
  classification: assessments.classification,
  publishedAt: assessments.publishedAt,
  roundId: assessments.inspectionRoundId,
  areaId: areas.id,
  areaCode: areas.code,
  areaName: areas.name,
  unitId: units.id,
  unitName: units.name,
  cycleName: cycles.name,
  assessorName: user.name,
  plannedOn: inspectionRounds.plannedOn,
};

function listQuery(conn: DbOrTx) {
  return conn
    .select(listCols)
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .innerJoin(user, eq(user.id, assessments.assessorId))
    .innerJoin(inspectionRounds, eq(inspectionRounds.id, assessments.inspectionRoundId));
}

/** Trang Kiểm tra: đợt kiểm tra (toàn trường), phiếu được giao (người chấm), kết quả của đơn vị. */
export async function inspectionsHome(conn: DbOrTx, actor: ActorLike) {
  const scope = inspectionViewScope(actor);
  const canSchedule = hasPerm(actor, "inspections.schedule");
  const canScore = hasPerm(actor, "inspections.score");
  if (scope === "assigned" && !canScore) throw new ForbiddenError();
  const rounds =
    scope === "global"
      ? await conn
          .select({
            id: inspectionRounds.id,
            name: inspectionRounds.name,
            type: inspectionRounds.type,
            plannedOn: inspectionRounds.plannedOn,
            cycleName: cycles.name,
            total: sql<number>`(select count(*)::int from ${assessments} where ${assessments.inspectionRoundId} = ${inspectionRounds.id})`,
            published: sql<number>`(select count(*)::int from ${assessments} where ${assessments.inspectionRoundId} = ${inspectionRounds.id} and ${assessments.status} in ('published','has_feedback'))`,
          })
          .from(inspectionRounds)
          .innerJoin(cycles, eq(cycles.id, inspectionRounds.cycleId))
          .orderBy(desc(inspectionRounds.plannedOn), asc(inspectionRounds.name))
      : [];
  const mine = canScore
    ? await listQuery(conn)
        .where(eq(assessments.assessorId, actor.id))
        .orderBy(asc(inspectionRounds.plannedOn), asc(units.code), asc(areas.code))
    : [];
  const unitResults =
    scope === "unit" && actor.unitId
      ? await listQuery(conn)
          .where(and(eq(units.id, actor.unitId), inArray(assessments.status, PUBLISHED)))
          .orderBy(desc(assessments.publishedAt))
      : [];
  return { scope, canSchedule, rounds, mine, unitResults };
}

/** Chi tiết một đợt: các phiếu, cặp chéo. */
export async function loadRound(conn: DbOrTx, actor: ActorLike, id: string) {
  assertUuid(id, "đợt kiểm tra");
  if (inspectionViewScope(actor) !== "global") throw new ForbiddenError();
  const [round] = await conn
    .select({ r: inspectionRounds, cycleName: cycles.name, createdByName: user.name })
    .from(inspectionRounds)
    .innerJoin(cycles, eq(cycles.id, inspectionRounds.cycleId))
    .innerJoin(user, eq(user.id, inspectionRounds.createdBy))
    .where(eq(inspectionRounds.id, id));
  if (!round) throw new NotFoundError("Không tìm thấy đợt kiểm tra.");
  const rows = await listQuery(conn).where(eq(assessments.inspectionRoundId, id)).orderBy(asc(units.code), asc(areas.code));
  const pairs = await conn
    .select({
      inspectedUnitId: crossCheckPairs.inspectedUnitId,
      inspectorUnitId: crossCheckPairs.inspectorUnitId,
      inspectorUserId: crossCheckPairs.inspectorUserId,
      reason: crossCheckPairs.reason,
    })
    .from(crossCheckPairs)
    .where(eq(crossCheckPairs.inspectionRoundId, id));
  return { round: { ...round.r, cycleName: round.cycleName, createdByName: round.createdByName }, rows, pairs };
}

/* ===================== Phiếu kiểm tra ===================== */

async function lockInspection(tx: DbOrTx, id: string) {
  assertUuid(id);
  const [a] = await tx
    .select({ a: assessments, unitId: areas.unitId, cycleStatus: cycles.status, feedbackWindowDays: cycles.feedbackWindowDays })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .where(and(eq(assessments.id, id), eq(assessments.kind, "inspection")))
    .for("update", { of: assessments });
  if (!a) throw new NotFoundError("Không tìm thấy phiếu kiểm tra.");
  return { ...a.a, status: a.a.status as InspectionStatus, unitId: a.unitId, cycleStatus: a.cycleStatus, feedbackWindowDays: a.feedbackWindowDays };
}
type LockedInspection = Awaited<ReturnType<typeof lockInspection>>;

/** Chỉ người được giao, chu kỳ còn mở, phiếu chưa công bố; kiểm tra lại tách quyền (BR-23, lớp service). */
async function assertAssessorCanEdit(tx: DbOrTx, actor: ActorLike, a: LockedInspection) {
  assertCan(actor, "inspections.score", { assigned: a.assessorId === actor.id }, "Bạn không được giao chấm phiếu này.");
  if (a.assessorId !== actor.id) throw new ForbiddenError("Bạn không được giao chấm phiếu này.");
  if (a.cycleStatus !== "open") throw new ValidationError("Chu kỳ không ở trạng thái đang diễn ra.");
  if (PUBLISHED.includes(a.status)) throw new ValidationError("Phiếu đã công bố, không sửa được.");
  await assertDutySegregation(tx, actor, a.areaId, a.cycleId, "score");
}

async function startIfNeeded(tx: DbOrTx, a: LockedInspection) {
  if (a.status === "not_started") await tx.update(assessments).set({ status: "in_progress" }).where(eq(assessments.id, a.id));
}

async function lockInspectionItem(tx: DbOrTx, itemId: string) {
  assertUuid(itemId, "dòng chấm");
  const item = await tx.query.assessmentItems.findFirst({ where: eq(assessmentItems.id, itemId) });
  if (!item) throw new NotFoundError("Không tìm thấy dòng chấm.");
  const a = await lockInspection(tx, item.assessmentId);
  return { item, a };
}

export const saveInspectionItemSchema = z.object({
  score: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.null()]).optional(),
  na: z.boolean().optional(),
  note: z.string().trim().max(2000, "Nhận xét tối đa 2000 ký tự.").nullable().optional(),
  rootCause: z.string().trim().max(2000).nullable().optional(),
  proposedAction: z.string().trim().max(2000).nullable().optional(),
  severity: z.enum(["safety", "housekeeping", "procurement"]).nullable().optional(),
});
const empty = (s: string | null | undefined) => (s === undefined ? undefined : s && s.length ? s : null);

/** Lưu một dòng chấm kiểm tra. Không bao giờ đụng tới phiếu tự đánh giá (BR-13). */
export async function saveInspectionItem(tx: DbOrTx, actor: ActorLike, itemId: string, input: unknown) {
  const v = saveInspectionItemSchema.parse(input);
  const { item, a } = await lockInspectionItem(tx, itemId);
  await assertAssessorCanEdit(tx, actor, a);
  const patch: Partial<typeof assessmentItems.$inferInsert> = {};
  const scoreChange = v.score !== undefined || v.na !== undefined;
  if (scoreChange && item.naAuto)
    throw new ValidationError("Tiêu chí này tự để Không áp dụng vì kỳ trước chưa có kết quả chính thức.");
  if (v.na === true) {
    patch.isNotApplicable = true;
    patch.score = null;
  } else if (v.score !== undefined) {
    patch.score = v.score;
    patch.isNotApplicable = false;
  } else if (v.na === false) patch.isNotApplicable = false;
  if (v.note !== undefined) patch.note = empty(v.note);
  if (v.rootCause !== undefined) patch.rootCause = empty(v.rootCause);
  if (v.proposedAction !== undefined) patch.proposedAction = empty(v.proposedAction);
  if (v.severity !== undefined && v.severity !== item.severity) {
    patch.severity = v.severity;
    // BR-19: đổi mức độ khi chấm phải ghi audit.
    await auditLog(tx, {
      userId: actor.id,
      action: "update",
      type: "assessment_item",
      id: itemId,
      before: { severity: item.severity },
      after: { severity: v.severity },
    });
  }
  if (Object.keys(patch).length === 0) return projectedScore(tx, a.id);
  if (scoreChange) {
    patch.scoredBy = actor.id;
    patch.scoredAt = new Date();
  }
  await startIfNeeded(tx, a);
  await tx.update(assessmentItems).set(patch).where(eq(assessmentItems.id, itemId));
  if (scoreChange && (item.score !== (patch.score ?? null) || item.isNotApplicable !== patch.isNotApplicable)) {
    await auditLog(tx, {
      userId: actor.id,
      action: "score",
      type: "assessment_item",
      id: itemId,
      before: { score: item.score, na: item.isNotApplicable },
      after: { score: patch.score ?? null, na: patch.isNotApplicable ?? false },
    });
    await emit(tx, "AssessmentItemScored", { assessmentId: a.id, itemId, actorId: actor.id });
  }
  return projectedScore(tx, a.id);
}

export async function addInspectionPhoto(tx: DbOrTx, actor: ActorLike, itemId: string, bytes: Buffer) {
  const { item, a } = await lockInspectionItem(tx, itemId);
  await assertAssessorCanEdit(tx, actor, a);
  const [n] = await tx.select({ n: count() }).from(assessmentItemMedia).where(eq(assessmentItemMedia.assessmentItemId, itemId));
  if ((n?.n ?? 0) >= 6) throw new ValidationError("Mỗi tiêu chí tối đa 6 ảnh.");
  const [ctx] = await tx
    .select({ cycleCode: cycles.code, areaCode: areas.code, criterionCode: criteria.code })
    .from(assessmentItems)
    .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.id, itemId));
  if (!ctx) throw new NotFoundError("Không tìm thấy dòng chấm.");
  const saved = await saveEvidence(tx, {
    bytes,
    kind: "before",
    uploadedBy: actor.id,
    codes: ctx,
    ids: { areaId: a.areaId, cycleId: a.cycleId, criterionId: item.criterionId },
  });
  await startIfNeeded(tx, a);
  await tx.insert(assessmentItemMedia).values({ assessmentItemId: itemId, mediaId: saved.id });
  await auditLog(tx, { userId: actor.id, action: "create", type: "assessment_item_media", id: itemId, after: { mediaId: saved.id } });
  return { mediaId: saved.id };
}

export async function removeInspectionPhoto(tx: DbOrTx, actor: ActorLike, itemId: string, mediaId: string) {
  assertUuid(mediaId, "ảnh");
  const { a } = await lockInspectionItem(tx, itemId);
  await assertAssessorCanEdit(tx, actor, a);
  const del = await tx
    .delete(assessmentItemMedia)
    .where(and(eq(assessmentItemMedia.assessmentItemId, itemId), eq(assessmentItemMedia.mediaId, mediaId)))
    .returning({ mediaId: assessmentItemMedia.mediaId });
  if (del.length === 0) throw new NotFoundError("Không tìm thấy ảnh.");
  await auditLog(tx, { userId: actor.id, action: "delete", type: "assessment_item_media", id: itemId, before: { mediaId } });
}

export const inspectionConclusionSchema = z.object({
  strengths: z.string().trim().max(4000).optional().default(""),
  improvements: z.string().trim().max(4000).optional().default(""),
});

export async function saveInspectionConclusion(tx: DbOrTx, actor: ActorLike, id: string, input: unknown) {
  const v = inspectionConclusionSchema.parse(input);
  const a = await lockInspection(tx, id);
  await assertAssessorCanEdit(tx, actor, a);
  await startIfNeeded(tx, a);
  await tx
    .update(assessments)
    .set({ strengths: v.strengths || null, improvements: v.improvements || null })
    .where(eq(assessments.id, id));
}

async function inspectionIssues(conn: DbOrTx, rows: Awaited<ReturnType<typeof scoringRows>>) {
  const evidenceMax = await readSetting("evidence_required_max_score", conn);
  return itemIssues(
    rows.map((r) => ({ ...r, photoCount: r.photoIds.length })),
    evidenceMax,
    { commentMaxScore: evidenceMax },
  );
}

/** Phiếu tự đánh giá cùng kỳ cùng khu vực đã nộp (để đối chiếu, BR-14). */
async function submittedSelfOf(conn: DbOrTx, cycleId: string, areaId: string) {
  return conn.query.assessments.findFirst({
    where: and(
      eq(assessments.kind, "self"),
      eq(assessments.cycleId, cycleId),
      eq(assessments.areaId, areaId),
      inArray(assessments.status, ["pending_review", "approved"]),
    ),
  });
}

/**
 * Công bố phiếu kiểm tra: chặn nếu còn thiếu sót, tính điểm và xếp loại, gắn cờ chênh lệch lớn
 * với phiếu tự đánh giá cùng kỳ (BR-14), khóa phiếu, báo đơn vị (InspectionPublished).
 */
export async function publishInspection(tx: DbOrTx, actor: ActorLike, id: string) {
  const a = await lockInspection(tx, id);
  await assertAssessorCanEdit(tx, actor, a);
  const rows = await scoringRows(tx, id);
  const issues = await inspectionIssues(tx, rows);
  if (issues.length) throw new ValidationError("Phiếu còn thiếu thông tin, chưa công bố được.", issues.map((i) => i.message));
  const score = calculateScore(rows.map(toItemScore));
  if (score === null) throw new ValidationError("Không tính được điểm: mọi tiêu chí đều Không áp dụng.");
  const classification = classify(score, await readSetting("classification_thresholds", tx));

  const self = await submittedSelfOf(tx, a.cycleId, a.areaId);
  let flagged = 0;
  if (self) {
    const gapItem = await readSetting("large_gap_item", tx);
    const selfItems = await tx
      .select({ criterionId: assessmentItems.criterionId, score: assessmentItems.score, na: assessmentItems.isNotApplicable })
      .from(assessmentItems)
      .where(eq(assessmentItems.assessmentId, self.id));
    const byCriterion = new Map(selfItems.map((s) => [s.criterionId, s]));
    for (const r of rows) {
      const s = byCriterion.get(r.criterionId);
      const flag = !!s && !s.na && s.score !== null && r.score !== null && !r.isNotApplicable && Math.abs(s.score - r.score) >= gapItem;
      if (flag) flagged++;
      await tx.update(assessmentItems).set({ largeGapFlag: flag }).where(eq(assessmentItems.id, r.id));
    }
  }
  await tx
    .update(assessments)
    .set({ status: "published", score, classification, publishedAt: new Date(), publishedBy: actor.id })
    .where(eq(assessments.id, id));
  await auditLog(tx, {
    userId: actor.id,
    action: "publish",
    type: "assessment",
    id,
    after: { kind: "inspection", score, classification, largeGapItems: flagged, selfScore: self?.score ?? null },
  });
  await emit(tx, "InspectionPublished", { assessmentId: id, actorId: actor.id });
  return { score, classification, flagged };
}

/** Hạn gửi ý kiến: ngày công bố (giờ Việt Nam) + feedback_window_days của chu kỳ (BR-15). */
export function feedbackDeadline(publishedAt: Date | null, windowDays: number): string | null {
  return publishedAt ? addDaysISO(todayVN(publishedAt), windowDays) : null;
}

export const feedbackSchema = z.object({
  content: z.string().trim().min(5, "Ý kiến tối thiểu 5 ký tự.").max(4000, "Ý kiến tối đa 4000 ký tự."),
});

/** Đơn vị gửi ý kiến về kết quả kiểm tra trong hạn; không làm đổi điểm (BR-15). */
export async function submitInspectionFeedback(tx: DbOrTx, actor: ActorLike, id: string, input: unknown, today = todayVN()) {
  const v = feedbackSchema.parse(input);
  const a = await lockInspection(tx, id);
  assertCan(actor, "inspections.feedback", { unitId: a.unitId }, "Chỉ đơn vị được kiểm tra mới gửi ý kiến.");
  if (!PUBLISHED.includes(a.status)) throw new ValidationError("Phiếu chưa công bố.");
  const deadline = feedbackDeadline(a.publishedAt, a.feedbackWindowDays);
  if (!deadline || today > deadline) throw new ValidationError("Đã hết hạn gửi ý kiến phản hồi.");
  const [row] = await tx.insert(assessmentFeedback).values({ assessmentId: id, userId: actor.id, content: v.content }).returning();
  if (a.status === "published") await tx.update(assessments).set({ status: "has_feedback" }).where(eq(assessments.id, id));
  await auditLog(tx, { userId: actor.id, action: "create", type: "assessment_feedback", id: row!.id, after: { assessmentId: id } });
  await emit(tx, "InspectionFeedbackSubmitted", { assessmentId: id, actorId: actor.id });
  return { id: row!.id };
}

/** Chi tiết phiếu kiểm tra cho người chấm, Ban Điều phối, lãnh đạo, đơn vị (sau khi công bố). */
export async function loadInspection(conn: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  assertUuid(id);
  const [head] = await conn
    .select({
      a: assessments,
      areaCode: areas.code,
      areaName: areas.name,
      unitId: units.id,
      unitName: units.name,
      areaTypeName: areaTypes.name,
      cycleName: cycles.name,
      cycleStatus: cycles.status,
      feedbackWindowDays: cycles.feedbackWindowDays,
      roundName: inspectionRounds.name,
      plannedOn: inspectionRounds.plannedOn,
      assessorName: user.name,
    })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .innerJoin(user, eq(user.id, assessments.assessorId))
    .innerJoin(inspectionRounds, eq(inspectionRounds.id, assessments.inspectionRoundId))
    .where(and(eq(assessments.id, id), eq(assessments.kind, "inspection")));
  if (!head) throw new NotFoundError("Không tìm thấy phiếu kiểm tra.");
  const a = { ...head.a, status: head.a.status as InspectionStatus };
  const published = PUBLISHED.includes(a.status);
  const scope = inspectionViewScope(actor);
  const isAssessor = a.assessorId === actor.id;
  const allowed = isAssessor || scope === "global" || (scope === "unit" && actor.unitId === head.unitId && published);
  if (!allowed) throw new ForbiddenError("Bạn không có quyền xem phiếu kiểm tra này.");

  const rows = await scoringRows(conn, id);
  const issues = await inspectionIssues(conn, rows);
  const self = published ? await submittedSelfOf(conn, a.cycleId, a.areaId) : null;
  const selfItems = self
    ? await conn
        .select({ criterionId: assessmentItems.criterionId, score: assessmentItems.score, na: assessmentItems.isNotApplicable })
        .from(assessmentItems)
        .where(eq(assessmentItems.assessmentId, self.id))
    : [];
  const largeGapFlags = new Map(
    (
      await conn
        .select({ id: assessmentItems.id, flag: assessmentItems.largeGapFlag })
        .from(assessmentItems)
        .where(eq(assessmentItems.assessmentId, id))
    ).map((r) => [r.id, r.flag]),
  );
  const items = rows.map((r) => {
    const s = selfItems.find((x) => x.criterionId === r.criterionId);
    return {
      ...r,
      compare: published && self ? { selfScore: s?.score ?? null, selfNa: s?.na ?? false, largeGap: largeGapFlags.get(r.id) ?? false } : undefined,
    };
  });
  const feedback = await conn
    .select({ id: assessmentFeedback.id, content: assessmentFeedback.content, submittedAt: assessmentFeedback.submittedAt, userName: user.name })
    .from(assessmentFeedback)
    .innerJoin(user, eq(user.id, assessmentFeedback.userId))
    .where(eq(assessmentFeedback.assessmentId, id))
    .orderBy(asc(assessmentFeedback.submittedAt));
  const deadline = feedbackDeadline(a.publishedAt, head.feedbackWindowDays);
  const open = head.cycleStatus === "open";
  const conflict = isAssessor && !published ? await dutyConflict(conn, actor.id, a.areaId, a.cycleId, "score") : null;
  return {
    assessment: a,
    area: { code: head.areaCode, name: head.areaName, typeName: head.areaTypeName },
    unit: { id: head.unitId, name: head.unitName },
    cycle: { id: a.cycleId, name: head.cycleName, status: head.cycleStatus },
    round: { id: a.inspectionRoundId, name: head.roundName, plannedOn: head.plannedOn },
    assessorName: head.assessorName,
    items,
    issues,
    thresholds: await readSetting("classification_thresholds", conn),
    evidenceMax: await readSetting("evidence_required_max_score", conn),
    self: self ? { id: self.id, score: self.score, status: self.status } : null,
    feedback,
    feedbackDeadline: deadline,
    blocked: conflict ? dutyMessage(conflict, "score") : null,
    can: {
      edit: isAssessor && open && !published && !conflict && can(actor, "inspections.score", { assigned: true }),
      feedback: open && published && !!deadline && today <= deadline && can(actor, "inspections.feedback", { unitId: head.unitId }),
    },
  };
}

/* ===================== Chênh lệch ===================== */

/**
 * Màn hình chênh lệch cho Ban Điều phối (BR-14): mỗi phiếu kiểm tra đã công bố so với phiếu tự đánh giá
 * cùng kỳ, cùng khu vực. Δ = điểm tự đánh giá − điểm kiểm tra; mặc định chỉ hiện Δ ≥ large_gap_total.
 */
export async function gapReport(conn: DbOrTx, actor: ActorLike, input: { cycleId?: string; all?: boolean } = {}) {
  if (!hasPerm(actor, ["inspections.schedule", "dashboard.school"]) || inspectionViewScope(actor) !== "global")
    throw new ForbiddenError();
  const threshold = await readSetting("large_gap_total", conn);
  const cycleList = await conn
    .select({ id: cycles.id, name: cycles.name, status: cycles.status })
    .from(cycles)
    .orderBy(desc(cycles.startsOn));
  const cycleId = input.cycleId && cycleList.some((c) => c.id === input.cycleId) ? input.cycleId : cycleList[0]?.id;
  if (!cycleId) return { threshold, cycles: cycleList, cycleId: null, rows: [] };
  const self = conn
    .select({ areaId: assessments.areaId, score: assessments.score, id: assessments.id })
    .from(assessments)
    .where(and(eq(assessments.kind, "self"), eq(assessments.cycleId, cycleId), inArray(assessments.status, ["pending_review", "approved"])))
    .as("self");
  const rows = await conn
    .select({
      id: assessments.id,
      type: assessments.inspectionType,
      inspectionScore: assessments.score,
      selfScore: self.score,
      selfId: self.id,
      publishedAt: assessments.publishedAt,
      areaCode: areas.code,
      areaName: areas.name,
      unitName: units.name,
      flagged: sql<number>`(select count(*)::int from ${assessmentItems} where ${assessmentItems.assessmentId} = ${assessments.id} and ${assessmentItems.largeGapFlag})`,
    })
    .from(assessments)
    .innerJoin(self, eq(self.areaId, assessments.areaId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .where(
      and(
        eq(assessments.kind, "inspection"),
        eq(assessments.cycleId, cycleId),
        inArray(assessments.status, PUBLISHED),
        isNotNull(assessments.score),
      ),
    )
    .orderBy(asc(units.code), asc(areas.code));
  const withDelta = rows
    .map((r) => ({ ...r, delta: Math.round(((r.selfScore ?? 0) - (r.inspectionScore ?? 0)) * 100) / 100 }))
    .filter((r) => input.all || r.delta >= threshold)
    .sort((x, y) => y.delta - x.delta);
  return { threshold, cycles: cycleList, cycleId, rows: withDelta };
}
