import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { assessmentItems, assessments, criteria, cycles, notifications } from "@/server/db/schema";
import { cloneCriteriaSet, createCriteriaSet, createCriterion, updateCriterion } from "@/server/services/criteria";
import { createCycle, openCycle, setCycleCriteriaSets } from "@/server/services/cycles";
import {
  addItemPhoto,
  confirmSelfAssessment,
  createSelfAssessment,
  extendReturnDeadline,
  loadSelfAssessment,
  recomputeScore,
  reviewSelfAssessment,
  saveAssessmentItem,
  saveConclusion,
  selfAssessmentQueue,
  submitSelfAssessment,
} from "@/server/services/self-assessments";
import { areaByCode, areaTypeId, inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();
const base = { maxScore: 4, weight: 1, defaultSeverity: "housekeeping" as const };
const photo = () => sharp({ create: { width: 32, height: 24, channels: 3, background: "#7a8" } }).jpeg().toBuffer();

async function setup(tx: DbOrTx, code = "TEST-P04", startsOn = today) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
  const focal = await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối Điện");
  const head = await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng khoa Điện");
  const ws = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, "WORKSHOP"), versionLabel: `${code}-WS` });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S11", content: "Không có thiết bị hỏng" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S21", content: "Dụng cụ đúng vị trí" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S53", content: "Tiến bộ so với kỳ trước", comparesPrevious: true });
  const of = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, "OFFICE"), versionLabel: `${code}-OF` });
  await createCriterion(tx, coord, of.id, { ...base, code: "S11", content: "Bàn làm việc gọn" });
  const cycle = await createCycle(tx, coord, {
    code,
    name: `Chu kỳ ${code}`,
    periodType: "semester",
    startsOn,
    endsOn: addDaysISO(startsOn, 120),
    feedbackWindowDays: 5,
    unitIds: [await unitId(tx, "K-DIEN")],
  });
  await setCycleCriteriaSets(tx, coord, cycle.id, {
    [await areaTypeId(tx, "WORKSHOP")]: ws.id,
    [await areaTypeId(tx, "OFFICE")]: of.id,
  });
  await openCycle(tx, coord, cycle.id);
  const area = await areaByCode(tx, "K-DIEN-XUONG");
  return { coord, focal, head, cycle, area, ws };
}

async function items(tx: DbOrTx, assessmentId: string) {
  const rows = await tx
    .select({ id: assessmentItems.id, code: criteria.code, naAuto: assessmentItems.naAuto, na: assessmentItems.isNotApplicable })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId));
  const by = (c: string) => {
    const r = rows.find((x) => x.code === c);
    if (!r) throw new Error(c);
    return r;
  };
  return { rows, by };
}

/** Chấm đủ phiếu: S11 = 4, S21 = 2 kèm ảnh. */
async function fillValid(tx: DbOrTx, s: Awaited<ReturnType<typeof setup>>, id: string) {
  const { by } = await items(tx, id);
  await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 4 });
  await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 2 });
  await addItemPhoto(tx, s.focal, by("S21").id, await photo());
  return by;
}

describe("Tạo phiếu tự đánh giá (BR-05, BR-07)", () => {
  it("BR-07 phiếu lưu criteria_set_id và đủ dòng; BR-05 S53 tự N/A ở kỳ đầu", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a?.criteriaSetId).toBe(s.ws.id);
      expect(a?.status).toBe("draft");
      const { rows, by } = await items(tx, id);
      expect(rows).toHaveLength(3);
      expect(by("S53")).toMatchObject({ naAuto: true, na: true });
      expect(by("S11")).toMatchObject({ naAuto: false, na: false });
      expect(await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id)).toBe(id);
    });
  });

  it("BR-05 S53 không tự N/A ở kỳ thứ 2 khi kỳ trước có phiếu chính thức", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx, "TEST-P04-K2", addDaysISO(today, -10));
      const [prev] = await tx
        .insert(cycles)
        .values({
          code: "TEST-P04-K1",
          name: "Kỳ trước",
          periodType: "semester",
          startsOn: addDaysISO(today, -300),
          endsOn: addDaysISO(today, -160),
          status: "open",
        })
        .returning();
      // Phiếu phải ghi trước khi đóng kỳ (BR-33 khóa phiếu của kỳ đã đóng).
      await tx.insert(assessments).values({
        kind: "self",
        cycleId: prev!.id,
        areaId: s.area.id,
        criteriaSetId: s.ws.id,
        assessorId: s.focal.id,
        status: "approved",
        score: 80,
        isOfficial: true,
      });
      await tx.update(cycles).set({ status: "closed" }).where(eq(cycles.id, prev!.id));
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      expect((await items(tx, id)).by("S53")).toMatchObject({ naAuto: false, na: false });
    });
  });

  it("đầu mối đơn vị khác, thành viên và lãnh đạo không tạo được phiếu", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const other = await makeActor(tx, ["unit_focal"], "K-NHIET");
      const member = await makeActor(tx, ["member"], "K-DIEN");
      const lead = await makeActor(tx, ["leadership"]);
      for (const a of [other, member, lead])
        await expect(createSelfAssessment(tx, a, s.cycle.id, s.area.id)).rejects.toThrow(ForbiddenError);
    });
  });
});

