import { and, eq, isNull, sql } from "drizzle-orm";
import { fmtVN } from "@/lib/dates";
import { areas, assessmentItems, assessments, criteria, cycleResults, cycleUnits, cycles, unitPlans, units } from "@/server/db/schema";
import { notifyInApp, unitUsersWithRoles, usersWithRoles } from "@/server/notify/notify";
import { raiseAlert } from "@/server/services/alerts";
import { generateCorrectiveActions } from "@/server/services/corrective";
import { onCycleClosed } from "@/server/services/forecast";
import { on } from "./bus";

// Mở chu kỳ: báo Trưởng đơn vị và Đầu mối 5S của từng đơn vị tham gia (Quy trình 1 bước 3).
on("CycleOpened", async (tx, { cycleId }) => {
  const cycle = await tx.query.cycles.findFirst({ where: eq(cycles.id, cycleId) });
  if (!cycle) return;
  const cus = await tx.select().from(cycleUnits).where(eq(cycleUnits.cycleId, cycleId));
  const people = await unitUsersWithRoles(
    tx,
    cus.map((c) => c.unitId),
    ["unit_head", "unit_focal"],
  );
  for (const cu of cus) {
    const ids = people.filter((p) => p.unitId === cu.unitId).map((p) => p.id);
    const due = cu.selfAssessmentDueOn ? ` Hạn tự đánh giá: ${fmtVN(cu.selfAssessmentDueOn)}.` : "";
    const insp = cu.inspectionPlannedOn ? ` Kiểm tra dự kiến: ${fmtVN(cu.inspectionPlannedOn)}.` : "";
    await notifyInApp(tx, ids, {
      type: "cycle_opened",
      title: `Đã mở chu kỳ ${cycle.name}`,
      body: `Đơn vị lập kế hoạch 5S và nộp để Trưởng đơn vị duyệt.${due}${insp}`,
      link: "/plans",
    });
  }
});

// Nộp kế hoạch: báo Trưởng đơn vị để duyệt.
on("UnitPlanSubmitted", async (tx, { planId }) => {
  const [p] = await tx
    .select({ unitId: unitPlans.unitId, unitName: units.name, cycleName: cycles.name })
    .from(unitPlans)
    .innerJoin(units, eq(units.id, unitPlans.unitId))
    .innerJoin(cycles, eq(cycles.id, unitPlans.cycleId))
    .where(eq(unitPlans.id, planId));
  if (!p) return;
  const heads = await unitUsersWithRoles(tx, [p.unitId], ["unit_head"]);
  await notifyInApp(
    tx,
    heads.map((h) => h.id),
    {
      type: "plan_submitted",
      title: `Kế hoạch 5S ${p.unitName} chờ duyệt`,
      body: `Chu kỳ ${p.cycleName}.`,
      link: `/plans/${planId}`,
    },
  );
});

// Duyệt hoặc trả lại: báo Đầu mối 5S của đơn vị; duyệt thì báo thêm Ban điều phối.
on("UnitPlanDecided", async (tx, { planId, decision }) => {
  const [p] = await tx
    .select({ unitId: unitPlans.unitId, unitName: units.name, reason: unitPlans.returnReason })
    .from(unitPlans)
    .innerJoin(units, eq(units.id, unitPlans.unitId))
    .where(eq(unitPlans.id, planId));
  if (!p) return;
  const focals = await unitUsersWithRoles(tx, [p.unitId], ["unit_focal"]);
  await notifyInApp(
    tx,
    focals.map((f) => f.id),
    decision === "approved"
      ? { type: "plan_approved", title: `Kế hoạch 5S ${p.unitName} đã được duyệt`, link: `/plans/${planId}` }
      : {
          type: "plan_returned",
          title: `Kế hoạch 5S ${p.unitName} bị trả lại`,
          body: p.reason ? `Lý do: ${p.reason}` : null,
          link: `/plans/${planId}`,
        },
  );
  if (decision === "approved") {
    const coords = await usersWithRoles(tx, ["coordinator"]);
    await notifyInApp(tx, coords, {
      type: "plan_approved",
      title: `${p.unitName} đã duyệt kế hoạch 5S`,
      link: `/plans/${planId}`,
    });
  }
});

