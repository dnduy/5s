import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { auditLogs, criteriaSets, notifications, unitPlans } from "@/server/db/schema";
import { assignResponsible } from "@/server/services/areas";
import { createCriteriaSet, createCriterion, deleteDraftSet } from "@/server/services/criteria";
import {
  createCycle,
  cycleProgress,
  openBlockers,
  openCycle,
  setCycleCriteriaSets,
  updateCycleInfo,
} from "@/server/services/cycles";
import { listDailyLogs, saveDailyLog } from "@/server/services/daily-logs";
import { addSchedule, approvePlan, deleteSchedule, returnPlan, submitPlan } from "@/server/services/plans";
import { hasOfficialPrevious } from "@/server/services/previous-period";
import { areaByCode, areaTypeId, inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();
const base = { maxScore: 4, weight: 1, defaultSeverity: "housekeeping" as const };

async function setFor(tx: DbOrTx, coord: Awaited<ReturnType<typeof makeActor>>, type: string, label = "T-P03") {
  const s = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, type), versionLabel: label });
  await createCriterion(tx, coord, s.id, { ...base, code: "S11", content: "Tiêu chí thử nghiệm" });
  return s;
}

async function draftCycle(tx: DbOrTx, unitCodes = ["K-DIEN"]) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
  const unitIds = await Promise.all(unitCodes.map((c) => unitId(tx, c)));
  const cycle = await createCycle(tx, coord, {
    code: "TEST-P03",
    name: "Chu kỳ thử P03",
    periodType: "semester",
    startsOn: today,
    endsOn: addDaysISO(today, 120),
    feedbackWindowDays: 5,
    unitIds,
  });
  return { coord, cycle };
}

async function openedCycle(tx: DbOrTx, unitCodes = ["K-DIEN"]) {
  const { coord, cycle } = await draftCycle(tx, unitCodes);
  const ws = await setFor(tx, coord, "WORKSHOP");
  const of = await setFor(tx, coord, "OFFICE");
  await setCycleCriteriaSets(tx, coord, cycle.id, {
    [await areaTypeId(tx, "WORKSHOP")]: ws.id,
    [await areaTypeId(tx, "OFFICE")]: of.id,
  });
  await openCycle(tx, coord, cycle.id);
  return { coord, cycle, sets: [ws, of] };
}

async function planOf(tx: DbOrTx, cycleId: string, unitCode: string) {
  const p = await tx.query.unitPlans.findFirst({
    where: and(eq(unitPlans.cycleId, cycleId), eq(unitPlans.unitId, await unitId(tx, unitCode))),
  });
  if (!p) throw new Error("không có kế hoạch");
  return p;
}

