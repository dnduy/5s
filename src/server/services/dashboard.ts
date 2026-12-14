// Dữ liệu cho dashboard theo vai trò (docs/06 mục 2). Chỉ đọc, không ghi.
// Điểm kỳ đã đóng lấy từ cycle_results (đã chốt, BR-33); kỳ đang mở là điểm tạm tính theo BR-17.
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { addDaysISO, todayVN } from "@/lib/dates";
import { ForbiddenError } from "@/lib/errors";
import { FIVE_S, type Classification, type FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areaTypes,
  areas,
  assessmentItems,
  assessments,
  correctiveActions,
  criteria,
  cycleResults,
  cycles,
  redTags,
  units,
} from "@/server/db/schema";
import type { Actor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { round2 } from "@/server/domain/scoring/score-calculator";
import { readSetting } from "@/server/settings/get-setting";
import { comparisonCycles } from "@/server/domain/results/semester";
import { computeCycleResults } from "./cycle-close";
import { schoolForecasts, topRepeatCriteria, unitForecast, unitRiskCriteria } from "./forecast";
import { cycleProgress, openCycles } from "./cycles";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;
const OPEN_CA = sql`${correctiveActions.status} <> 'closed'`;
const OPEN_TAG = inArray(redTags.status, ["tagged", "pending_decision"]);

const mean = (xs: number[]) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/** Các kỳ đã đóng gần nhất, cũ trước mới sau (để vẽ xu hướng). */
export async function recentClosedCycles(conn: DbOrTx, limit = 6) {
  const rows = await conn.select().from(cycles).where(eq(cycles.status, "closed")).orderBy(desc(cycles.endsOn)).limit(limit);
  return rows.reverse();
}

/** Dòng kết quả cấp khu vực của các kỳ đã đóng. */
async function areaRowsOf(conn: DbOrTx, cycleIds: string[]) {
  if (!cycleIds.length) return [];
  return conn
    .select({
      cycleId: cycleResults.cycleId,
      unitId: cycleResults.unitId,
      areaId: cycleResults.areaId,
      peerGroup: cycleResults.peerGroup,
      score: cycleResults.score,
      groupScores: cycleResults.groupScores,
    })
    .from(cycleResults)
    .where(and(inArray(cycleResults.cycleId, cycleIds), isNotNull(cycleResults.areaId)));
}

/** Dòng xếp hạng cấp đơn vị của một kỳ đã đóng (kèm tên đơn vị). */
export async function unitRowsOf(conn: DbOrTx, cycleId: string) {
  return conn
    .select({
      unitId: cycleResults.unitId,
      unitCode: units.code,
      unitName: units.name,
      peerGroup: cycleResults.peerGroup,
      score: cycleResults.score,
      classification: cycleResults.classification,
      rank: cycleResults.rank,
      rankOf: cycleResults.rankOf,
      groupScores: cycleResults.groupScores,
      overdueCount: cycleResults.overdueCount,
      redTagBacklogCount: cycleResults.redTagBacklogCount,
      needsImprovement: cycleResults.needsImprovement,
    })
    .from(cycleResults)
    .innerJoin(units, eq(units.id, cycleResults.unitId))
    .where(and(eq(cycleResults.cycleId, cycleId), isNull(cycleResults.areaId)))
    .orderBy(asc(cycleResults.peerGroup), sql`${cycleResults.rank} asc nulls last`, asc(units.code));
}

function avgGroups(rows: { groupScores: Record<FiveS, number | null> }[]) {
  const out = {} as Record<FiveS, number | null>;
  for (const s of FIVE_S) out[s] = mean(rows.map((r) => r.groupScores[s]).filter((v): v is number => v !== null));
  return out;
}

/** Yêu cầu khắc phục an toàn quá hạn (banner đỏ như bản demo). */
async function overdueSafety(conn: DbOrTx, today: string, unitId?: string) {
  return conn
    .select({
      id: correctiveActions.id,
      code: correctiveActions.code,
      description: correctiveActions.description,
      dueOn: correctiveActions.dueOn,
      unitName: units.name,
      areaName: areas.name,
    })
    .from(correctiveActions)
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .where(
      and(
        OPEN_CA,
        eq(correctiveActions.severity, "safety"),
        lt(correctiveActions.dueOn, today),
        unitId ? eq(correctiveActions.unitId, unitId) : undefined,
      ),
    )
    .orderBy(asc(correctiveActions.dueOn))
    .limit(10);
}

async function redTagBacklog(conn: DbOrTx, today: string, unitId?: string) {
  const reviewDays = await readSetting("red_tag_review_days", conn);
  const [r] = await conn
    .select({
      open: sql<number>`count(*)::int`,
      stale: reviewDays === null ? sql<number>`0` : sql<number>`count(*) filter (where ${redTags.taggedOn} < ${addDaysISO(today, -reviewDays)})::int`,
    })
    .from(redTags)
    .where(and(OPEN_TAG, unitId ? eq(redTags.unitId, unitId) : undefined));
  return { open: r?.open ?? 0, stale: r?.stale ?? 0, reviewDays };
}

/** Việc gấp: yêu cầu khắc phục quá hạn hoặc đến hạn trong 7 ngày. */
async function urgentCorrective(conn: DbOrTx, today: string, unitId?: string, limit = 8) {
  return conn
    .select({
      id: correctiveActions.id,
      code: correctiveActions.code,
      description: correctiveActions.description,
      severity: correctiveActions.severity,
      dueOn: correctiveActions.dueOn,
      status: correctiveActions.status,
      unitName: units.name,
      areaName: areas.name,
    })
    .from(correctiveActions)
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .where(and(OPEN_CA, lte(correctiveActions.dueOn, addDaysISO(today, 7)), unitId ? eq(correctiveActions.unitId, unitId) : undefined))
    .orderBy(asc(sql`case when ${correctiveActions.severity} = 'safety' then 0 else 1 end`), asc(correctiveActions.dueOn))
    .limit(limit);
}

/** Tiêu chí bị chấm 1-2 nhiều lần trên phiếu chính thức các kỳ gần đây. */
async function repeatedFaults(conn: DbOrTx, cycleIds: string[], unitId?: string, limit = 5) {
  if (!cycleIds.length) return [];
  return conn
    .select({
      code: criteria.code,
      content: criteria.content,
      times: sql<number>`count(*)::int`,
      cyclesHit: sql<number>`count(distinct ${assessments.cycleId})::int`,
    })
    .from(assessmentItems)
    .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .where(
      and(
        inArray(assessments.cycleId, cycleIds),
        eq(assessments.isOfficial, true),
        lte(assessmentItems.score, 2),
        unitId ? eq(areas.unitId, unitId) : undefined,
      ),
    )
    .groupBy(criteria.code, criteria.content)
    .having(sql`count(*) > 1`)
    .orderBy(desc(sql`count(*)`), asc(criteria.code))
    .limit(limit);
}

/** Chênh lệch tự đánh giá (đã duyệt) với kiểm tra (đã công bố) cùng khu vực trong một kỳ. */
async function selfVsInspection(conn: DbOrTx, cycleId: string, limit = 8) {
  const rows = await conn
    .select({
      areaId: assessments.areaId,
      kind: assessments.kind,
      score: assessments.score,
      at: sql<Date | null>`coalesce(${assessments.publishedAt}, ${assessments.reviewedAt})`,
    })
    .from(assessments)
    .where(
      and(
        eq(assessments.cycleId, cycleId),
        isNotNull(assessments.score),
        sql`((${assessments.kind} = 'self' and ${assessments.status} = 'approved') or (${assessments.kind} = 'inspection' and ${assessments.status} in ('published','has_feedback')))`,
      ),
    );
  const self = new Map<string, number>();
  const insp = new Map<string, { score: number; at: number }>();
  for (const r of rows) {
    if (r.kind === "self") self.set(r.areaId, r.score!);
    else {
      const at = r.at ? new Date(r.at).getTime() : 0;
      const prev = insp.get(r.areaId);
      if (!prev || at > prev.at) insp.set(r.areaId, { score: r.score!, at });
    }
  }
  const ids = [...self.keys()].filter((a) => insp.has(a));
  if (!ids.length) return [];
  const names = await conn
    .select({ id: areas.id, code: areas.code, name: areas.name, unitName: units.name })
    .from(areas)
    .innerJoin(units, eq(units.id, areas.unitId))
    .where(inArray(areas.id, ids));
  return names
    .map((a) => ({ ...a, self: self.get(a.id)!, inspection: insp.get(a.id)!.score, gap: round2(self.get(a.id)! - insp.get(a.id)!.score) }))
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap))
    .slice(0, limit);
}