describe("Chấm và nộp (BR-01, BR-02, BR-06, BR-10, BR-11, BR-12)", () => {
  it("BR-01 không nhận điểm 0; BR-05 không bỏ được N/A tự động; điểm dự kiến (4, 2, N/A) = 75", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const { by } = await items(tx, id);
      await expect(saveAssessmentItem(tx, s.focal, by("S11").id, { score: 0 as never })).rejects.toThrow();
      await expect(saveAssessmentItem(tx, s.focal, by("S53").id, { score: 3 })).rejects.toThrow(ValidationError);
      await expect(saveAssessmentItem(tx, s.focal, by("S53").id, { na: false })).rejects.toThrow(ValidationError);
      await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 4 });
      expect(await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 2 })).toBe(75);
      // N/A thủ công rồi chấm lại
      expect(await saveAssessmentItem(tx, s.focal, by("S21").id, { na: true })).toBe(100);
      expect(await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 2 })).toBe(75);
    });
  });

  it("BR-11 BR-12 chặn xác nhận và nộp khi thiếu ảnh hoặc nguyên nhân", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const { by } = await items(tx, id);
      await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 1 });
      await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 2 });
      const err = await confirmSelfAssessment(tx, s.head, id).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError).issues).toEqual([
        "S11: điểm 1 cần ghi nguyên nhân.",
        "S11: điểm 1 cần ghi đề xuất khắc phục.",
        "S11: điểm 1 cần ít nhất 1 ảnh minh chứng.",
        "S21: điểm 2 cần ít nhất 1 ảnh minh chứng.",
      ]);
      await saveAssessmentItem(tx, s.focal, by("S11").id, { rootCause: "Máy cắt hỏng chưa báo", proposedAction: "Báo phòng thiết bị sửa" });
      await addItemPhoto(tx, s.focal, by("S11").id, await photo());
      await addItemPhoto(tx, s.focal, by("S21").id, await photo());
      await confirmSelfAssessment(tx, s.head, id);
      const view = await loadSelfAssessment(tx, s.focal, id);
      expect(view.issues).toHaveLength(0);
      expect(view.can.submit).toBe(true);
    });
  });

  it("BR-10 luồng đầy đủ: xác nhận, nộp khóa phiếu, trả lại, sửa, nộp lại, duyệt", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const by = await fillValid(tx, s, id);
      await saveConclusion(tx, s.focal, id, { strengths: "Lối đi thông thoáng", improvements: "Sắp xếp dụng cụ" });

      await expect(submitSelfAssessment(tx, s.focal, id)).rejects.toThrow("Trưởng đơn vị xác nhận");
      await expect(confirmSelfAssessment(tx, s.focal, id)).rejects.toThrow(ForbiddenError);
      await confirmSelfAssessment(tx, s.head, id);
      // Sửa sau khi xác nhận thì phải xác nhận lại
      await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 3 });
      await expect(submitSelfAssessment(tx, s.focal, id)).rejects.toThrow("Trưởng đơn vị xác nhận");
      await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 4 });
      await confirmSelfAssessment(tx, s.head, id);
      await expect(submitSelfAssessment(tx, s.head, id)).rejects.toThrow(ForbiddenError);
      const r = await submitSelfAssessment(tx, s.focal, id);
      expect(r).toEqual({ score: 75, classification: "good" });

      let a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a).toMatchObject({ status: "pending_review", score: 75, classification: "good" });
      // Phiếu đã nộp không sửa được, kể cả ghi thẳng DB
      await expect(saveAssessmentItem(tx, s.focal, by("S11").id, { score: 1 })).rejects.toThrow("đã nộp");
      await expect(addItemPhoto(tx, s.focal, by("S11").id, await photo())).rejects.toThrow("đã nộp");
      await expect(
        tx.transaction((t) => t.update(assessmentItems).set({ score: 1 }).where(eq(assessmentItems.id, by("S11").id))),
      ).rejects.toThrow();

      // Trả lại: đơn vị không duyệt được; lý do bắt buộc
      await expect(reviewSelfAssessment(tx, s.head, id, { decision: "approve" })).rejects.toThrow(ForbiddenError);
      await expect(reviewSelfAssessment(tx, s.coord, id, { decision: "return", reason: "", deadline: today })).rejects.toThrow();
      await reviewSelfAssessment(tx, s.coord, id, { decision: "return", reason: "Ảnh S21 chưa rõ", deadline: addDaysISO(today, 3) });
      a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a).toMatchObject({ status: "returned", returnReason: "Ảnh S21 chưa rõ", unitHeadConfirmedAt: null });

      // Quá hạn sửa thì bị chặn, Ban Điều phối gia hạn được
      await expect(saveAssessmentItem(tx, s.focal, by("S21").id, { score: 3 }, addDaysISO(today, 5))).rejects.toThrow("quá hạn");
      await extendReturnDeadline(tx, s.coord, id, { deadline: addDaysISO(today, 7) });

      // Sửa mở lại thành nháp
      await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 3 });
      a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a?.status).toBe("draft");
      await confirmSelfAssessment(tx, s.head, id);
      expect((await submitSelfAssessment(tx, s.focal, id)).score).toBe(87.5);
      await reviewSelfAssessment(tx, s.coord, id, { decision: "approve" });
      a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a?.status).toBe("approved");
      await expect(reviewSelfAssessment(tx, s.coord, id, { decision: "return", reason: "Trả lại muộn", deadline: today })).rejects.toThrow(
        ValidationError,
      );
      await expect(saveConclusion(tx, s.focal, id, { strengths: "x" })).rejects.toThrow("đã nộp");

      const notes = await tx
        .select({ type: notifications.type })
        .from(notifications)
        .where(sql`${notifications.link} = ${`/self-assessments/${id}`}`);
      const types = notes.map((n) => n.type);
      expect(types).toEqual(expect.arrayContaining(["self_confirmed", "self_submitted", "self_returned", "self_approved"]));
    });
  });

  it("BR-23 người xác nhận hoặc nộp phiếu không tự duyệt", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const both = await makeActor(tx, ["coordinator", "unit_focal"], "K-DIEN");
      const id = await createSelfAssessment(tx, both, s.cycle.id, s.area.id);
      await fillValid(tx, { ...s, focal: both }, id);
      await confirmSelfAssessment(tx, s.head, id);
      await submitSelfAssessment(tx, both, id);
      await expect(reviewSelfAssessment(tx, both, id, { decision: "approve" })).rejects.toThrow(ForbiddenError);
      await reviewSelfAssessment(tx, s.coord, id, { decision: "approve" });
    });
  });

  it("phạm vi: đơn vị khác bị 403, lãnh đạo xem được, hàng đợi chỉ cho Ban Điều phối", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const other = await makeActor(tx, ["unit_focal"], "K-NHIET");
      const lead = await makeActor(tx, ["leadership"]);
      await expect(loadSelfAssessment(tx, other, id)).rejects.toThrow(ForbiddenError);
      const v = await loadSelfAssessment(tx, lead, id);
      expect(v.can).toMatchObject({ edit: false, submit: false, review: false });
      await expect(saveAssessmentItem(tx, other, (await items(tx, id)).by("S11").id, { score: 4 })).rejects.toThrow(ForbiddenError);
      await expect(selfAssessmentQueue(tx, s.focal, {})).rejects.toThrow(ForbiddenError);
      await fillValid(tx, s, id);
      await confirmSelfAssessment(tx, s.head, id);
      await submitSelfAssessment(tx, s.focal, id);
      const q = await selfAssessmentQueue(tx, s.coord, { unitId: await unitId(tx, "K-DIEN") });
      expect(q.map((r) => r.id)).toContain(id);
    });
  });
});

describe("Bất biến phiên bản (BR-07)", () => {
  it("BR-07 đổi trọng số ở phiên bản mới, điểm kỳ cũ tính lại không đổi", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      await fillValid(tx, s, id);
      await confirmSelfAssessment(tx, s.head, id);
      await submitSelfAssessment(tx, s.focal, id);
      await reviewSelfAssessment(tx, s.coord, id, { decision: "approve" });
      const clone = await cloneCriteriaSet(tx, s.coord, s.ws.id, { versionLabel: "TEST-P04-WS-V2" });
      const c = await tx.query.criteria.findFirst({ where: and(eq(criteria.criteriaSetId, clone.id), eq(criteria.code, "S21")) });
      await updateCriterion(tx, s.coord, c!.id, { ...base, code: "S21", content: "Dụng cụ đúng vị trí", weight: 5 });
      const a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(await recomputeScore(tx, id)).toBe(a?.score);
      expect(a?.score).toBe(75);
    });
  });
});