async function assessmentInfo(tx: Parameters<Parameters<typeof on>[1]>[0], assessmentId: string) {
  const [a] = await tx
    .select({
      unitId: areas.unitId,
      areaName: areas.name,
      unitName: units.name,
      score: assessments.score,
      reason: assessments.returnReason,
      deadline: assessments.returnDeadline,
      assessorId: assessments.assessorId,
      classification: assessments.classification,
    })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .where(eq(assessments.id, assessmentId));
  return a;
}

// Tự đánh giá đã xác nhận: báo Đầu mối 5S để nộp.
on("SelfAssessmentConfirmed", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a) return;
  const focals = await unitUsersWithRoles(tx, [a.unitId], ["unit_focal"]);
  await notifyInApp(
    tx,
    focals.map((f) => f.id),
    { type: "self_confirmed", title: `Trưởng đơn vị đã xác nhận phiếu ${a.areaName}`, body: "Có thể nộp phiếu cho Ban Điều phối.", link: `/self-assessments/${assessmentId}` },
  );
});

// Nộp tự đánh giá: báo Ban Điều phối duyệt.
on("SelfAssessmentSubmitted", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a) return;
  const coords = await usersWithRoles(tx, ["coordinator"]);
  await notifyInApp(tx, coords, {
    type: "self_submitted",
    title: `${a.unitName} nộp tự đánh giá ${a.areaName}`,
    body: a.score !== null ? `Điểm tự đánh giá: ${a.score.toLocaleString("vi-VN")}.` : null,
    link: `/self-assessments/${assessmentId}`,
  });
});

// Trả lại: báo Đầu mối và Trưởng đơn vị, kèm lý do và hạn sửa.
on("SelfAssessmentReturned", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a) return;
  const people = await unitUsersWithRoles(tx, [a.unitId], ["unit_focal", "unit_head"]);
  await notifyInApp(
    tx,
    people.map((p) => p.id),
    {
      type: "self_returned",
      title: `Phiếu tự đánh giá ${a.areaName} bị trả lại`,
      body: `Lý do: ${a.reason ?? ""}${a.deadline ? `. Hạn sửa: ${fmtVN(a.deadline)}.` : ""}`,
      link: `/self-assessments/${assessmentId}`,
    },
  );
});

// Duyệt: báo Đầu mối và Trưởng đơn vị.
on("SelfAssessmentApproved", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a) return;
  const people = await unitUsersWithRoles(tx, [a.unitId], ["unit_focal", "unit_head"]);
  await notifyInApp(
    tx,
    people.map((p) => p.id),
    { type: "self_approved", title: `Phiếu tự đánh giá ${a.areaName} đã được duyệt`, link: `/self-assessments/${assessmentId}` },
  );
});

// Giao chấm kiểm tra: báo người được giao.
on("InspectionAssigned", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a?.assessorId) return;
  await notifyInApp(tx, [a.assessorId], {
    type: "inspection_assigned",
    title: `Bạn được giao chấm kiểm tra ${a.areaName}`,
    body: `Đơn vị: ${a.unitName}.`,
    link: `/inspections/${assessmentId}`,
  });
});

// Công bố kết quả kiểm tra: báo Trưởng đơn vị và Đầu mối 5S (Quy trình 3).
on("InspectionPublished", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a) return;
  const people = await unitUsersWithRoles(tx, [a.unitId], ["unit_focal", "unit_head"]);
  await notifyInApp(
    tx,
    people.map((p) => p.id),
    {
      type: "inspection_published",
      title: `Đã có kết quả kiểm tra ${a.areaName}`,
      body: a.score !== null ? `Điểm kiểm tra: ${a.score.toLocaleString("vi-VN")}. Đơn vị có thể gửi ý kiến trong hạn.` : null,
      link: `/inspections/${assessmentId}`,
    },
  );
});

