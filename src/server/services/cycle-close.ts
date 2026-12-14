import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areaTypes,
  areas,
  assessmentItems,
  assessments,
  correctiveActions,
  criteria,
  cycleCriteriaSets,
  cycleResults,
  cycleUnits,
  cycles,
  redTags,
  units,
} from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { pickOfficial, type OfficialCandidate } from "@/server/domain/results/official";
import { rankByPeerGroup, type AreaResult } from "@/server/domain/results/ranking";
import { classify } from "@/server/domain/scoring/classification";
import { calculateByGroup, type ItemScore, type ItemValue } from "@/server/domain/scoring/score-calculator";
import { emit } from "@/server/events";
import { readSetting } from "@/server/settings/get-setting";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

/** Khu vực thuộc kỳ: khu vực đang hoạt động của đơn vị tham gia, loại khu vực có bộ tiêu chí trong kỳ. */
export async function cycleAreas(conn: DbOrTx, cycleId: string) {
  return conn
    .select({
      areaId: areas.id,
      areaCode: areas.code,
      areaName: areas.name,
      unitId: units.id,
      unitName: units.name,
      peerGroup: areaTypes.peerGroup,
      riskLevel: areaTypes.riskLevel,
    })
    .from(cycleUnits)
    .innerJoin(units, eq(units.id, cycleUnits.unitId))
    .innerJoin(areas, and(eq(areas.unitId, units.id), eq(areas.isActive, true), isNull(areas.deletedAt)))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .innerJoin(cycleCriteriaSets, and(eq(cycleCriteriaSets.cycleId, cycleId), eq(cycleCriteriaSets.areaTypeId, areas.areaTypeId)))
    .where(eq(cycleUnits.cycleId, cycleId))
    .orderBy(asc(units.name), asc(areas.name));
}

/** Điểm S1..S5 của từng phiếu (cùng công thức BR-03). */
export async function groupScoresFor(conn: DbOrTx, assessmentIds: string[]) {
  const out = new Map<string, Record<FiveS, number | null>>();
  if (assessmentIds.length === 0) return out;
  const rows = await conn
    .select({
      assessmentId: assessmentItems.assessmentId,
      score: assessmentItems.score,
      isNotApplicable: assessmentItems.isNotApplicable,
      weight: criteria.weight,
      maxScore: criteria.maxScore,
      group: criteria.group,
    })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(inArray(assessmentItems.assessmentId, assessmentIds));
  const byA = new Map<string, ItemScore[]>();
  for (const r of rows)
    byA.set(r.assessmentId, [
      ...(byA.get(r.assessmentId) ?? []),
      { score: (r.score as ItemValue | null) ?? null, isNotApplicable: r.isNotApplicable, weight: r.weight, maxScore: r.maxScore, group: r.group },
    ]);
  for (const [id, items] of byA) out.set(id, calculateByGroup(items));
  return out;
}

/**
 * BR-17 cho cả kỳ: mỗi khu vực một phiếu chính thức (hoặc null). Dùng khi đóng kỳ và để tạm tính
 * điểm kỳ đang mở trên bảng điều khiển.
 */
export async function resolveOfficialForCycle(conn: DbOrTx, cycleId: string) {
  const source = await readSetting("official_score_source", conn);
  const rows = await conn
    .select({
      id: assessments.id,
      areaId: assessments.areaId,
      kind: assessments.kind,
      inspectionType: assessments.inspectionType,
      status: assessments.status,
      score: assessments.score,
      publishedAt: assessments.publishedAt,
      reviewedAt: assessments.reviewedAt,
    })
    .from(assessments)
    .where(eq(assessments.cycleId, cycleId));
  const byArea = new Map<string, (OfficialCandidate & { areaId: string })[]>();
  for (const r of rows) {
    const at = (r.kind === "inspection" ? r.publishedAt : r.reviewedAt)?.toISOString() ?? null;
    byArea.set(r.areaId, [...(byArea.get(r.areaId) ?? []), { ...r, at }]);
  }
  const out = new Map<string, OfficialCandidate & { areaId: string }>();
  for (const [areaId, list] of byArea) {
    const pick = pickOfficial(list, source);
    if (pick) out.set(areaId, pick);
  }
  return out;
}