describe("Mở chu kỳ (P03, BR-08)", () => {
  it("không mở được khi thiếu bộ tiêu chí cho loại khu vực có trong đơn vị tham gia", async () => {
    await inRollback(async (tx) => {
      const { coord, cycle } = await draftCycle(tx);
      const ws = await setFor(tx, coord, "WORKSHOP");
      await setCycleCriteriaSets(tx, coord, cycle.id, { [await areaTypeId(tx, "WORKSHOP")]: ws.id });
      const blockers = await openBlockers(tx, cycle.id);
      expect(blockers.join(" ")).toContain("Phòng làm việc");
      await expect(openCycle(tx, coord, cycle.id)).rejects.toThrow(ValidationError);
      const still = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, ws.id) });
      expect(still?.status).toBe("draft");
    });
  });

  it("mở chu kỳ khóa đúng các bộ được chọn, tạo kế hoạch, ghi audit và gửi thông báo", async () => {
    await inRollback(async (tx) => {
      const head = await makeActor(tx, ["unit_head"], "K-DIEN");
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN");
      const other = await makeActor(tx, ["unit_head"], "K-OTO");
      const { cycle, sets } = await openedCycle(tx);
      for (const s of sets) {
        const r = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, s.id) });
        expect(r?.status).toBe("locked");
      }
      const plan = await planOf(tx, cycle.id, "K-DIEN");
      expect(plan.status).toBe("draft");
      const audit = await tx.select().from(auditLogs).where(and(eq(auditLogs.auditableId, cycle.id), eq(auditLogs.action, "open")));
      expect(audit).toHaveLength(1);
      const notes = await tx.select().from(notifications).where(eq(notifications.type, "cycle_opened"));
      const to = notes.map((n) => n.userId);
      expect(to).toContain(head.id);
      expect(to).toContain(focal.id);
      expect(to).not.toContain(other.id);
    });
  });

  it("chu kỳ không mở lần 2 và không sửa thông tin sau khi mở", async () => {
    await inRollback(async (tx) => {
      const { coord, cycle } = await openedCycle(tx);
      await expect(openCycle(tx, coord, cycle.id)).rejects.toThrow(ValidationError);
      await expect(
        updateCycleInfo(tx, coord, cycle.id, {
          code: cycle.code,
          name: "Đổi tên",
          periodType: "semester",
          startsOn: cycle.startsOn,
          endsOn: cycle.endsOn,
          feedbackWindowDays: 5,
          unitIds: [await unitId(tx, "K-DIEN")],
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  it("chỉ Ban điều phối mở chu kỳ; bộ đang được chọn không xóa được", async () => {
    await inRollback(async (tx) => {
      const { coord, cycle } = await draftCycle(tx);
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN");
      await expect(openCycle(tx, focal, cycle.id)).rejects.toThrow(ForbiddenError);
      const ws = await setFor(tx, coord, "WORKSHOP");
      await setCycleCriteriaSets(tx, coord, cycle.id, { [await areaTypeId(tx, "WORKSHOP")]: ws.id });
      await expect(deleteDraftSet(tx, coord, ws.id)).rejects.toThrow(ValidationError);
    });
  });

  it("bộ tiêu chí phải đúng loại khu vực", async () => {
    await inRollback(async (tx) => {
      const { coord, cycle } = await draftCycle(tx);
      const of = await setFor(tx, coord, "OFFICE");
      await expect(
        setCycleCriteriaSets(tx, coord, cycle.id, { [await areaTypeId(tx, "WORKSHOP")]: of.id }),
      ).rejects.toThrow(ValidationError);
    });
  });

  it("PreviousPeriodResolver trả false khi chưa có kỳ trước (BR-05)", async () => {
    await inRollback(async (tx) => {
      const { cycle } = await openedCycle(tx);
      const area = await areaByCode(tx, "K-DIEN-XUONG");
      expect(await hasOfficialPrevious(tx, area.id, cycle.id)).toBe(false);
    });
  });
});

describe("Kế hoạch đơn vị (P03, Quy trình 2)", () => {
  async function assignAll(tx: DbOrTx, actor: Awaited<ReturnType<typeof makeActor>>, userId: string) {
    for (const code of ["K-DIEN-XUONG", "K-DIEN-VP"]) {
      const a = await areaByCode(tx, code);
      await assignResponsible(tx, actor, { areaId: a.id, userId, effectiveFrom: today });
    }
  }

  it("đi đúng trạng thái; chỉ Trưởng đơn vị của đơn vị đó duyệt", async () => {
    await inRollback(async (tx) => {
      const head = await makeActor(tx, ["unit_head"], "K-DIEN");
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN");
      const otherHead = await makeActor(tx, ["unit_head"], "K-OTO");
      const { coord, cycle } = await openedCycle(tx);
      const plan = await planOf(tx, cycle.id, "K-DIEN");
      const xuong = await areaByCode(tx, "K-DIEN-XUONG");

      await expect(submitPlan(tx, focal, plan.id)).rejects.toThrow(ValidationError);
      const n = await addSchedule(tx, focal, plan.id, {
        areaId: xuong.id,
        kind: "self_clean",
        scheduledOn: today,
        repeatWeekly: true,
      });
      expect(n).toBeGreaterThan(10);
      await expect(submitPlan(tx, focal, plan.id)).rejects.toThrow(/người phụ trách/);
      await assignAll(tx, focal, focal.id);
      await submitPlan(tx, focal, plan.id, { note: "Kế hoạch thử" });
      expect((await planOf(tx, cycle.id, "K-DIEN")).status).toBe("submitted");

      await expect(addSchedule(tx, focal, plan.id, { areaId: xuong.id, kind: "self_check", scheduledOn: today })).rejects.toThrow(
        ValidationError,
      );
      await expect(approvePlan(tx, focal, plan.id)).rejects.toThrow(ForbiddenError);
      await expect(approvePlan(tx, otherHead, plan.id)).rejects.toThrow(ForbiddenError);
      await expect(approvePlan(tx, coord, plan.id)).rejects.toThrow(ForbiddenError);

      await expect(returnPlan(tx, head, plan.id, { reason: "" })).rejects.toThrow();
      await returnPlan(tx, head, plan.id, { reason: "Bổ sung lịch tự kiểm tra hằng tháng" });
      const returned = await planOf(tx, cycle.id, "K-DIEN");
      expect(returned.status).toBe("returned");
      expect(returned.returnReason).toContain("tự kiểm tra");

      const sid = (await addSchedule(tx, focal, plan.id, { areaId: xuong.id, kind: "self_check", scheduledOn: today })) && plan.id;
      expect(sid).toBe(plan.id);
      await submitPlan(tx, focal, plan.id);
      await approvePlan(tx, head, plan.id);
      const approved = await planOf(tx, cycle.id, "K-DIEN");
      expect(approved.status).toBe("approved");
      expect(approved.approvedBy).toBe(head.id);
      await expect(returnPlan(tx, head, plan.id, { reason: "Trả lại sau khi duyệt" })).rejects.toThrow(ValidationError);

      const actions = (await tx.select().from(auditLogs).where(eq(auditLogs.auditableId, plan.id))).map((a) => a.action);
      expect(actions).toEqual(expect.arrayContaining(["submit", "return", "approve"]));
      const focalNotes = await tx.select().from(notifications).where(eq(notifications.userId, focal.id));
      expect(focalNotes.map((x) => x.type)).toEqual(expect.arrayContaining(["plan_returned", "plan_approved"]));
    });
  });

  it("lịch ngoài chu kỳ hoặc khu vực đơn vị khác bị từ chối; đơn vị khác không sửa được", async () => {
    await inRollback(async (tx) => {
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN");
      const otherFocal = await makeActor(tx, ["unit_focal"], "K-OTO");
      const { cycle } = await openedCycle(tx);
      const plan = await planOf(tx, cycle.id, "K-DIEN");
      const xuong = await areaByCode(tx, "K-DIEN-XUONG");
      const oto = await areaByCode(tx, "K-OTO-XUONG");
      await expect(
        addSchedule(tx, focal, plan.id, { areaId: xuong.id, kind: "self_clean", scheduledOn: addDaysISO(today, 200) }),
      ).rejects.toThrow(ValidationError);
      await expect(addSchedule(tx, focal, plan.id, { areaId: oto.id, kind: "self_clean", scheduledOn: today })).rejects.toThrow(
        ValidationError,
      );
      await expect(addSchedule(tx, otherFocal, plan.id, { areaId: xuong.id, kind: "self_clean", scheduledOn: today })).rejects.toThrow(
        ForbiddenError,
      );
      await addSchedule(tx, focal, plan.id, { areaId: xuong.id, kind: "five_minute_check", scheduledOn: today });
      const [s] = await tx.query.planSchedules.findMany({ where: (t, { eq: e }) => e(t.unitPlanId, plan.id) });
      expect(await deleteSchedule(tx, focal, s!.id)).toBe(plan.id);
    });
  });

  it("màn hình tiến độ đếm đúng đơn vị đã/chưa nộp", async () => {
    await inRollback(async (tx) => {
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN");
      const lead = await makeActor(tx, ["leadership"]);
      const { coord, cycle } = await openedCycle(tx, ["K-DIEN", "K-OTO"]);
      const plan = await planOf(tx, cycle.id, "K-DIEN");
      const xuong = await areaByCode(tx, "K-DIEN-XUONG");
      await addSchedule(tx, focal, plan.id, { areaId: xuong.id, kind: "self_clean", scheduledOn: today });
      await assignAll(tx, focal, focal.id);
      await submitPlan(tx, focal, plan.id);
      const p = await cycleProgress(tx, coord, cycle.id);
      expect(p.summary).toEqual({ units: 2, submitted: 1, approved: 0, notSubmitted: 1 });
      expect((await cycleProgress(tx, lead, cycle.id)).summary.units).toBe(2);
      await expect(cycleProgress(tx, focal, cycle.id)).rejects.toThrow(ForbiddenError);
    });
  });
});

describe("Nhật ký 5S hằng ngày (P03, D12)", () => {
  it("ghi theo danh sách mục, ghi lại cùng buổi thì cập nhật; đơn vị khác bị chặn", async () => {
    await inRollback(async (tx) => {
      const member = await makeActor(tx, ["member"], "K-DIEN");
      const outsider = await makeActor(tx, ["member"], "K-OTO");
      const area = await areaByCode(tx, "K-DIEN-XUONG");
      const a = await saveDailyLog(tx, member, { areaId: area.id, logDate: today, session: "start", ok: [0, 2] });
      expect(a.checkedItems.filter((c) => c.ok)).toHaveLength(2);
      expect(a.checkedItems[1]?.ok).toBe(false);
      const b = await saveDailyLog(tx, member, { areaId: area.id, logDate: today, session: "start", ok: [0, 1, 2, 3, 4], note: "Đủ" });
      expect(b.id).toBe(a.id);
      expect(b.checkedItems.every((c) => c.ok)).toBe(true);
      await expect(saveDailyLog(tx, outsider, { areaId: area.id, logDate: today, session: "end" })).rejects.toThrow(ForbiddenError);
      await expect(
        saveDailyLog(tx, member, { areaId: area.id, logDate: addDaysISO(today, 1), session: "end" }),
      ).rejects.toThrow(ValidationError);
      await expect(
        saveDailyLog(tx, member, { areaId: area.id, logDate: addDaysISO(today, -30), session: "end" }),
      ).rejects.toThrow(ValidationError);
      const list = await listDailyLogs(tx, member);
      expect(list.rows).toHaveLength(1);
      expect((await listDailyLogs(tx, outsider)).rows).toHaveLength(0);
    });
  });
});