export interface TrendPoint {
  cycleId: string;
  code: string;
  name: string;
  score: number | null;
}

/** Dashboard toàn trường: Ban Điều phối và Lãnh đạo. */
export async function schoolDashboard(conn: DbOrTx, actor: ActorLike, today = todayVN()) {
  assertCan(actor, "dashboard.school");
  const closed = await recentClosedCycles(conn, 6);
  const latest = closed.at(-1) ?? null;
  const previous = closed.at(-2) ?? null;
  const areaRows = await areaRowsOf(
    conn,
    closed.map((c) => c.id),
  );
  const scoresOf = (cycleId: string) => areaRows.filter((r) => r.cycleId === cycleId && r.score !== null).map((r) => r.score!);

  const trend: TrendPoint[] = closed.map((c) => ({ cycleId: c.id, code: c.code, name: c.name, score: mean(scoresOf(c.id)) }));
  const latestScore = latest ? mean(scoresOf(latest.id)) : null;
  const prevScore = previous ? mean(scoresOf(previous.id)) : null;

  const ranking = latest ? await unitRowsOf(conn, latest.id) : [];
  const prevRanking = previous ? await unitRowsOf(conn, previous.id) : [];
  const prevBy = new Map(prevRanking.map((r) => [`${r.unitId}|${r.peerGroup}`, r.score]));
  const fc = await schoolForecasts(conn);
  const rankingWithTrend = ranking.map((r) => {
    const p = prevBy.get(`${r.unitId}|${r.peerGroup}`);
    return {
      ...r,
      delta: r.score !== null && p !== undefined && p !== null ? round2(r.score - p) : null,
      forecast: fc.byUnitGroup.get(`${r.unitId}|${r.peerGroup}`) ?? null,
    };
  });

  // Bản đồ nhiệt đơn vị × kỳ: trung bình điểm khu vực của đơn vị trong kỳ. Đơn vị có cảnh báo an toàn
  // đang mở tô đỏ ở cột dự báo (docs/07 mục 3).
  const safetyUnits = new Set(
    (
      await conn
        .selectDistinct({ unitId: correctiveActions.unitId })
        .from(correctiveActions)
        .where(and(OPEN_CA, eq(correctiveActions.severity, "safety")))
    ).map((r) => r.unitId),
  );
  const unitIds = [...new Set(areaRows.map((r) => r.unitId))];
  const unitNames = unitIds.length
    ? await conn.select({ id: units.id, code: units.code, name: units.name }).from(units).where(inArray(units.id, unitIds)).orderBy(asc(units.code))
    : [];
  const heatmap = unitNames.map((u) => ({
    unitId: u.id,
    unitCode: u.code,
    unitName: u.name,
    cells: closed.map((c) =>
      mean(areaRows.filter((r) => r.cycleId === c.id && r.unitId === u.id && r.score !== null).map((r) => r.score!)),
    ),
    forecast: fc.byUnit.get(u.id) ?? null,
    safetyOpen: safetyUnits.has(u.id),
  }));

  const [current] = await openCycles(conn);
  const progress = current ? await cycleProgress(conn, actor, current.id, today) : null;
  const unitsSubmitted = progress
    ? progress.rows.filter((r) => r.selfAssessment.areas > 0 && r.selfAssessment.submitted >= r.selfAssessment.areas).length
    : 0;

  const [ca] = await conn
    .select({
      open: sql<number>`count(*)::int`,
      overdue: sql<number>`count(*) filter (where ${correctiveActions.dueOn} < ${today})::int`,
      waitingVerify: sql<number>`count(*) filter (where ${correctiveActions.status} = 'pending_verification')::int`,
    })
    .from(correctiveActions)
    .where(OPEN_CA);
  const [queue] = await conn
    .select({ selfToReview: sql<number>`count(*) filter (where ${assessments.kind} = 'self' and ${assessments.status} in ('submitted','pending_review'))::int` })
    .from(assessments)
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .where(eq(cycles.status, "open"));

  return {
    latest,
    previous,
    current,
    thresholds: await readSetting("classification_thresholds", conn),
    kpi: {
      score: latestScore,
      delta: latestScore !== null && prevScore !== null ? round2(latestScore - prevScore) : null,
      unitsSubmitted,
      unitsTotal: progress?.summary.units ?? 0,
      correctiveOpen: ca?.open ?? 0,
      correctiveOverdue: ca?.overdue ?? 0,
    },
    redTags: await redTagBacklog(conn, today),
    safetyOverdue: await overdueSafety(conn, today),
    ranking: rankingWithTrend,
    groupScores: latest ? avgGroups(areaRows.filter((r) => r.cycleId === latest.id && r.score !== null)) : null,
    trend,
    heatmap,
    heatmapCycles: closed.map((c) => ({ id: c.id, code: c.code })),
    progress: progress?.rows ?? [],
    gaps: current ? await selfVsInspection(conn, current.id) : latest ? await selfVsInspection(conn, latest.id) : [],
    gapCycle: current ?? latest,
    repeatedFaults: await repeatedFaults(
      conn,
      closed.map((c) => c.id),
    ),
    topRepeat: await topRepeatCriteria(conn, 10),
    highRisk: await highRiskAreas(conn, latest?.id ?? null, today),
    urgent: await urgentCorrective(conn, today),
    queue: { selfToReview: queue?.selfToReview ?? 0, correctiveToVerify: ca?.waitingVerify ?? 0 },
  };
}

