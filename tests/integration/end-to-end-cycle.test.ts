import sharp from "sharp";
import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import {
  alertRecipients,
  alerts,
  areaTypes,
  areas,
  assessmentItems,
  assessments,
  correctiveActions,
  criteria,
  cycleResults,
  cycles,
  unitPlans,
  units,
} from "@/server/db/schema";
import { runAlertSweep } from "@/server/jobs/alert-sweep";
import { RankingExcel, ScoresExcel } from "@/server/reports/excel";
import { SummaryPdf } from "@/server/reports/summary-pdf";
import { assignResponsible } from "@/server/services/areas";
import { closeCycle } from "@/server/services/cycle-close";
import { createCriteriaSet, createCriterion } from "@/server/services/criteria";
import {
  addAfterPhoto,
  assignVerifier,
  requestRework,
  submitForVerification,
  verifyAndClose,
} from "@/server/services/corrective";
import { createCycle, openCycle, setCycleCriteriaSets } from "@/server/services/cycles";
import { unitDashboard } from "@/server/services/dashboard";
import {
  createInspectionRound,
  publishInspection,
  saveInspectionItem,
  submitInspectionFeedback,
} from "@/server/services/inspections";
import { addSchedule, approvePlan, submitPlan } from "@/server/services/plans";
import { reportData } from "@/server/services/reports";
import {
  addItemPhoto,
  confirmSelfAssessment,
  createSelfAssessment,
  reviewSelfAssessment,
  saveAssessmentItem,
  submitSelfAssessment,
} from "@/server/services/self-assessments";
import { areaByCode, certifyScorer, inRollback, makeActor, unitId } from "./helpers";

/**
 * Kịch bản UAT docs/08 mục 3, chạy ở tầng service trong một transaction rồi rollback.
 * Bộ tiêu chí ở đây là bộ thử 3 tiêu chí cho mỗi loại khu vực, không phải checklist thật.
 */
const today = todayVN();
const base = { maxScore: 4, weight: 1 };
const photo = (c = "#a85") =>
  sharp({ create: { width: 32, height: 24, channels: 3, background: c } })
    .jpeg()
    .toBuffer();

async function itemsOf(tx: DbOrTx, assessmentId: string) {
  const rows = await tx
    .select({
      id: assessmentItems.id,
      code: criteria.code,
      naAuto: assessmentItems.naAuto,
      score: assessmentItems.score,
    })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId));
  return (c: string) => rows.find((r) => r.code === c)!;
}

/** Một kỳ học kỳ trước đó đã đóng, chỉ có kết quả khu vực, để dự báo có đủ 2 kỳ ở bước 9. */
async function earlierSemester(tx: DbOrTx, areaCode: string, score: number) {
  const [c] = await tx
    .insert(cycles)
    .values({
      code: "E2E-HK0",
      name: "Học kỳ trước (thử)",
      periodType: "semester",
      startsOn: addDaysISO(today, -260),
      endsOn: addDaysISO(today, -140),
      status: "open",
    })
    .returning();
  const a = await areaByCode(tx, areaCode);
  const [t] = await tx
    .select({ peerGroup: areaTypes.peerGroup })
    .from(areaTypes)
    .where(eq(areaTypes.id, a.areaTypeId));
  const gs = { S1: score, S2: score, S3: score, S4: score, S5: score };
  await tx.insert(cycleResults).values({
    cycleId: c!.id,
    unitId: a.unitId,
    areaId: a.id,
    peerGroup: t!.peerGroup,
    score,
    classification: "good",
    groupScores: gs,
  });
  await tx.update(cycles).set({ status: "closed", closedAt: new Date() }).where(eq(cycles.id, c!.id));
}

