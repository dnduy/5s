import sharp from "sharp";
import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { assessmentItems, assessments, auditLogs, criteria, cycleResults, cycles, notifications, user } from "@/server/db/schema";
import { guardMessage } from "@/server/actions/_run";
import { closeCycle, closePreview, resolveOfficialAssessment } from "@/server/services/cycle-close";
import { createCriteriaSet, createCriterion } from "@/server/services/criteria";
import { createCycle, openCycle, setCycleCriteriaSets } from "@/server/services/cycles";
import { addInspectionPhoto, createInspectionRound, publishInspection, saveInspectionItem } from "@/server/services/inspections";
import { hasOfficialPrevious } from "@/server/services/previous-period";
import { confirmSelfAssessment, createSelfAssessment, reviewSelfAssessment, saveAssessmentItem, submitSelfAssessment } from "@/server/services/self-assessments";
import { RankingExcel, ScoresExcel } from "@/server/reports/excel";
import { SummaryPdf } from "@/server/reports/summary-pdf";
import { schoolDashboard, unitDashboard } from "@/server/services/dashboard";
import { reportData } from "@/server/services/reports";
import { areaByCode, areaTypeId, inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();
type Sc = 1 | 2 | 3 | 4;
const base = { maxScore: 4, weight: 1 };
const photo = () => sharp({ create: { width: 32, height: 24, channels: 3, background: "#58a" } }).jpeg().toBuffer();

async function setup(tx: DbOrTx) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối P08");
  const dien = { focal: await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối Điện P08"), head: await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng Điện P08") };
  const nhiet = { focal: await makeActor(tx, ["unit_focal"], "K-NHIET", "Đầu mối Nhiệt P08"), head: await makeActor(tx, ["unit_head"], "K-NHIET", "Trưởng Nhiệt P08") };
  const member = await makeActor(tx, ["member"], "K-DIEN", "Thành viên P08");
  const auditor = await makeActor(tx, ["auditor"], "P-DT", "Kiểm tra viên P08");
  await tx.update(user).set({ auditorCertifiedAt: new Date() }).where(eq(user.id, auditor.id));
  const sets: Record<string, string> = {};
  for (const t of ["WORKSHOP", "OFFICE", "LAB_CHEM"]) {
    const cs = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, t), versionLabel: `P08-${t}` });
    await createCriterion(tx, coord, cs.id, { ...base, code: "S11", content: "Sàng lọc", defaultSeverity: "housekeeping" });
    await createCriterion(tx, coord, cs.id, { ...base, code: "S21", content: "Sắp xếp", defaultSeverity: "housekeeping" });
    await createCriterion(tx, coord, cs.id, { ...base, code: "S31", content: "Sạch sẽ", defaultSeverity: "housekeeping" });
    sets[await areaTypeId(tx, t)] = cs.id;
  }
  const mk = async (code: string, startsOn: string) => {
    const c = await createCycle(tx, coord, {
      code,
      name: `Chu kỳ ${code}`,
      periodType: "month",
      startsOn,
      endsOn: addDaysISO(startsOn, 25),
      feedbackWindowDays: 5,
      unitIds: [await unitId(tx, "K-DIEN"), await unitId(tx, "K-NHIET")],
    });
    await setCycleCriteriaSets(tx, coord, c.id, sets);
    await openCycle(tx, coord, c.id);
    return c;
  };
  const cycle = await mk("TEST-P08", addDaysISO(today, -20));
  return { coord, dien, nhiet, member, auditor, cycle, mk };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function itemIds(tx: DbOrTx, assessmentId: string) {
  const rows = await tx
    .select({ id: assessmentItems.id, code: criteria.code })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId));
  return (c: string) => rows.find((r) => r.code === c)!.id;
}

async function approvedSelf(tx: DbOrTx, s: Setup, people: Setup["dien"], areaCode: string, scores: [Sc, Sc, Sc]) {
  const area = await areaByCode(tx, areaCode);
  const id = await createSelfAssessment(tx, people.focal, s.cycle.id, area.id);
  const by = await itemIds(tx, id);
  for (const [i, c] of ["S11", "S21", "S31"].entries()) await saveAssessmentItem(tx, people.focal, by(c), { score: scores[i] });
  await confirmSelfAssessment(tx, people.head, id);
  await submitSelfAssessment(tx, people.focal, id);
  await reviewSelfAssessment(tx, s.coord, id, { decision: "approve" });
  return { id, area };
}

