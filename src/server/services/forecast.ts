// Dự báo điểm và cảnh báo xu hướng (M11, docs/07). Chỉ để tham khảo: không đổi điểm chính thức.
import { and, asc, desc, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { ForbiddenError } from "@/lib/errors";
import { FIVE_S, fiveSLabels, type FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areas,
  assessmentItemMedia,
  assessmentItems,
  assessments,
  criteria,
  cycleResults,
  cycles,
  forecasts,
  riskCriteria,
  units,
} from "@/server/db/schema";
import type { Actor } from "@/server/authz/actor";
import { scopeOf } from "@/server/authz/authorize";
import type { ForecastParams } from "@/server/domain/forecast/forecaster";
import { forecasterFor, groupDropTwoInARow, scoreDropReason } from "@/server/domain/forecast/rule-based-forecaster";
import { round2 } from "@/server/domain/scoring/score-calculator";
import { unitUsersWithRoles, usersWithRoles } from "@/server/notify/notify";
import { readSetting } from "@/server/settings/get-setting";
import { raiseAlert } from "./alerts";

/** Số kỳ đã đóng tối đa đưa vào dự báo (đủ cho cửa sổ và cho giai đoạn 2 sau này). */
const HISTORY = 12;
const BATCH = 200;

async function closedCyclesAsc(conn: DbOrTx) {
  const rows = await conn.select().from(cycles).where(eq(cycles.status, "closed")).orderBy(desc(cycles.endsOn), desc(cycles.startsOn)).limit(HISTORY);
  return rows.reverse();
}

async function forecastParams(conn: DbOrTx): Promise<ForecastParams> {
  const f = await readSetting("forecast", conn);
  return { k: f.k, minCi: f.min_ci, window: f.window };
}

const meanOf = (xs: number[]) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

type ResultRow = {
  cycleId: string;
  unitId: string;
  areaId: string | null;
  peerGroup: string;
  score: number | null;
  groupScores: Record<FiveS, number | null>;
};

/** Chuỗi theo thứ tự kỳ (bỏ kỳ không có điểm). */
function seriesOf<T>(cycleIds: string[], byCycle: Map<string, T>, pick: (row: T) => number | null) {
  const out: number[] = [];
  for (const c of cycleIds) {
    const row = byCycle.get(c);
    const v = row === undefined ? null : pick(row);
    if (v !== null && v !== undefined) out.push(v);
  }
  return out;
}

/**
 * Tính lại dự báo cho mọi khu vực có ≥ 2 kỳ chính thức, điểm tổng và từng nhóm S; tổng hợp lên đơn vị
 * (toàn đơn vị và theo nhóm khu vực). Thay toàn bộ dự báo dựa trên kỳ đã đóng gần nhất. Idempotent.
 */
export async function refreshForecasts(conn: DbOrTx) {
  const closed = await closedCyclesAsc(conn);
  const latest = closed.at(-1);
  if (!latest) return { areas: 0, units: 0, rows: 0 };
  const ids = closed.map((c) => c.id);
  const [params, thresholds, [target]] = await Promise.all([
    forecastParams(conn),
    readSetting("classification_thresholds", conn),
    conn.select({ id: cycles.id }).from(cycles).where(eq(cycles.status, "open")).orderBy(desc(cycles.startsOn)).limit(1),
  ]);
  const rows: ResultRow[] = await conn
    .select({
      cycleId: cycleResults.cycleId,
      unitId: cycleResults.unitId,
      areaId: cycleResults.areaId,
      peerGroup: cycleResults.peerGroup,
      score: cycleResults.score,
      groupScores: cycleResults.groupScores,
    })
    .from(cycleResults)
    .innerJoin(units, eq(units.id, cycleResults.unitId))
    .where(and(inArray(cycleResults.cycleId, ids), eq(units.isActive, true)));
  const activeAreas = new Set(
    (await conn.select({ id: areas.id }).from(areas).where(and(eq(areas.isActive, true), isNull(areas.deletedAt)))).map((a) => a.id),
  );

  const values: (typeof forecasts.$inferInsert)[] = [];
  const base = { cycleId: target?.id ?? null, basedOnCycleId: latest.id, isDemo: latest.isDemo };
  const push = (
    scope: "area" | "unit",
    key: { unitId: string; areaId?: string | null; peerGroup?: string | null; fiveSGroup?: FiveS | null },
    series: number[],
  ) => {
    const r = forecasterFor(series.length).forecast(series, params, thresholds);
    if (!r) return false;
    values.push({
      ...base,
      scope,
      unitId: key.unitId,
      areaId: key.areaId ?? null,
      peerGroup: key.peerGroup ?? null,
      fiveSGroup: key.fiveSGroup ?? null,
      predictedScore: r.predicted,
      ciLow: r.ciLow,
      ciHigh: r.ciHigh,
      predictedClassification: r.classification,
      method: r.inputs.method,
      inputsJson: { ...r.inputs, cycles: ids.length },
    });
    return true;
  };

  // Khu vực: điểm tổng và từng chữ S.
  const byArea = new Map<string, { unitId: string; byCycle: Map<string, ResultRow> }>();
  for (const r of rows) {
    if (!r.areaId || !activeAreas.has(r.areaId)) continue;
    const g = byArea.get(r.areaId) ?? { unitId: r.unitId, byCycle: new Map() };
    g.byCycle.set(r.cycleId, r);
    g.unitId = r.unitId;
    byArea.set(r.areaId, g);
  }
  let areaCount = 0;
  for (const [areaId, g] of byArea) {
    if (!push("area", { unitId: g.unitId, areaId }, seriesOf(ids, g.byCycle, (x) => x.score))) continue;
    areaCount++;
    for (const s of FIVE_S) push("area", { unitId: g.unitId, areaId, fiveSGroup: s }, seriesOf(ids, g.byCycle, (x) => x.groupScores?.[s] ?? null));
  }

  // Đơn vị: toàn đơn vị = trung bình điểm khu vực trong kỳ; theo nhóm = dòng xếp hạng của nhóm (BR-32).
  const unitIds = [...new Set(rows.map((r) => r.unitId))];
  const unitSet = new Set<string>();
  for (const unitId of unitIds) {
    const mine = rows.filter((r) => r.unitId === unitId);
    const areaRowsBy = (c: string) => mine.filter((r) => r.areaId && r.cycleId === c);
    const total = ids.map((c) => meanOf(areaRowsBy(c).flatMap((r) => (r.score === null ? [] : [r.score])))).filter((x): x is number => x !== null);
    if (push("unit", { unitId }, total)) {
      unitSet.add(unitId);
      for (const s of FIVE_S) {
        const ser = ids
          .map((c) => meanOf(areaRowsBy(c).flatMap((r) => (r.groupScores?.[s] == null ? [] : [r.groupScores[s]!]))))
          .filter((x): x is number => x !== null);
        push("unit", { unitId, fiveSGroup: s }, ser);
      }
    }
    for (const pg of new Set(mine.filter((r) => !r.areaId).map((r) => r.peerGroup))) {
      const byCycle = new Map(mine.filter((r) => !r.areaId && r.peerGroup === pg).map((r) => [r.cycleId, r]));
      push("unit", { unitId, peerGroup: pg }, seriesOf(ids, byCycle, (x) => x.score));
    }
  }

  await conn.delete(forecasts).where(eq(forecasts.basedOnCycleId, latest.id));
  for (let i = 0; i < values.length; i += BATCH) await conn.insert(forecasts).values(values.slice(i, i + BATCH));
  return { areas: areaCount, units: unitSet.size, rows: values.length };
}

/**
 * docs/07 mục 2.4: tiêu chí bị chấm ≤ corrective_threshold ở các kỳ chính thức liên tiếp tính đến kỳ đã đóng `cycleId`.
 * Ghi vào risk_criteria kèm ảnh kỳ gần nhất và gợi ý (đề xuất khắc phục gần nhất hoặc ghi chú minh chứng).
 */
export async function refreshRiskCriteria(conn: DbOrTx, cycleId: string) {
  const closed = await closedCyclesAsc(conn);
  const idx = closed.findIndex((c) => c.id === cycleId);
  if (idx < 0) return { rows: 0 };
  const chain = closed.slice(0, idx + 1);
  const cycle = chain[idx]!;
  const threshold = await readSetting("corrective_threshold", conn);
  const fails = await conn
    .select({
      cycleId: assessments.cycleId,
      areaId: assessments.areaId,
      unitId: areas.unitId,
      itemId: assessmentItems.id,
      criterionId: criteria.id,
      code: criteria.code,
      score: assessmentItems.score,
      proposedAction: assessmentItems.proposedAction,
      note: assessmentItems.note,
    })
    .from(assessmentItems)
    .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .where(
      and(
        inArray(
          assessments.cycleId,
          chain.map((c) => c.id),
        ),
        eq(assessments.isOfficial, true),
        isNotNull(assessmentItems.score),
        lte(assessmentItems.score, threshold),
      ),
    );
  const key = (c: string, a: string, code: string) => `${c}|${a}|${code}`;
  const failMap = new Map(fails.map((f) => [key(f.cycleId, f.areaId, f.code), f]));
  const current = fails.filter((f) => f.cycleId === cycleId);

  const values: (typeof riskCriteria.$inferInsert)[] = [];
  for (const f of current) {
    let count = 1;
    let suggestion = f.proposedAction?.trim() || null;
    let fallbackNote = f.note?.trim() || null;
    for (let i = idx - 1; i >= 0; i--) {
      const prev = failMap.get(key(chain[i]!.id, f.areaId, f.code));
      if (!prev) break;
      count++;
      suggestion ??= prev.proposedAction?.trim() || null;
      fallbackNote ??= prev.note?.trim() || null;
    }
    if (count < 2) continue;
    const [m] = await conn
      .select({ mediaId: assessmentItemMedia.mediaId })
      .from(assessmentItemMedia)
      .where(eq(assessmentItemMedia.assessmentItemId, f.itemId))
      .orderBy(asc(assessmentItemMedia.mediaId))
      .limit(1);
    values.push({
      cycleId,
      unitId: f.unitId,
      areaId: f.areaId,
      criterionId: f.criterionId,
      criterionCode: f.code,
      consecutiveFailCount: count,
      lastScore: f.score!,
      lastMediaId: m?.mediaId ?? null,
      suggestion: suggestion ?? fallbackNote,
      isDemo: cycle.isDemo,
    });
  }
  await conn.delete(riskCriteria).where(eq(riskCriteria.cycleId, cycleId));
  for (let i = 0; i < values.length; i += BATCH) await conn.insert(riskCriteria).values(values.slice(i, i + BATCH));
  return { rows: values.length };
}

/**
 * Handler onCycleClosed (BR-29.4): cảnh báo `score_drop` khi điểm khu vực tụt 2 kỳ liên tiếp hoặc tụt quá
 * `score_drop_points` trong 1 kỳ; hoặc một nhóm S tụt 2 kỳ liên tiếp dù điểm tổng vẫn ≥ ngưỡng Tốt.
 * Người nhận: Trưởng đơn vị, Đầu mối 5S của đơn vị và Ban Điều phối.
 */
export async function raiseScoreDropAlerts(conn: DbOrTx, cycleId: string) {
  const closed = await closedCyclesAsc(conn);
  const idx = closed.findIndex((c) => c.id === cycleId);
  if (idx < 1) return { raised: 0 };
  const chain = closed.slice(0, idx + 1);
  const cycle = chain[idx]!;
  const bigDrop = await readSetting("score_drop_points", conn);
  const rows = await conn
    .select({
      cycleId: cycleResults.cycleId,
      unitId: cycleResults.unitId,
      areaId: cycleResults.areaId,
      score: cycleResults.score,
      groupScores: cycleResults.groupScores,
      areaName: areas.name,
      unitName: units.name,
    })
    .from(cycleResults)
    .innerJoin(areas, eq(areas.id, cycleResults.areaId))
    .innerJoin(units, eq(units.id, cycleResults.unitId))
    .where(
      inArray(
        cycleResults.cycleId,
        chain.map((c) => c.id),
      ),
    );
  const byArea = new Map<string, typeof rows>();
  for (const r of rows) byArea.set(r.areaId!, [...(byArea.get(r.areaId!) ?? []), r]);
  const order = new Map(chain.map((c, i) => [c.id, i]));
  const coords = await usersWithRoles(conn, ["coordinator"]);
  let raised = 0;
  for (const [areaId, list] of byArea) {
    const sorted = [...list].sort((a, b) => order.get(a.cycleId)! - order.get(b.cycleId)!);
    const last = sorted.at(-1)!;
    if (last.cycleId !== cycleId || last.score === null) continue;
    const reasons: { stage: string; text: string }[] = [];
    const series = sorted.map((r) => r.score);
    const why = scoreDropReason(series, bigDrop);
    const ys = series.filter((y): y is number => y !== null);
    if (why === "big_drop") reasons.push({ stage: "total", text: `điểm tụt ${round2(ys.at(-2)! - ys.at(-1)!)} điểm so với kỳ trước (còn ${ys.at(-1)})` });
    else if (why === "two_in_a_row") reasons.push({ stage: "total", text: `điểm tụt 2 kỳ liên tiếp (${ys.slice(-3).join(" → ")})` });
    for (const s of FIVE_S) {
      const gs = sorted.map((r) => r.groupScores?.[s] ?? null);
      if (groupDropTwoInARow(gs)) {
        const g = gs.filter((y): y is number => y !== null).slice(-3);
        reasons.push({ stage: s, text: `nhóm ${fiveSLabels[s]} tụt 2 kỳ liên tiếp (${g.join(" → ")})` });
      }
    }
    if (!reasons.length) continue;
    const leads = (await unitUsersWithRoles(conn, [last.unitId], ["unit_head", "unit_focal"])).map((p) => p.id);
    for (const r of reasons) {
      const id = await raiseAlert(conn, {
        type: "score_drop",
        level: "warning",
        stage: `${cycle.code}:${r.stage}`,
        subjectType: "area",
        subjectId: areaId,
        unitId: last.unitId,
        areaId,
        message: `${last.areaName} (${last.unitName}): ${r.text}. Kỳ ${cycle.name}.`,
        recipients: [...leads, ...coords],
        link: "/",
        isDemo: cycle.isDemo,
      });
      if (id) raised++;
    }
  }
  return { raised };
}

/** Gọi khi đóng kỳ, trong cùng transaction: cảnh báo tụt điểm, lỗi lặp, dự báo mới. */
export async function onCycleClosed(conn: DbOrTx, cycleId: string) {
  const drops = await raiseScoreDropAlerts(conn, cycleId);
  const risk = await refreshRiskCriteria(conn, cycleId);
  const fc = await refreshForecasts(conn);
  return { ...drops, risk: risk.rows, forecasts: fc.rows };
}

/** Job hằng đêm `/api/cron/forecast`: lỗi lặp của kỳ đã đóng gần nhất và dự báo cho kỳ đang mở. */
export async function runForecastJob(conn: DbOrTx) {
  const closed = await closedCyclesAsc(conn);
  const latest = closed.at(-1);
  if (!latest) return { processed: 0 };
  const risk = await refreshRiskCriteria(conn, latest.id);
  const fc = await refreshForecasts(conn);
  return { processed: fc.rows + risk.rows };
}

// ---------- Đọc cho bảng điều khiển ----------

/** Dự báo mới nhất (dựa trên kỳ đã đóng gần nhất). */
async function latestBase(conn: DbOrTx) {
  const [c] = await conn.select({ id: cycles.id }).from(cycles).where(eq(cycles.status, "closed")).orderBy(desc(cycles.endsOn), desc(cycles.startsOn)).limit(1);
  return c?.id ?? null;
}

export async function unitForecast(conn: DbOrTx, unitId: string) {
  const base = await latestBase(conn);
  if (!base) return null;
  const rows = await conn
    .select()
    .from(forecasts)
    .where(and(eq(forecasts.basedOnCycleId, base), eq(forecasts.unitId, unitId)));
  const total = rows.find((r) => r.scope === "unit" && !r.peerGroup && !r.fiveSGroup) ?? null;
  const groups = Object.fromEntries(
    FIVE_S.map((s) => [s, rows.find((r) => r.scope === "unit" && !r.peerGroup && r.fiveSGroup === s) ?? null]),
  ) as Record<FiveS, (typeof rows)[number] | null>;
  const byArea = new Map(rows.filter((r) => r.scope === "area" && !r.fiveSGroup).map((r) => [r.areaId!, r]));
  return { total, groups, byArea, generatedAt: total?.generatedAt ?? rows[0]?.generatedAt ?? null };
}

/** Dự báo theo (đơn vị, nhóm khu vực) để đặt cạnh bảng xếp hạng; và toàn đơn vị cho bản đồ nhiệt. */
export async function schoolForecasts(conn: DbOrTx) {
  const base = await latestBase(conn);
  if (!base) return { byUnitGroup: new Map<string, number>(), byUnit: new Map<string, { score: number; low: number; high: number }>() };
  const rows = await conn
    .select({
      unitId: forecasts.unitId,
      peerGroup: forecasts.peerGroup,
      score: forecasts.predictedScore,
      low: forecasts.ciLow,
      high: forecasts.ciHigh,
    })
    .from(forecasts)
    .where(and(eq(forecasts.basedOnCycleId, base), eq(forecasts.scope, "unit"), isNull(forecasts.fiveSGroup)));
  return {
    byUnitGroup: new Map(rows.filter((r) => r.peerGroup).map((r) => [`${r.unitId}|${r.peerGroup}`, r.score])),
    byUnit: new Map(rows.filter((r) => !r.peerGroup).map((r) => [r.unitId, { score: r.score, low: r.low, high: r.high }])),
  };
}

/** Tiêu chí rủi ro của kỳ đã đóng gần nhất: theo đơn vị (top N) hoặc top tiêu chí lặp nhiều nhất toàn trường. */
export async function unitRiskCriteria(conn: DbOrTx, unitId: string, limit = 3) {
  const base = await latestBase(conn);
  if (!base) return [];
  return conn
    .select({
      id: riskCriteria.id,
      code: riskCriteria.criterionCode,
      content: criteria.content,
      areaName: areas.name,
      count: riskCriteria.consecutiveFailCount,
      lastScore: riskCriteria.lastScore,
      mediaId: riskCriteria.lastMediaId,
      suggestion: riskCriteria.suggestion,
    })
    .from(riskCriteria)
    .innerJoin(criteria, eq(criteria.id, riskCriteria.criterionId))
    .innerJoin(areas, eq(areas.id, riskCriteria.areaId))
    .where(and(eq(riskCriteria.cycleId, base), eq(riskCriteria.unitId, unitId)))
    .orderBy(desc(riskCriteria.consecutiveFailCount), asc(riskCriteria.lastScore), asc(riskCriteria.criterionCode))
    .limit(limit);
}

export async function topRepeatCriteria(conn: DbOrTx, limit = 10) {
  const base = await latestBase(conn);
  if (!base) return [];
  const rows = await conn
    .select({ code: riskCriteria.criterionCode, content: criteria.content, count: riskCriteria.consecutiveFailCount, areaId: riskCriteria.areaId })
    .from(riskCriteria)
    .innerJoin(criteria, eq(criteria.id, riskCriteria.criterionId))
    .where(eq(riskCriteria.cycleId, base));
  const by = new Map<string, { code: string; content: string; areas: number; maxRun: number }>();
  for (const r of rows) {
    const g = by.get(r.code) ?? { code: r.code, content: r.content, areas: 0, maxRun: 0 };
    g.areas++;
    g.maxRun = Math.max(g.maxRun, r.count);
    by.set(r.code, g);
  }
  return [...by.values()].sort((a, b) => b.areas - a.areas || b.maxRun - a.maxRun || a.code.localeCompare(b.code)).slice(0, limit);
}

// ---------- Trang Dự báo (theo bản demo: thẻ khu vực, biểu đồ có khoảng tin cậy, tiêu chí nguy cơ) ----------

export type RiskLevel = "high" | "mid" | "low";

/** Mức rủi ro của thẻ dự báo: cao khi dự báo hoặc cận dưới dưới ngưỡng Đạt; vừa khi dưới ngưỡng Tốt hoặc đang giảm. */
export function riskLevelOf(predicted: number, ciLow: number, slope: number, t: { good: number; pass: number }): RiskLevel {
  if (predicted < t.pass || ciLow < t.pass) return "high";
  if (predicted < t.good || slope < 0) return "mid";
  return "low";
}

export async function forecastOverview(conn: DbOrTx, actor: Pick<Actor, "id" | "unitId" | "perms">, areaParam?: string | null) {
  const global = scopeOf(actor, "dashboard.school") === "global";
  const unitId = global ? null : scopeOf(actor, "dashboard.unit") && actor.unitId ? actor.unitId : null;
  if (!global && !unitId) throw new ForbiddenError("Bạn không có quyền xem dự báo.");

  const base = await latestBase(conn);
  const thresholds = await readSetting("classification_thresholds", conn);
  const activeAreas = await conn
    .select({ id: areas.id, name: areas.name, unitId: areas.unitId, unitName: units.name })
    .from(areas)
    .innerJoin(units, eq(units.id, areas.unitId))
    .where(and(eq(areas.isActive, true), isNull(areas.deletedAt), unitId ? eq(areas.unitId, unitId) : undefined));
  const areaInfo = new Map(activeAreas.map((a) => [a.id, a]));
  const rows = base
    ? await conn
        .select()
        .from(forecasts)
        .where(and(eq(forecasts.basedOnCycleId, base), eq(forecasts.scope, "area"), unitId ? eq(forecasts.unitId, unitId) : undefined))
    : [];
  type Inputs = { series: number[]; slope: number };
  const rank: Record<RiskLevel, number> = { high: 0, mid: 1, low: 2 };
  const cards = rows
    .filter((r) => !r.fiveSGroup && r.areaId && areaInfo.has(r.areaId))
    .map((r) => {
      const inp = r.inputsJson as Inputs;
      const a = areaInfo.get(r.areaId!)!;
      const used = inp.series.slice(-3);
      const risk = riskLevelOf(r.predictedScore, r.ciLow, inp.slope, thresholds);
      const groupRows = rows.filter((g) => g.areaId === r.areaId && g.fiveSGroup);
      const weakest = groupRows.sort((x, y) => x.predictedScore - y.predictedScore)[0];
      return {
        areaId: r.areaId!,
        areaName: a.name,
        unitName: a.unitName,
        predicted: r.predictedScore,
        ciLow: r.ciLow,
        ciHigh: r.ciHigh,
        classification: r.predictedClassification,
        current: inp.series.at(-1) ?? null,
        recent: used,
        slope: inp.slope,
        risk,
        weakest: weakest ? { group: weakest.fiveSGroup as FiveS, score: weakest.predictedScore } : null,
      };
    })
    .sort((x, y) => rank[x.risk] - rank[y.risk] || x.predicted - y.predicted || x.areaName.localeCompare(y.areaName));
  const withForecast = new Set(cards.map((c) => c.areaId));
  const notEnough = activeAreas.filter((a) => !withForecast.has(a.id)).length;

  const selectedId = areaParam && withForecast.has(areaParam) ? areaParam : (cards[0]?.areaId ?? null);
  let detail = null;
  if (selectedId) {
    const card = cards.find((c) => c.areaId === selectedId)!;
    const hist = await conn
      .select({ code: cycles.code, name: cycles.name, score: cycleResults.score })
      .from(cycleResults)
      .innerJoin(cycles, eq(cycles.id, cycleResults.cycleId))
      .where(and(eq(cycleResults.areaId, selectedId), isNotNull(cycleResults.score)))
      .orderBy(desc(cycles.endsOn))
      .limit(6);
    const groups = Object.fromEntries(
      FIVE_S.map((s) => [s, rows.find((g) => g.areaId === selectedId && g.fiveSGroup === s)?.predictedScore ?? null]),
    ) as Record<FiveS, number | null>;
    detail = { ...card, history: hist.reverse().map((h) => ({ code: h.code, name: h.name, score: h.score! })), groups };
  }

  const risks = global
    ? (await topRepeatCriteria(conn, 10)).map((r) => ({ code: r.code, content: r.content, where: `${r.areas} khu vực, lặp tối đa ${r.maxRun} kỳ liên tiếp`, mediaId: null as string | null, suggestion: null as string | null }))
    : (await unitRiskCriteria(conn, unitId!, 10)).map((r) => ({
        code: r.code,
        content: r.content,
        where: `${r.areaName}, ${r.count} kỳ liên tiếp, kỳ gần nhất ${r.lastScore} điểm`,
        mediaId: r.mediaId,
        suggestion: r.suggestion,
      }));

  return { global, thresholds, cards, notEnough, detail, risks, hasBase: !!base, generatedAt: rows[0]?.generatedAt ?? null };
}
export type ForecastOverview = Awaited<ReturnType<typeof forecastOverview>>;
