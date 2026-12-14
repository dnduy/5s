import { eq } from "drizzle-orm";
import { fmtVN } from "@/lib/dates";
import { cycleUnits, cycles, unitPlans, units } from "@/server/db/schema";
import { notifyInApp, unitUsersWithRoles, usersWithRoles } from "@/server/notify/notify";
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