async function inspection(tx: DbOrTx, s: Setup, type: "periodic" | "surprise", scores: [Sc, Sc, Sc]) {
  const area = await areaByCode(tx, "K-DIEN-XUONG");
  const r = await createInspectionRound(tx, s.coord, {
    cycleId: s.cycle.id,
    type,
    name: `Đợt ${type}`,
    plannedOn: today,
    assignments: [{ unitId: area.unitId, assessorId: s.auditor.id }],
  });
  const [row] = await tx.select({ id: assessments.id }).from(assessments).where(and(eq(assessments.inspectionRoundId, r.id), eq(assessments.areaId, area.id)));
  const by = await itemIds(tx, row!.id);
  for (const [i, c] of ["S11", "S21", "S31"].entries()) {
    const score = scores[i]!;
    await saveInspectionItem(tx, s.auditor, by(c), { score, ...(score <= 2 ? { note: "Chưa đạt", rootCause: "x", proposedAction: "y" } : {}) });
    if (score <= 2) await addInspectionPhoto(tx, s.auditor, by(c), await photo());
  }
  await publishInspection(tx, s.auditor, row!.id);
  return row!.id;
}

/** Chạy một câu lệnh phải bị DB chặn trong savepoint, để transaction ngoài vẫn dùng được. */
async function blocked(tx: DbOrTx, fn: (sp: DbOrTx) => Promise<unknown>) {
  try {
    await tx.transaction(async (sp) => {
      await fn(sp);
    });
  } catch (e) {
    return guardMessage(e) ?? (e instanceof Error ? e.message : String(e));
  }
  return null;
}