/** Widget "Khu vực rủi ro cao": loại khu vực rủi ro cao (xưởng, phòng thí nghiệm hóa), gom theo đơn vị. */
async function highRiskAreas(conn: DbOrTx, latestClosedId: string | null, today: string) {
  const rows = await conn
    .select({
      areaId: areas.id,
      areaCode: areas.code,
      areaName: areas.name,
      unitId: units.id,
      unitName: units.name,
      typeName: areaTypes.name,
      openSafety: sql<number>`(select count(*)::int from ${correctiveActions} where ${correctiveActions.areaId} = ${areas.id} and ${correctiveActions.status} <> 'closed' and ${correctiveActions.severity} = 'safety')`,
      overdue: sql<number>`(select count(*)::int from ${correctiveActions} where ${correctiveActions.areaId} = ${areas.id} and ${correctiveActions.status} <> 'closed' and ${correctiveActions.dueOn} < ${today})`,
      score: latestClosedId
        ? sql<number | null>`(select ${cycleResults.score}::float from ${cycleResults} where ${cycleResults.areaId} = ${areas.id} and ${cycleResults.cycleId} = ${latestClosedId})`
        : sql<number | null>`null`,
    })
    .from(areas)
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .where(and(eq(areas.isActive, true), isNull(areas.deletedAt), eq(areaTypes.riskLevel, "high")))
    .orderBy(asc(units.code), asc(areas.code));
  const byUnit = new Map<string, { unitId: string; unitName: string; areas: typeof rows }>();
  for (const r of rows) {
    const g = byUnit.get(r.unitId) ?? { unitId: r.unitId, unitName: r.unitName, areas: [] };
    g.areas.push(r);
    byUnit.set(r.unitId, g);
  }
  const groups = [...byUnit.values()].sort((a, b) => b.areas.length - a.areas.length);
  const most = groups[0]?.areas.length ?? 0;
  // Nhấn mạnh đơn vị có nhiều khu vực rủi ro cao nhất (theo dữ liệu, ở HUEIC là Khoa Nhiệt).
  return groups.map((g) => ({ ...g, emphasized: g.areas.length === most && most > 1 }));
}

