// DỮ LIỆU MẪU P08: 6 kỳ tháng đã đóng trước kỳ mẫu đang mở, để dashboard có xu hướng, bản đồ nhiệt và xếp hạng.
// Điểm sinh tất định (không ngẫu nhiên) từ mã đơn vị, khu vực, tiêu chí và thứ tự kỳ.
import { and, asc, eq, inArray, like } from "drizzle-orm";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  assessmentItems,
  assessments,
  criteria,
  criteriaSets,
  cycleCriteriaSets,
  cycleUnits,
  cycles,
  inspectionRounds,
  areas,
} from "@/server/db/schema";
import { loadActor } from "@/server/authz/actor";
import { phaseOf } from "@/server/domain/results/semester";
import { classify } from "@/server/domain/scoring/classification";
import { calculateScore, type ItemValue } from "@/server/domain/scoring/score-calculator";
import { closeCycle, cycleAreas } from "@/server/services/cycle-close";
import { requiredAreaTypes } from "@/server/services/cycles";
import { readSetting } from "@/server/settings/get-setting";
import { DEMO_CRITERIA_VERSION, DEMO_PREFIX } from "./demo-criteria";

export const DEMO_HISTORY_PREFIX = "DEMO-LS-";
const HISTORY = 6;

/** Băm chuỗi thành số 0..999 (FNV-1a rút gọn), để điểm mẫu ổn định giữa các lần seed. */
function h(s: string) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return (x >>> 0) % 1000;
}

/** Điểm mục tiêu (0..100) của một khu vực trong kỳ thứ k (0 = cũ nhất). Có xu hướng tăng nhẹ. */
function target(unitKey: string, areaCode: string, peerGroup: string, k: number) {
  let t = 66 + (h(unitKey) % 20) + (h(areaCode) % 7) - 3 + k * 1.6;
  if (areaCode.startsWith("K-NHIET-") && (peerGroup === "workshop" || peerGroup === "lab")) t -= 9; // khu vực rủi ro cao còn yếu
  if (k === 3) t -= 2.5; // một kỳ chững lại cho đồ thị có nhịp
  return Math.max(40, Math.min(97, t));
}

function itemScore(t: number, key: string): ItemValue {
  const p = (t / 100) * 4;
  const base = Math.floor(p);
  const up = h(key) / 1000 < p - base ? 1 : 0;
  return Math.max(1, Math.min(4, base + up)) as ItemValue;
}