describe("UAT end-to-end một chu kỳ (docs/08 mục 3)", () => {
  it("chạy đủ 9 bước từ tạo kỳ đến kỳ sau có dự báo", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Ban Điều phối 1");
      const coord2 = await makeActor(tx, ["coordinator"], "P-QTDT", "Ban Điều phối 2");
      const focal = await makeActor(tx, ["unit_focal"], "K-NHIET", "Đầu mối Khoa Nhiệt");
      const head = await makeActor(tx, ["unit_head"], "K-NHIET", "Trưởng khoa Nhiệt");
      const auditor = await makeActor(tx, ["auditor"], "P-DT", "Kiểm tra viên");
      await certifyScorer(tx, auditor.id);
      await earlierSemester(tx, "K-NHIET-HOA", 70);

      // 1. Tạo chu kỳ HK1, chốt bộ tiêu chí cho mọi loại khu vực (9 bộ), giao cho mọi đơn vị (9 đơn vị).
      const types = await tx.select({ id: areaTypes.id, code: areaTypes.code }).from(areaTypes);
      const sets: Record<string, string> = {};
      for (const t of types) {
        const cs = await createCriteriaSet(tx, coord, { areaTypeId: t.id, versionLabel: `E2E-${t.code}` });
        await createCriterion(tx, coord, cs.id, {
          ...base,
          code: "S11",
          content: "Lối thoát hiểm, tủ hóa chất an toàn",
          defaultSeverity: "safety",
        });
        await createCriterion(tx, coord, cs.id, {
          ...base,
          code: "S21",
          content: "Dụng cụ đúng vị trí",
          defaultSeverity: "housekeeping",
        });
        await createCriterion(tx, coord, cs.id, {
          ...base,
          code: "S53",
          content: "Tiến bộ so với kỳ trước",
          defaultSeverity: "housekeeping",
          comparesPrevious: true,
        });
        sets[t.id] = cs.id;
      }
      const unitIds = (await tx.select({ id: units.id }).from(units).where(isNull(units.deletedAt))).map(
        (u) => u.id,
      );
      expect(types).toHaveLength(9);
      expect(unitIds).toHaveLength(9);
      const hk1 = await createCycle(tx, coord, {
        code: "E2E-HK1",
        name: "Học kỳ 1 (thử)",
        periodType: "semester",
        startsOn: addDaysISO(today, -20),
        endsOn: addDaysISO(today, 100),
        feedbackWindowDays: 5,
        unitIds,
      });
      await setCycleCriteriaSets(tx, coord, hk1.id, sets);
      await openCycle(tx, coord, hk1.id);

      // 2. Khoa Nhiệt lập kế hoạch, Trưởng khoa duyệt.
      const nhiet = await unitId(tx, "K-NHIET");
      const plan = (await tx.query.unitPlans.findFirst({
        where: and(eq(unitPlans.cycleId, hk1.id), eq(unitPlans.unitId, nhiet)),
      }))!;
      const nhietAreas = await tx
        .select({ id: areas.id })
        .from(areas)
        .where(and(eq(areas.unitId, nhiet), eq(areas.isActive, true), isNull(areas.deletedAt)));
      for (const a of nhietAreas)
        await assignResponsible(tx, focal, { areaId: a.id, userId: focal.id, effectiveFrom: today });
      const hoa = await areaByCode(tx, "K-NHIET-HOA");
      await addSchedule(tx, focal, plan.id, { areaId: hoa.id, kind: "self_check", scheduledOn: today });
      await submitPlan(tx, focal, plan.id, { note: "Kế hoạch HK1" });
      await approvePlan(tx, head, plan.id);
      expect((await tx.query.unitPlans.findFirst({ where: eq(unitPlans.id, plan.id) }))?.status).toBe(
        "approved",
      );

      // 3. Tự đánh giá Phòng thí nghiệm Hóa: tiêu chí an toàn chấm 1 có ảnh và nguyên nhân; nộp; Ban Điều phối duyệt.
      const selfId = await createSelfAssessment(tx, focal, hk1.id, hoa.id);
      const s = await itemsOf(tx, selfId);
      expect(s("S53").naAuto).toBe(true); // kỳ đầu có phiếu: S53 tự N/A (BR-05)
      await saveAssessmentItem(tx, focal, s("S11").id, {
        score: 1,
        note: "Tủ hóa chất không khóa",
        rootCause: "Chưa phân công người giữ chìa",
        proposedAction: "Giao một người giữ chìa, khóa tủ cuối ngày",
      });
      await addItemPhoto(tx, focal, s("S11").id, await photo());

      // 4. Ngay lúc lưu: có cảnh báo safety_fail.
      const safety = await tx
        .select()
        .from(alerts)
        .where(and(eq(alerts.type, "safety_fail"), eq(alerts.areaId, hoa.id)));
      expect(safety).toHaveLength(1);

      await saveAssessmentItem(tx, focal, s("S21").id, { score: 4 });
      await confirmSelfAssessment(tx, head, selfId);
      await submitSelfAssessment(tx, focal, selfId);
      await reviewSelfAssessment(tx, coord, selfId, { decision: "approve" });

      // Việc khắc phục an toàn, hạn +3 ngày.
      const [ca] = await tx
        .select()
        .from(correctiveActions)
        .where(eq(correctiveActions.assessmentId, selfId));
      expect(ca).toMatchObject({ severity: "safety", dueOn: addDaysISO(today, 3), status: "new" });

      // 5. Quá hạn: đến hạn có warning, +3 ngày sau hạn có escalated tới Trưởng khoa và Ban Điều phối.
      const level = async (lv: "warning" | "escalated") =>
        tx
          .select({ userId: alertRecipients.userId })
          .from(alerts)
          .innerJoin(alertRecipients, eq(alertRecipients.alertId, alerts.id))
          .where(
            and(eq(alerts.subjectId, ca!.id), eq(alerts.type, "overdue_corrective"), eq(alerts.level, lv)),
          );
      await runAlertSweep(ca!.dueOn!, { conn: tx });
      expect((await level("warning")).length).toBeGreaterThan(0);
      await runAlertSweep(addDaysISO(ca!.dueOn!, 3), { conn: tx });
      const esc = new Set((await level("escalated")).map((r) => r.userId));
      expect(esc.has(head.id)).toBe(true);
      expect(esc.has(coord.id)).toBe(true);

      // 6. Ảnh sau, gửi xác nhận; kiểm tra viên yêu cầu làm lại; đơn vị làm lại; Ban Điều phối đóng (Đạt).
      await assignVerifier(tx, coord, ca!.id, { verifierId: auditor.id });
      await addAfterPhoto(tx, focal, ca!.id, await photo("#5a8"));
      await submitForVerification(tx, focal, ca!.id, { reportedCompletedOn: today });
      await requestRework(tx, auditor, ca!.id, {
        content: "Chìa khóa vẫn để trên nóc tủ",
        newDueOn: addDaysISO(today, 2),
      });
      await addAfterPhoto(tx, focal, ca!.id, await photo("#58a"));
      await submitForVerification(tx, focal, ca!.id, { reportedCompletedOn: today });
      await verifyAndClose(tx, coord2, ca!.id, { actualCompletedOn: today, content: "Đạt" });
      const closed = await tx.query.correctiveActions.findFirst({ where: eq(correctiveActions.id, ca!.id) });
      expect(closed).toMatchObject({ status: "closed", returnCount: 1 });

      // 7. Kiểm tra định kỳ, công bố; đơn vị phản hồi; điểm không đổi.
      const round = await createInspectionRound(tx, coord, {
        cycleId: hk1.id,
        type: "periodic",
        name: "Kiểm tra định kỳ HK1",
        plannedOn: today,
        assignments: [{ unitId: nhiet, assessorId: auditor.id }],
      });
      const [ins] = await tx
        .select({ id: assessments.id })
        .from(assessments)
        .where(and(eq(assessments.inspectionRoundId, round.id), eq(assessments.areaId, hoa.id)));
      const i = await itemsOf(tx, ins!.id);
      await saveInspectionItem(tx, auditor, i("S11").id, { score: 3 });
      await saveInspectionItem(tx, auditor, i("S21").id, { score: 4 });
      const pub = await publishInspection(tx, auditor, ins!.id);
      await submitInspectionFeedback(tx, focal, ins!.id, {
        content: "Đơn vị đã khóa tủ hóa chất và phân công giữ chìa.",
      });
      const after = await tx.query.assessments.findFirst({ where: eq(assessments.id, ins!.id) });
      expect(after).toMatchObject({ status: "has_feedback", score: pub.score });

      // 8. Đóng kỳ; xếp hạng nhóm lab; xuất Excel và PDF.
      await closeCycle(tx, coord, hk1.id, { confirmCode: "E2E-HK1" }, today);
      const lab = await tx
        .select()
        .from(cycleResults)
        .where(
          and(
            eq(cycleResults.cycleId, hk1.id),
            isNull(cycleResults.areaId),
            eq(cycleResults.peerGroup, "lab"),
          ),
        );
      expect(lab.length).toBeGreaterThan(0);
      expect(lab.find((r) => r.unitId === nhiet)?.rank).toBe(1);
      const data = (await reportData(tx, coord, hk1.id))!;
      expect((await new ScoresExcel(data).render()).body.subarray(0, 2).toString()).toBe("PK");
      expect((await new RankingExcel(data).render()).body.subarray(0, 2).toString()).toBe("PK");
      expect((await new SummaryPdf(data).render()).body.subarray(0, 4).toString()).toBe("%PDF");

      // 9. Chu kỳ HK2: S53 không còn tự N/A; dashboard đơn vị có dự báo.
      const hk2 = await createCycle(tx, coord, {
        code: "E2E-HK2",
        name: "Học kỳ 2 (thử)",
        periodType: "semester",
        startsOn: addDaysISO(today, 110),
        endsOn: addDaysISO(today, 230),
        feedbackWindowDays: 5,
        unitIds,
      });
      await setCycleCriteriaSets(tx, coord, hk2.id, sets);
      await openCycle(tx, coord, hk2.id);
      const self2 = await createSelfAssessment(tx, focal, hk2.id, hoa.id);
      expect((await itemsOf(tx, self2))("S53").naAuto).toBe(false);
      const dash = await unitDashboard(tx, head, today);
      expect(dash.forecast).not.toBeNull();
      expect(dash.areaForecasts[hoa.id]).toBeDefined();
    });
  }, 60_000);
});
