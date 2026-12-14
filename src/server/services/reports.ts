// Dữ liệu báo cáo kỳ đã đóng (P08). Chỉ đọc từ dữ liệu đã chốt; đơn vị chỉ thấy đơn vị mình.
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { FIVE_S, type FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areas,
  assessmentItems,
  assessments,
  correctiveActions,
  criteria,
  cycleResults,
  cycles,
  redTags,
  units,
  user,
} from "@/server/db/schema";
import type { Actor } from "@/server/authz/actor";
import { scopeOf } from "@/server/authz/authorize";
import { comparisonCycles, semesterLabel } from "@/server/domain/results/semester";
import { classify } from "@/server/domain/scoring/classification";
import { round2 } from "@/server/domain/scoring/score-calculator";
import { readSetting } from "@/server/settings/get-setting";
import { unitRowsOf } from "./dashboard";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

/** Phạm vi xem báo cáo: toàn trường hoặc chỉ đơn vị của mình. */
export function reportScope(actor: ActorLike): { kind: "global" } | { kind: "unit"; unitId: string } {
  const s = scopeOf(actor, "reports.export");
  if (s === "global") return { kind: "global" };
  if (s && actor.unitId) return { kind: "unit", unitId: actor.unitId };
  throw new ForbiddenError("Bạn không có quyền xem báo cáo.");
}

const mean = (xs: number[]) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export async function closedCycleList(conn: DbOrTx) {
  return conn
    .select({ id: cycles.id, code: cycles.code, name: cycles.name, startsOn: cycles.startsOn, endsOn: cycles.endsOn, semesterPhase: cycles.semesterPhase, closedAt: cycles.closedAt })
    .from(cycles)
    .where(eq(cycles.status, "closed"))
    .orderBy(desc(cycles.startsOn));
}

async function areaRowsFor(conn: DbOrTx, cycleId: string, unitId?: string) {
  return conn
    .select({
      areaId: areas.id,
      areaCode: areas.code,
      areaName: areas.name,
      unitId: units.id,
      unitCode: units.code,
      unitName: units.name,
      peerGroup: cycleResults.peerGroup,
      score: cycleResults.score,
      classification: cycleResults.classification,
      groupScores: cycleResults.groupScores,
      overdueCount: cycleResults.overdueCount,
      redTagBacklogCount: cycleResults.redTagBacklogCount,
    })
    .from(cycleResults)
    .innerJoin(areas, eq(areas.id, cycleResults.areaId))
    .innerJoin(units, eq(units.id, cycleResults.unitId))
    .where(and(eq(cycleResults.cycleId, cycleId), isNotNull(cycleResults.areaId), unitId ? eq(cycleResults.unitId, unitId) : undefined))
    .orderBy(asc(units.code), asc(areas.code));
}

/** Tiêu chí bị chấm 1-2 trên phiếu chính thức của kỳ (cần cải thiện). */
async function weakCriteria(conn: DbOrTx, cycleId: string, unitId?: string, limit = 8) {
  return conn
    .select({ code: criteria.code, content: criteria.content, times: sql<number>`count(*)::int` })
    .from(assessmentItems)
    .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .where(
      and(eq(assessments.cycleId, cycleId), eq(assessments.isOfficial, true), lte(assessmentItems.score, 2), unitId ? eq(areas.unitId, unitId) : undefined),
    )
    .groupBy(criteria.code, criteria.content)
    .orderBy(desc(sql`count(*)`), asc(criteria.code))
    .limit(limit);
}

export async function correctiveRowsFor(conn: DbOrTx, cycleId: string, unitId?: string) {
  return conn
    .select({
      code: correctiveActions.code,
      unitName: units.name,
      areaName: areas.name,
      criterionCode: criteria.code,
      description: correctiveActions.description,
      severity: correctiveActions.severity,
      status: correctiveActions.status,
      dueOn: correctiveActions.dueOn,
      actualCompletedOn: correctiveActions.actualCompletedOn,
      responsible: user.name,
    })
    .from(correctiveActions)
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .innerJoin(criteria, eq(criteria.id, correctiveActions.criterionId))
    .leftJoin(user, eq(user.id, correctiveActions.responsibleUserId))
    .where(and(eq(correctiveActions.cycleId, cycleId), unitId ? eq(correctiveActions.unitId, unitId) : undefined))
    .orderBy(asc(units.code), asc(correctiveActions.code));
}

/** Thẻ đỏ gắn trong thời gian kỳ, hoặc còn tồn đến cuối kỳ. */
export async function redTagRowsFor(conn: DbOrTx, cycle: { startsOn: string; endsOn: string }, unitId?: string) {
  return conn
    .select({
      code: redTags.code,
      unitName: units.name,
      areaName: areas.name,
      itemName: redTags.itemName,
      reason: redTags.reason,
      status: redTags.status,
      taggedOn: redTags.taggedOn,
      decision: redTags.decision,
      processedOn: redTags.processedOn,
    })
    .from(redTags)
    .innerJoin(units, eq(units.id, redTags.unitId))
    .innerJoin(areas, eq(areas.id, redTags.areaId))
    .where(
      and(
        unitId ? eq(redTags.unitId, unitId) : undefined,
        lte(redTags.taggedOn, cycle.endsOn),
        or(gte(redTags.taggedOn, cycle.startsOn), inArray(redTags.status, ["tagged", "pending_decision"])),
      ),
    )
    .orderBy(asc(units.code), asc(redTags.code));
}