export async function seedDemoHistory(
  conn: DbOrTx,
  ids: { coordinator?: string; unit_focal?: string; auditor?: string },
  beforeISO = addDaysISO(todayVN(), -14),
): Promise<boolean> {
  if (!ids.coordinator || !ids.auditor) return false;
  if (await conn.query.cycles.findFirst({ where: like(cycles.code, `${DEMO_HISTORY_PREFIX}%`) }))
    return false;
  const coord = await loadActor(conn, ids.coordinator);
  if (!coord) return false;
  const thresholds = await readSetting("classification_thresholds", conn);
  const unitRows = await conn
    .selectDistinct({ id: areas.unitId })
    .from(areas)
    .where(eq(areas.isActive, true));

  for (let k = 0; k < HISTORY; k++) {
    const endsOn = addDaysISO(beforeISO, -1 - (HISTORY - 1 - k) * 30);
    const startsOn = addDaysISO(endsOn, -25);
    const ym = startsOn.slice(0, 7);
    const code = `${DEMO_HISTORY_PREFIX}${ym}`;
    const [cycle] = await conn
      .insert(cycles)
      .values({
        code,
        name: `${DEMO_PREFIX} Tháng ${Number(ym.slice(5))}/${ym.slice(0, 4)}`,
        periodType: "month",
        startsOn,
        endsOn,
        status: "open",
        semesterPhase: phaseOf(startsOn),
        openedBy: coord.id,
        openedAt: new Date(`${startsOn}T08:00:00+07:00`),
        createdBy: coord.id,
        isDemo: true,
      })
      .returning();
    await conn.insert(cycleUnits).values(unitRows.map((u) => ({ cycleId: cycle!.id, unitId: u.id })));
    const types = await requiredAreaTypes(conn, cycle!.id);
    const sets = await conn
      .select({ id: criteriaSets.id, areaTypeId: criteriaSets.areaTypeId })
      .from(criteriaSets)
      .where(
        and(
          eq(criteriaSets.versionLabel, DEMO_CRITERIA_VERSION),
          inArray(
            criteriaSets.areaTypeId,
            types.map((t) => t.id),
          ),
        ),
      );
    if (!sets.length) return false;
    await conn
      .insert(cycleCriteriaSets)
      .values(sets.map((s) => ({ cycleId: cycle!.id, areaTypeId: s.areaTypeId, criteriaSetId: s.id })));
    const crit = await conn
      .select({
        id: criteria.id,
        setId: criteria.criteriaSetId,
        code: criteria.code,
        group: criteria.group,
        weight: criteria.weight,
        maxScore: criteria.maxScore,
      })
      .from(criteria)
      .where(
        inArray(
          criteria.criteriaSetId,
          sets.map((s) => s.id),
        ),
      )
      .orderBy(asc(criteria.sortOrder));

    const [round] = await conn
      .insert(inspectionRounds)
      .values({
        cycleId: cycle!.id,
        type: "periodic",
        name: `${DEMO_PREFIX} Kiểm tra định kỳ tháng ${ym}`,
        plannedOn: addDaysISO(endsOn, -5),
        createdBy: coord.id,
        isDemo: true,
      })
      .returning();

    const areaList = await cycleAreas(conn, cycle!.id);
    const setOf = new Map(
      (
        await conn
          .select({ areaTypeId: cycleCriteriaSets.areaTypeId, setId: cycleCriteriaSets.criteriaSetId })
          .from(cycleCriteriaSets)
          .where(eq(cycleCriteriaSets.cycleId, cycle!.id))
      ).map((r) => [r.areaTypeId, r.setId]),
    );
    const areaTypeOf = new Map(
      (
        await conn
          .select({ id: areas.id, areaTypeId: areas.areaTypeId })
          .from(areas)
          .where(
            inArray(
              areas.id,
              areaList.map((a) => a.areaId),
            ),
          )
      ).map((a) => [a.id, a.areaTypeId]),
    );

    for (const a of areaList) {
      const setId = setOf.get(areaTypeOf.get(a.areaId)!);
      if (!setId) continue;
      const items = crit.filter((c) => c.setId === setId);
      const t = target(a.unitName, a.areaCode, a.peerGroup, k);
      const write = async (kind: "self" | "inspection", shift: number) => {
        // Lỗi lặp mẫu (docs/07 mục 4): xưởng Khoa Nhiệt bị chấm 1 ở cùng hai tiêu chí S22, S33 trong 3 kỳ gần nhất (khớp việc khắc phục mẫu P06).
        const repeat =
          kind === "inspection" &&
          a.areaCode.startsWith("K-NHIET-") &&
          a.peerGroup === "workshop" &&
          k >= HISTORY - 3;
        const repeatIds = new Set(
          repeat
            ? (["S22", "S33"] as const)
                .map(
                  (code) =>
                    (items.find((c) => c.code === code) ?? items.find((c) => c.group === code.slice(0, 2)))
                      ?.id,
                )
                .filter(Boolean)
            : [],
        );
        const scored = items.map((c) => ({
          c,
          score: repeatIds.has(c.id)
            ? (1 as ItemValue)
            : itemScore(t + shift, `${kind}|${a.areaCode}|${c.code}|${k}`),
        }));
        const score = calculateScore(
          scored.map((x) => ({
            score: x.score,
            isNotApplicable: false,
            weight: x.c.weight,
            maxScore: x.c.maxScore,
            group: x.c.group as FiveS,
          })),
        );
        const at = new Date(`${addDaysISO(endsOn, kind === "self" ? -8 : -3)}T09:00:00+07:00`);
        const [row] = await conn
          .insert(assessments)
          .values({
            kind,
            inspectionType: kind === "inspection" ? "periodic" : null,
            inspectionRoundId: kind === "inspection" ? round!.id : null,
            cycleId: cycle!.id,
            areaId: a.areaId,
            criteriaSetId: setId,
            assessorId: kind === "inspection" ? ids.auditor! : (ids.unit_focal ?? coord.id),
            status: kind === "self" ? "draft" : "in_progress",
            score,
            classification: score === null ? null : classify(score, thresholds),
            isDemo: true,
          })
          .returning({ id: assessments.id });
        await conn.insert(assessmentItems).values(
          scored.map((x) => ({
            assessmentId: row!.id,
            criterionId: x.c.id,
            score: x.score,
            note: x.score <= 2 ? `${DEMO_PREFIX} Chưa đạt yêu cầu` : null,
            rootCause: x.score === 1 ? `${DEMO_PREFIX} Chưa duy trì thường xuyên` : null,
            proposedAction: repeatIds.has(x.c.id)
              ? `${DEMO_PREFIX} Giao người phụ trách cố định, kiểm tra cuối mỗi ca`
              : null,
          })),
        );
        // Dòng chấm bị khóa khi phiếu đã nộp hoặc công bố (BR-10, BR-13), nên chốt trạng thái sau cùng.
        await conn
          .update(assessments)
          .set(
            kind === "self"
              ? { status: "approved", submittedAt: at, reviewedBy: coord.id, reviewedAt: at }
              : { status: "published", submittedAt: at, publishedAt: at, publishedBy: ids.auditor! },
          )
          .where(eq(assessments.id, row!.id));
      };
      await write("self", 3);
      // Kiểm tra định kỳ: xưởng, phòng thí nghiệm và văn phòng; đơn vị thường tự chấm cao hơn kiểm tra.
      if (a.peerGroup === "workshop" || a.peerGroup === "lab" || a.peerGroup === "office")
        await write("inspection", -2);
    }
    await closeCycle(conn, coord, cycle!.id, { confirmCode: code }, addDaysISO(endsOn, 1));
  }
  return true;
}