describe("Đóng kỳ (P08: BR-17, BR-32, BR-33)", () => {
  it("chọn điểm chính thức, xếp hạng trong nhóm, khóa phiếu và không đóng lại", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const dienSelf = await approvedSelf(tx, s, s.dien, "K-DIEN-XUONG", [4, 4, 4]);
      const periodic = await inspection(tx, s, "periodic", [4, 2, 4]);
      await inspection(tx, s, "surprise", [3, 3, 3]);
      const nhietSelf = await approvedSelf(tx, s, s.nhiet, "K-NHIET-XUONG", [3, 3, 3]);

      // BR-17: định kỳ công bố thắng tự đánh giá; đột xuất công bố sau vẫn không thay.
      expect((await resolveOfficialAssessment(tx, dienSelf.area.id, s.cycle.id))?.id).toBe(periodic);
      expect((await resolveOfficialAssessment(tx, nhietSelf.area.id, s.cycle.id))?.id).toBe(nhietSelf.id);

      const preview = await closePreview(tx, s.coord, s.cycle.id, today);
      expect(preview.canClose).toBe(true);
      expect(preview.withOfficial).toBe(2);
      expect(preview.withoutOfficial.map((a) => a.areaCode)).toContain("K-NHIET-HOA");

      // Hai bước: thiếu hoặc sai mã thì không đóng; người không có quyền bị chặn.
      await expect(closeCycle(tx, s.member, s.cycle.id, { confirmCode: "TEST-P08" }, today)).rejects.toThrow(ForbiddenError);
      await expect(closeCycle(tx, s.coord, s.cycle.id, { confirmCode: "" }, today)).rejects.toThrow(/mã chu kỳ/);
      await expect(closeCycle(tx, s.coord, s.cycle.id, { confirmCode: "SAI" }, today)).rejects.toThrow(ValidationError);

      const summary = await closeCycle(tx, s.coord, s.cycle.id, { confirmCode: "TEST-P08" }, today);
      expect(summary.official).toBe(2);
      const c = await tx.query.cycles.findFirst({ where: eq(cycles.id, s.cycle.id) });
      expect(c?.status).toBe("closed");
      expect(c?.closedBy).toBe(s.coord.id);

      const official = await tx.select({ id: assessments.id }).from(assessments).where(and(eq(assessments.cycleId, s.cycle.id), eq(assessments.isOfficial, true)));
      expect(new Set(official.map((o) => o.id))).toEqual(new Set([periodic, nhietSelf.id]));

      // BR-32: chỉ xếp hạng trong nhóm xưởng; dòng khu vực không có hạng.
      const unitRows = await tx.select().from(cycleResults).where(and(eq(cycleResults.cycleId, s.cycle.id), isNull(cycleResults.areaId)));
      const ws = unitRows.filter((r) => r.peerGroup === "workshop").sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9));
      expect(ws.map((r) => [r.unitId, r.score, r.rank, r.rankOf])).toEqual([
        [dienSelf.area.unitId, 83.33, 1, 2],
        [nhietSelf.area.unitId, 75, 2, 2],
      ]);
      expect(ws[0]!.groupScores.S2).toBe(50);
      const office = unitRows.filter((r) => r.peerGroup === "office");
      expect(office.every((r) => r.score === null && r.rank === null)).toBe(true);
      const areaRow = (await tx.select().from(cycleResults).where(and(eq(cycleResults.cycleId, s.cycle.id), eq(cycleResults.areaId, dienSelf.area.id))))[0]!;
      expect(areaRow).toMatchObject({ rank: null, officialAssessmentId: periodic, classification: "good" });

      // BR-33: không đóng lần hai, không sửa phiếu, không thêm phiếu, kết quả không sửa được.
      await expect(closeCycle(tx, s.coord, s.cycle.id, { confirmCode: "TEST-P08" }, today)).rejects.toThrow(/đã đóng/);
      const by = await itemIds(tx, nhietSelf.id);
      expect(await blocked(tx, (sp) => sp.update(assessmentItems).set({ score: 1 }).where(eq(assessmentItems.id, by("S11"))))).toMatch(/đã khóa/);
      expect(await blocked(tx, (sp) => saveAssessmentItem(sp, s.nhiet.focal, by("S11"), { score: 4 }))).not.toBeNull();
      expect(await blocked(tx, (sp) => sp.update(cycleResults).set({ score: 99 }).where(eq(cycleResults.id, areaRow.id)))).toMatch(/không sửa/);
      expect(await blocked(tx, (sp) => sp.update(cycles).set({ status: "open" }).where(eq(cycles.id, s.cycle.id)))).toMatch(/không sửa hoặc mở lại/);
      const hoa = await areaByCode(tx, "K-NHIET-HOA");
      expect(await blocked(tx, (sp) => createSelfAssessment(sp, s.nhiet.focal, s.cycle.id, hoa.id))).not.toBeNull();

      // Audit, thông báo đơn vị, và kỳ sau thấy phiếu chính thức của kỳ trước (PreviousPeriodResolver).
      const audit = await tx.select().from(auditLogs).where(and(eq(auditLogs.auditableId, s.cycle.id), eq(auditLogs.action, "close")));
      expect(audit).toHaveLength(1);
      const note = await tx.select().from(notifications).where(and(eq(notifications.userId, s.nhiet.head.id), eq(notifications.type, "cycle_closed")));
      expect(note).toHaveLength(1);
      const next = await s.mk("TEST-P08B", addDaysISO(today, 10));
      expect(await hasOfficialPrevious(tx, nhietSelf.area.id, next.id)).toBe(true);
      expect(await hasOfficialPrevious(tx, hoa.id, next.id)).toBe(false);
    });
  });

  it("official_score_source = self_only lấy tự đánh giá dù có kiểm tra", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const dienSelf = await approvedSelf(tx, s, s.dien, "K-DIEN-XUONG", [4, 4, 4]);
      await inspection(tx, s, "periodic", [4, 2, 4]);
      const { settings } = await import("@/server/db/schema");
      await tx.insert(settings).values({ key: "official_score_source", value: "self_only" }).onConflictDoUpdate({ target: settings.key, set: { value: "self_only" } });
      expect((await resolveOfficialAssessment(tx, dienSelf.area.id, s.cycle.id))?.id).toBe(dienSelf.id);
    });
  });

  it("báo cáo và dashboard: đơn vị chỉ thấy đơn vị mình, xuất được Excel và PDF", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await approvedSelf(tx, s, s.dien, "K-DIEN-XUONG", [4, 4, 4]);
      await approvedSelf(tx, s, s.nhiet, "K-NHIET-XUONG", [3, 3, 3]);
      await closeCycle(tx, s.coord, s.cycle.id, { confirmCode: "TEST-P08" }, today);

      await expect(reportData(tx, s.member, s.cycle.id)).rejects.toThrow(ForbiddenError);
      const school = (await reportData(tx, s.coord, s.cycle.id))!;
      expect(new Set(school.unitRows.map((r) => r.unitId)).size).toBe(2);
      const mine = (await reportData(tx, s.nhiet.focal, s.cycle.id))!;
      expect(mine.unitRows.every((r) => r.unitId === s.nhiet.focal.unitId)).toBe(true);
      expect(mine.areaRows.every((a) => a.unitId === s.nhiet.focal.unitId)).toBe(true);

      const xlsx = await new ScoresExcel(mine).render();
      expect(xlsx.body.subarray(0, 2).toString()).toBe("PK");
      expect((await new RankingExcel(school).render()).filename).toMatch(/^xep-hang-TEST-P08\.xlsx$/);
      const pdf = await new SummaryPdf(school).render();
      expect(pdf.body.subarray(0, 4).toString()).toBe("%PDF");

      const dash = await schoolDashboard(tx, s.coord, today);
      expect(dash.trend.at(-1)?.cycleId).toBe(s.cycle.id);
      await expect(schoolDashboard(tx, s.nhiet.focal, today)).rejects.toThrow(ForbiddenError);
      const unit = await unitDashboard(tx, s.nhiet.head, today);
      expect(unit.trend.at(-1)?.score).not.toBeNull();
    });
  });
});