function avgGroups(rows: { score: number | null; groupScores: Record<FiveS, number | null> }[]) {
  const out = {} as Record<FiveS, number | null>;
  const scored = rows.filter((r) => r.score !== null);
  for (const s of FIVE_S) out[s] = mean(scored.map((r) => r.groupScores[s]).filter((v): v is number => v !== null));
  return out;
}

/** Toàn bộ dữ liệu một báo cáo kỳ. cycleId bỏ trống thì lấy kỳ đã đóng mới nhất. */
export async function reportData(conn: DbOrTx, actor: ActorLike, cycleId?: string | null) {
  const scope = reportScope(actor);
  const unitId = scope.kind === "unit" ? scope.unitId : undefined;
  const closed = await closedCycleList(conn);
  if (!closed.length) return null;
  let cycle = cycleId ? closed.find((c) => c.id === cycleId) : closed[0];
  if (!cycle) {
    const exists = cycleId ? await conn.query.cycles.findFirst({ where: eq(cycles.id, cycleId) }) : null;
    if (!exists) throw new NotFoundError("Không tìm thấy chu kỳ.");
    throw new ValidationError("Báo cáo chỉ có cho chu kỳ đã đóng.");
  }
  cycle = cycle!;

  const thresholds = await readSetting("classification_thresholds", conn);
  const unitRows = (await unitRowsOf(conn, cycle.id)).filter((r) => !unitId || r.unitId === unitId);
  const areaRows = await areaRowsFor(conn, cycle.id, unitId);
  const unitName = unitId ? (await conn.query.units.findFirst({ where: eq(units.id, unitId) }))?.name ?? null : null;

  // So sánh: kỳ trước, học kỳ trước, cùng giai đoạn học kỳ trước.
  const refs = comparisonCycles(cycle, closed);
  const refIds = [refs.previous, refs.previousSemester, refs.samePhasePreviousSemester].filter((c): c is NonNullable<typeof c> => !!c).map((c) => c.id);
  const refRows = refIds.length
    ? await conn
        .select({ cycleId: cycleResults.cycleId, unitId: cycleResults.unitId, areaId: cycleResults.areaId, peerGroup: cycleResults.peerGroup, score: cycleResults.score })
        .from(cycleResults)
        .where(and(inArray(cycleResults.cycleId, refIds), unitId ? eq(cycleResults.unitId, unitId) : undefined))
    : [];
  const scoreOf = (cid: string | undefined) => {
    if (!cid) return { overall: null as number | null, byUnit: new Map<string, number | null>() };
    const rows = refRows.filter((r) => r.cycleId === cid);
    return {
      overall: mean(rows.filter((r) => r.areaId !== null && r.score !== null).map((r) => r.score!)),
      byUnit: new Map(rows.filter((r) => r.areaId === null).map((r) => [`${r.unitId}|${r.peerGroup}`, r.score])),
    };
  };
  const overall = mean(areaRows.filter((a) => a.score !== null).map((a) => a.score!));
  const comparisons = [
    { key: "previous", label: "Kỳ trước", cycle: refs.previous },
    { key: "previousSemester", label: `Học kỳ trước (${semesterLabel(refs.previousSemesterKey)})`, cycle: refs.previousSemester },
    { key: "samePhase", label: "Cùng giai đoạn học kỳ trước", cycle: refs.samePhasePreviousSemester },
  ].map((c) => {
    const s = scoreOf(c.cycle?.id);
    return {
      ...c,
      score: s.overall,
      delta: overall !== null && s.overall !== null ? round2(overall - s.overall) : null,
      byUnit: s.byUnit,
    };
  });

  const groupScores = avgGroups(areaRows);
  const ranked = FIVE_S.filter((s) => groupScores[s] !== null).sort((a, b) => groupScores[b]! - groupScores[a]!);
  const strengths = ranked.filter((s) => groupScores[s]! >= thresholds.good).slice(0, 2);
  const weakS = [...ranked].reverse().filter((s) => groupScores[s]! < thresholds.good).slice(0, 2);

  return {
    scope,
    unitName,
    cycles: closed,
    cycle,
    thresholds,
    overall,
    overallClass: overall === null ? null : classify(overall, thresholds),
    unitRows: unitRows.map((r) => ({
      ...r,
      prevScore: comparisons[0]!.byUnit.get(`${r.unitId}|${r.peerGroup}`) ?? null,
    })),
    areaRows,
    groupScores,
    strengths,
    weakS,
    weakCriteria: await weakCriteria(conn, cycle.id, unitId),
    comparisons: comparisons.map(({ byUnit: _b, ...c }) => c),
    overdue: unitRows.reduce((s, r) => s + r.overdueCount, 0),
    redTagBacklog: unitRows.reduce((s, r) => s + r.redTagBacklogCount, 0),
    needsImprovement: unitRows.filter((r) => r.needsImprovement),
  };
}

export type ReportData = NonNullable<Awaited<ReturnType<typeof reportData>>>;