/** Dashboard đơn vị: Trưởng đơn vị và Đầu mối 5S. */
export async function unitDashboard(conn: DbOrTx, actor: ActorLike, today = todayVN()) {
  if (!actor.unitId) throw new ForbiddenError("Tài khoản chưa gắn với đơn vị nào.");
  const unitId = actor.unitId;
  assertCan(actor, "dashboard.unit", { unitId });
  const unit = await conn.query.units.findFirst({ where: eq(units.id, unitId) });

  const [current] = await openCycles(conn);
  const provisional = current ? await computeCycleResults(conn, current.id, today) : null;
  const myAreas = provisional?.areaResults.filter((a) => a.unitId === unitId) ?? [];
  const myGroups = provisional?.unitResults.filter((u) => u.unitId === unitId) ?? [];

  const closed = await recentClosedCycles(conn, 6);
  const latest = closed.at(-1) ?? null;
  const areaRows = await areaRowsOf(
    conn,
    closed.map((c) => c.id),
  );
  const trend: TrendPoint[] = closed.map((c) => ({
    cycleId: c.id,
    code: c.code,
    name: c.name,
    score: mean(areaRows.filter((r) => r.cycleId === c.id && r.unitId === unitId && r.score !== null).map((r) => r.score!)),
  }));
  const latestRank = latest ? (await unitRowsOf(conn, latest.id)).filter((r) => r.unitId === unitId) : [];
  const forecast = await unitForecast(conn, unitId);
  const compare = latest ? await semesterCompare(conn, latest, unitId) : null;

  return {
    unit,
    current,
    latest,
    areas: myAreas.map((a) => ({
      areaId: a.areaId,
      areaCode: a.areaCode,
      areaName: a.areaName,
      peerGroup: a.peerGroup,
      score: a.score,
      classification: a.classification as Classification | null,
      overdueCount: a.overdueCount,
    })),
    groupScores: myAreas.some((a) => a.score !== null) ? avgGroups(myAreas.filter((a) => a.score !== null)) : null,
    position: myGroups.map((g) => ({ peerGroup: g.peerGroup, rank: g.rank, rankOf: g.rankOf, score: g.score })),
    latestRank,
    trend,
    safetyOverdue: await overdueSafety(conn, today, unitId),
    urgent: await urgentCorrective(conn, today, unitId),
    redTags: await redTagBacklog(conn, today, unitId),
    forecast: forecast?.total
      ? {
          score: forecast.total.predictedScore,
          low: forecast.total.ciLow,
          high: forecast.total.ciHigh,
          classification: forecast.total.predictedClassification as Classification,
          groups: Object.fromEntries(FIVE_S.map((s) => [s, forecast.groups[s]?.predictedScore ?? null])) as Record<FiveS, number | null>,
          generatedAt: forecast.total.generatedAt,
        }
      : null,
    areaForecasts: Object.fromEntries([...(forecast?.byArea ?? new Map()).entries()].map(([k, v]) => [k, { score: v.predictedScore, low: v.ciLow, high: v.ciHigh }])) as Record<
      string,
      { score: number; low: number; high: number }
    >,
    compare,
    riskTop: await unitRiskCriteria(conn, unitId, 3),
  };
}