// Đơn vị gửi ý kiến: báo người chấm và Ban Điều phối.
on("InspectionFeedbackSubmitted", async (tx, { assessmentId }) => {
  const a = await assessmentInfo(tx, assessmentId);
  if (!a) return;
  const coords = await usersWithRoles(tx, ["coordinator"]);
  const ids = [...new Set([...(a.assessorId ? [a.assessorId] : []), ...coords])];
  await notifyInApp(tx, ids, {
    type: "inspection_feedback",
    title: `${a.unitName} gửi ý kiến về kết quả kiểm tra ${a.areaName}`,
    link: `/inspections/${assessmentId}`,
  });
});

// BR-18: sinh việc khắc phục khi duyệt phiếu tự đánh giá và khi công bố kết quả kiểm tra (cùng transaction).
on("SelfAssessmentApproved", async (tx, { assessmentId, actorId }) => {
  await generateCorrectiveActions(tx, assessmentId, actorId);
});
on("InspectionPublished", async (tx, { assessmentId, actorId }) => {
  await generateCorrectiveActions(tx, assessmentId, actorId);
});

// BR-29.5: tiêu chí an toàn bị chấm 1 thì cảnh báo ngay khi lưu dòng chấm, không đợi cron.
on("AssessmentItemScored", async (tx, { itemId }) => {
  const [it] = await tx
    .select({
      score: assessmentItems.score,
      severity: sql<string>`coalesce(${assessmentItems.severity}, ${criteria.defaultSeverity})`,
      code: criteria.code,
      areaId: areas.id,
      areaName: areas.name,
      unitId: areas.unitId,
      unitName: units.name,
      isDemo: assessments.isDemo,
    })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .where(eq(assessmentItems.id, itemId));
  if (!it || it.score !== 1 || it.severity !== "safety") return;
  const people = await unitUsersWithRoles(tx, [it.unitId], ["unit_focal", "unit_head"]);
  const coords = await usersWithRoles(tx, ["coordinator"]);
  await raiseAlert(tx, {
    type: "safety_fail",
    level: "warning",
    stage: "now",
    subjectType: "assessment_item",
    subjectId: itemId,
    unitId: it.unitId,
    areaId: it.areaId,
    message: `Tiêu chí an toàn ${it.code} bị chấm 1 tại ${it.areaName} (${it.unitName})`,
    recipients: [...people.map((p) => p.id), ...coords],
    link: "/alerts",
    isDemo: it.isDemo,
  });
});

// Đóng kỳ: báo kết quả chính thức cho Trưởng đơn vị và Đầu mối; đơn vị cần cải thiện nhận lời nhắc riêng (BR-33).
// P11: cảnh báo tụt điểm (BR-29.4), lỗi lặp và dự báo mới ngay khi đóng kỳ.
on("CycleClosed", async (tx, { cycleId }) => {
  await onCycleClosed(tx, cycleId);
});

on("CycleClosed", async (tx, { cycleId }) => {
  const cycle = await tx.query.cycles.findFirst({ where: eq(cycles.id, cycleId) });
  if (!cycle) return;
  const rows = await tx
    .select({ unitId: cycleResults.unitId, needs: cycleResults.needsImprovement })
    .from(cycleResults)
    .where(and(eq(cycleResults.cycleId, cycleId), isNull(cycleResults.areaId)));
  const needs = new Set(rows.filter((r) => r.needs).map((r) => r.unitId));
  const unitIds = [...new Set(rows.map((r) => r.unitId))];
  const people = await unitUsersWithRoles(tx, unitIds, ["unit_head", "unit_focal"]);
  for (const u of unitIds) {
    const ids = people.filter((p) => p.unitId === u).map((p) => p.id);
    await notifyInApp(tx, ids, {
      type: "cycle_closed",
      title: `Đã đóng kỳ ${cycle.name}`,
      body: needs.has(u)
        ? "Đơn vị có nhóm khu vực xếp loại Cần cải thiện. Xem báo cáo tổng kết và lập kế hoạch khắc phục cho kỳ tới."
        : "Kết quả chính thức và xếp hạng theo nhóm đã có trong báo cáo tổng kết.",
      link: `/reports?cycle=${cycleId}`,
    });
  }
});