/** Một khu vực (tiện cho kiểm thử và màn hình chi tiết). */
export async function resolveOfficialAssessment(conn: DbOrTx, areaId: string, cycleId: string) {
  return (await resolveOfficialForCycle(conn, cycleId)).get(areaId) ?? null;
}

/** Tính kết quả kỳ (chưa ghi): dòng khu vực, dòng đơn vị theo nhóm có xếp hạng. */
export async function computeCycleResults(conn: DbOrTx, cycleId: string, today = todayVN()) {
  const [areaRows, official, thresholds, reviewDays] = await Promise.all([
    cycleAreas(conn, cycleId),
    resolveOfficialForCycle(conn, cycleId),
    readSetting("classification_thresholds", conn),
    readSetting("red_tag_review_days", conn),
  ]);
  const gs = await groupScoresFor(conn, [...official.values()].map((o) => o.id));
  const empty = { S1: null, S2: null, S3: null, S4: null, S5: null } as Record<FiveS, number | null>;

  const overdue = await conn
    .select({ areaId: correctiveActions.areaId, n: sql<number>`count(*)::int` })
    .from(correctiveActions)
    .where(and(eq(correctiveActions.cycleId, cycleId), sql`${correctiveActions.status} <> 'closed'`, lt(correctiveActions.dueOn, today)))
    .groupBy(correctiveActions.areaId);
  const overdueBy = new Map(overdue.map((r) => [r.areaId, r.n]));
  const backlogBy = new Map<string, number>();
  if (reviewDays !== null) {
    const bl = await conn
      .select({ areaId: redTags.areaId, n: sql<number>`count(*)::int` })
      .from(redTags)
      .where(and(inArray(redTags.status, ["tagged", "pending_decision"]), lt(redTags.taggedOn, addDaysISO(today, -reviewDays))))
      .groupBy(redTags.areaId);
    for (const r of bl) backlogBy.set(r.areaId, r.n);
  }

  const areaResults = areaRows.map((a) => {
    const o = official.get(a.areaId) ?? null;
    return {
      ...a,
      officialAssessmentId: o?.id ?? null,
      score: o?.score ?? null,
      classification: o?.score != null ? classify(o.score, thresholds) : null,
      groupScores: (o && gs.get(o.id)) || empty,
      overdueCount: overdueBy.get(a.areaId) ?? 0,
      redTagBacklogCount: backlogBy.get(a.areaId) ?? 0,
    };
  });
  const ranked = rankByPeerGroup(areaResults satisfies AreaResult[]);
  const unitResults = ranked.map((u) => {
    const inGroup = areaResults.filter((a) => a.unitId === u.unitId && a.peerGroup === u.peerGroup);
    const classification = u.score !== null ? classify(u.score, thresholds) : null;
    return {
      ...u,
      unitName: inGroup[0]!.unitName,
      classification,
      needsImprovement: classification === "needs_improvement",
      overdueCount: inGroup.reduce((s, a) => s + a.overdueCount, 0),
      redTagBacklogCount: inGroup.reduce((s, a) => s + a.redTagBacklogCount, 0),
    };
  });
  return { areaResults, unitResults, thresholds };
}

async function loadCycle(conn: DbOrTx, id: string) {
  const c = await conn.query.cycles.findFirst({ where: eq(cycles.id, id) });
  if (!c) throw new NotFoundError("Không tìm thấy chu kỳ.");
  return c;
}

/** Bước 1 của đóng kỳ: xem trước những gì sẽ chốt và những phiếu sẽ bị khóa khi chưa xong. */
export async function closePreview(conn: DbOrTx, actor: ActorLike, cycleId: string, today = todayVN()) {
  assertCan(actor, "cycles.close");
  const cycle = await loadCycle(conn, cycleId);
  const { areaResults, unitResults } = await computeCycleResults(conn, cycleId, today);
  const [pending] = await conn
    .select({
      self: sql<number>`count(*) filter (where ${assessments.kind} = 'self' and ${assessments.status} <> 'approved')::int`,
      inspection: sql<number>`count(*) filter (where ${assessments.kind} = 'inspection' and ${assessments.status} in ('not_started','in_progress'))::int`,
    })
    .from(assessments)
    .where(eq(assessments.cycleId, cycleId));
  return {
    cycle,
    canClose: cycle.status === "open",
    areasTotal: areaResults.length,
    withOfficial: areaResults.filter((a) => a.score !== null).length,
    withoutOfficial: areaResults.filter((a) => a.score === null),
    pendingSelf: pending?.self ?? 0,
    pendingInspection: pending?.inspection ?? 0,
    needsImprovement: unitResults.filter((u) => u.needsImprovement),
    unitResults,
  };
}