/** So sánh kỳ đã đóng gần nhất với kỳ liền trước và kỳ cùng giai đoạn của học kỳ trước (docs/07 mục 2.5). */
async function semesterCompare(conn: DbOrTx, latest: typeof cycles.$inferSelect, unitId: string) {
  const closed = await conn
    .select()
    .from(cycles)
    .where(and(eq(cycles.status, "closed"), eq(cycles.periodType, latest.periodType)))
    .orderBy(desc(cycles.startsOn))
    .limit(24);
  const refs = comparisonCycles(latest, closed);
  const ids = [latest, refs.previous, refs.samePhasePreviousSemester].filter((c): c is NonNullable<typeof c> => !!c).map((c) => c.id);
  const rows = await conn
    .select({ cycleId: cycleResults.cycleId, score: cycleResults.score })
    .from(cycleResults)
    .where(and(inArray(cycleResults.cycleId, ids), eq(cycleResults.unitId, unitId), isNotNull(cycleResults.areaId)));
  const scoreOf = (id: string) => mean(rows.filter((r) => r.cycleId === id && r.score !== null).map((r) => r.score!));
  const ref = (c: (typeof closed)[number] | null) => (c ? { name: c.name, score: scoreOf(c.id) } : null);
  return { latest: { name: latest.name, score: scoreOf(latest.id) }, previous: ref(refs.previous), samePhase: ref(refs.samePhasePreviousSemester) };
}

export type SchoolDashboard = Awaited<ReturnType<typeof schoolDashboard>>;
export type UnitDashboard = Awaited<ReturnType<typeof unitDashboard>>;