export const closeCycleSchema = z.object({
  confirmCode: z.string().trim().min(1, "Nhập mã chu kỳ để xác nhận."),
});

/**
 * BR-33: đóng kỳ trong một transaction: gắn is_official (BR-17), ghi cycle_results có xếp hạng theo nhóm (BR-32),
 * đánh dấu đơn vị cần cải thiện, khóa kỳ (trigger DB khóa phiếu), ghi audit, phát CycleClosed. Không đảo ngược.
 */
export async function closeCycle(tx: DbOrTx, actor: ActorLike, cycleId: string, input: unknown, today = todayVN()) {
  assertCan(actor, "cycles.close", undefined, "Chỉ Ban Điều phối được đóng kỳ.");
  const v = closeCycleSchema.parse(input);
  const [cycle] = await tx.select().from(cycles).where(eq(cycles.id, cycleId)).for("update");
  if (!cycle) throw new NotFoundError("Không tìm thấy chu kỳ.");
  if (cycle.status === "closed") throw new ValidationError("Chu kỳ đã đóng trước đó, không đóng lại được.");
  if (cycle.status !== "open") throw new ValidationError("Chỉ đóng được chu kỳ đang mở.");
  if (v.confirmCode !== cycle.code) throw new ValidationError(`Mã xác nhận không khớp. Nhập đúng mã chu kỳ ${cycle.code}.`);

  const { areaResults, unitResults } = await computeCycleResults(tx, cycleId, today);
  const officialIds = areaResults.map((a) => a.officialAssessmentId).filter((x): x is string => !!x);
  await tx.update(assessments).set({ isOfficial: false }).where(and(eq(assessments.cycleId, cycleId), eq(assessments.isOfficial, true)));
  if (officialIds.length) await tx.update(assessments).set({ isOfficial: true }).where(inArray(assessments.id, officialIds));

  const values = [
    ...areaResults.map((a) => ({
      cycleId,
      unitId: a.unitId,
      areaId: a.areaId,
      peerGroup: a.peerGroup,
      score: a.score,
      classification: a.classification,
      rank: null,
      rankOf: null,
      groupScores: a.groupScores,
      overdueCount: a.overdueCount,
      redTagBacklogCount: a.redTagBacklogCount,
      officialAssessmentId: a.officialAssessmentId,
      needsImprovement: a.classification === "needs_improvement",
      isDemo: cycle.isDemo,
    })),
    ...unitResults.map((u) => ({
      cycleId,
      unitId: u.unitId,
      areaId: null,
      peerGroup: u.peerGroup,
      score: u.score,
      classification: u.classification,
      rank: u.rank,
      rankOf: u.rankOf,
      groupScores: u.groupScores,
      overdueCount: u.overdueCount,
      redTagBacklogCount: u.redTagBacklogCount,
      officialAssessmentId: null,
      needsImprovement: u.needsImprovement,
      isDemo: cycle.isDemo,
    })),
  ];
  for (let i = 0; i < values.length; i += 200) await tx.insert(cycleResults).values(values.slice(i, i + 200));

  const closedAt = new Date();
  await tx.update(cycles).set({ status: "closed", closedBy: actor.id, closedAt }).where(eq(cycles.id, cycleId));
  const summary = {
    areas: areaResults.length,
    official: officialIds.length,
    needsImprovement: [...new Set(unitResults.filter((u) => u.needsImprovement).map((u) => u.unitId))].length,
  };
  await auditLog(tx, { userId: actor.id, action: "close", type: "cycle", id: cycleId, before: { status: cycle.status }, after: { status: "closed", ...summary } });
  await emit(tx, "CycleClosed", { cycleId, actorId: actor.id });
  return summary;
}
