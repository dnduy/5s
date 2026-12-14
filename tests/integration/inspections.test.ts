import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areaAssignments, assessmentItems, assessments, criteria, media, notifications, user } from "@/server/db/schema";
import { canViewMedia } from "@/server/authz/media-access";
import { createCriteriaSet, createCriterion } from "@/server/services/criteria";
import { createCycle, openCycle, setCycleCriteriaSets } from "@/server/services/cycles";
import {
  addInspectionPhoto,
  createCrossRound,
  createInspectionRound,
  gapReport,
  loadInspection,
  publishInspection,
  saveInspectionItem,
  submitInspectionFeedback,
} from "@/server/services/inspections";
import {
  confirmSelfAssessment,
  createSelfAssessment,
  loadSelfAssessment,
  reviewSelfAssessment,
  saveAssessmentItem,
  submitSelfAssessment,
} from "@/server/services/self-assessments";
import { areaByCode, areaTypeId, inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();
const base = { maxScore: 4, weight: 1, defaultSeverity: "housekeeping" as const };
const photo = () => sharp({ create: { width: 32, height: 24, channels: 3, background: "#8a7" } }).jpeg().toBuffer();

async function certify(tx: DbOrTx, id: string) {
  await tx.update(user).set({ auditorCertifiedAt: new Date() }).where(eq(user.id, id));
}

async function setup(tx: DbOrTx) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối A");
  const coord2 = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối B");
  const focal = await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối Điện");
  const head = await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng khoa Điện");
  const auditor = await makeActor(tx, ["auditor"], "P-DT", "Kiểm tra viên Đào tạo");
  await certify(tx, auditor.id);
  const ws = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, "WORKSHOP"), versionLabel: "P05-WS" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S11", content: "Không có thiết bị hỏng" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S21", content: "Dụng cụ đúng vị trí" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S53", content: "Tiến bộ so với kỳ trước", comparesPrevious: true });
  const cycle = await createCycle(tx, coord, {
    code: "TEST-P05",
    name: "Chu kỳ TEST-P05",
    periodType: "semester",
    startsOn: today,
    endsOn: addDaysISO(today, 120),
    feedbackWindowDays: 5,
    unitIds: [await unitId(tx, "K-DIEN"), await unitId(tx, "K-NHIET")],
  });
  const sets: Record<string, string> = { [await areaTypeId(tx, "WORKSHOP")]: ws.id };
  for (const t of ["OFFICE", "LAB_CHEM"]) {
    const cs = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, t), versionLabel: `P05-${t}` });
    await createCriterion(tx, coord, cs.id, { ...base, code: "S11", content: "Gọn gàng" });
    sets[await areaTypeId(tx, t)] = cs.id;
  }
  await setCycleCriteriaSets(tx, coord, cycle.id, sets);
  await openCycle(tx, coord, cycle.id);
  const area = await areaByCode(tx, "K-DIEN-XUONG");
  const dien = await unitId(tx, "K-DIEN");
  return { coord, coord2, focal, head, auditor, cycle, area, dien };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function itemsOf(tx: DbOrTx, assessmentId: string) {
  const rows = await tx
    .select({ id: assessmentItems.id, code: criteria.code, score: assessmentItems.score, flag: assessmentItems.largeGapFlag })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId));
  return (c: string) => rows.find((r) => r.code === c)!;
}

/** Tự đánh giá XUONG: S11 = 4, S21 = 4, nộp và (tùy chọn) Ban Điều phối duyệt. */
async function selfDone(tx: DbOrTx, s: Setup, approveBy?: Setup["coord"]) {
  const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
  const by = await itemsOf(tx, id);
  await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 4 });
  await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 4 });
  await confirmSelfAssessment(tx, s.head, id);
  await submitSelfAssessment(tx, s.focal, id);
  if (approveBy) await reviewSelfAssessment(tx, approveBy, id, { decision: "approve" });
  return id;
}

async function round(tx: DbOrTx, s: Setup, assessorId: string, type: "periodic" | "surprise" = "periodic") {
  const r = await createInspectionRound(tx, s.coord, {
    cycleId: s.cycle.id,
    type,
    name: "Đợt thử",
    plannedOn: today,
    assignments: [{ unitId: s.dien, assessorId }],
  });
  const [row] = await tx
    .select({ id: assessments.id })
    .from(assessments)
    .where(and(eq(assessments.inspectionRoundId, r.id), eq(assessments.areaId, s.area.id)));
  return row!.id;
}

/** Chấm kiểm tra XUONG: S11 = 4, S21 = 2 có ảnh và nhận xét. */
async function scoreInspection(tx: DbOrTx, s: Setup, id: string) {
  const by = await itemsOf(tx, id);
  await saveInspectionItem(tx, s.auditor, by("S11").id, { score: 4 });
  await saveInspectionItem(tx, s.auditor, by("S21").id, { score: 2, note: "Dụng cụ để lẫn trên bàn máy" });
  const { mediaId } = await addInspectionPhoto(tx, s.auditor, by("S21").id, await photo());
  return Object.assign(by, { mediaId });
}

describe("Phiếu kiểm tra tách riêng (BR-13)", () => {
  it("chấm kiểm tra không đổi phiếu tự đánh giá; trạng thái not_started → in_progress → published → has_feedback", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const selfId = await selfDone(tx, s, s.coord2);
      const id = await round(tx, s, s.auditor.id);
      const a0 = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a0).toMatchObject({ kind: "inspection", status: "not_started", inspectionType: "periodic", assessorId: s.auditor.id });
      // Người được giao nhận thông báo.
      const n = await tx.select().from(notifications).where(eq(notifications.userId, s.auditor.id));
      expect(n.some((x) => x.type === "inspection_assigned")).toBe(true);

      await scoreInspection(tx, s, id);
      expect((await tx.query.assessments.findFirst({ where: eq(assessments.id, id) }))?.status).toBe("in_progress");
      const selfItems = await itemsOf(tx, selfId);
      expect(selfItems("S21").score).toBe(4);

      const r = await publishInspection(tx, s.auditor, id);
      expect(r.score).toBeLessThan(100);
      const self = await tx.query.assessments.findFirst({ where: eq(assessments.id, selfId) });
      expect(self?.status).toBe("approved");
      await submitInspectionFeedback(tx, s.focal, id, { content: "Đơn vị đã sắp xếp lại dụng cụ ngay sau buổi kiểm tra." });
      const a = await tx.query.assessments.findFirst({ where: eq(assessments.id, id) });
      expect(a?.status).toBe("has_feedback");
      expect(a?.score).toBe(r.score);
    });
  });

  it("công bố bị chặn khi điểm thấp thiếu nhận xét hoặc ảnh; phiếu đã công bố bị khóa ở mức DB", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await round(tx, s, s.auditor.id);
      const by = await itemsOf(tx, id);
      await saveInspectionItem(tx, s.auditor, by("S11").id, { score: 4 });
      await saveInspectionItem(tx, s.auditor, by("S21").id, { score: 1 });
      const err = await publishInspection(tx, s.auditor, id).catch((e) => e);
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError & { issues: string[] }).issues.join(" ")).toMatch(/nhận xét/);
      await saveInspectionItem(tx, s.auditor, by("S21").id, {
        note: "Máy hỏng chưa treo biển",
        rootCause: "Chưa phân công người kiểm tra máy",
        proposedAction: "Treo biển và báo sửa trong tuần",
      });
      await addInspectionPhoto(tx, s.auditor, by("S21").id, await photo());
      await publishInspection(tx, s.auditor, id);
      await expect(saveInspectionItem(tx, s.auditor, by("S11").id, { score: 3 })).rejects.toBeInstanceOf(ValidationError);
      await expect(
        tx.transaction((sp) => sp.update(assessmentItems).set({ note: "sửa lén" }).where(eq(assessmentItems.id, by("S11").id))),
      ).rejects.toThrow();
    });
  });

  it("ảnh phiếu kiểm tra: người chấm xem được; đơn vị chỉ xem sau khi công bố", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await round(tx, s, s.auditor.id);
      const { mediaId } = await scoreInspection(tx, s, id);
      const m = (await tx.query.media.findFirst({ where: eq(media.id, mediaId) }))!;
      const stranger = await makeActor(tx, ["auditor"], "K-NHIET");
      expect(await canViewMedia(s.auditor, m, tx)).toBe(true);
      expect(await canViewMedia(stranger, m, tx)).toBe(false);
      expect(await canViewMedia(s.focal, m, tx)).toBe(false);
      await publishInspection(tx, s.auditor, id);
      expect(await canViewMedia(s.focal, m, tx)).toBe(true);
    });
  });

  it("chỉ người được giao mới chấm; đơn vị chỉ xem sau khi công bố", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const other = await makeActor(tx, ["auditor"], "P-HC");
      await certify(tx, other.id);
      const id = await round(tx, s, s.auditor.id);
      const by = await itemsOf(tx, id);
      await expect(saveInspectionItem(tx, other, by("S11").id, { score: 4 })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(loadInspection(tx, s.focal, id)).rejects.toBeInstanceOf(ForbiddenError);
      await scoreInspection(tx, s, id);
      await publishInspection(tx, s.auditor, id);
      const d = await loadInspection(tx, s.focal, id);
      expect(d.can.feedback).toBe(true);
      expect(d.can.edit).toBe(false);
    });
  });
});

describe("Người chấm đủ điều kiện (BR-24, BR-23, docs/05 mục 3)", () => {
  it("BR-24 kiểm tra viên chưa có chứng nhận không được giao chấm", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const raw = await makeActor(tx, ["auditor"], "P-HC");
      await expect(round(tx, s, raw.id)).rejects.toThrow(/Kiểm tra viên nội bộ/);
    });
  });

  it("tài khoản quản trị không được chấm dù có vai trò điều phối", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const both = await makeActor(tx, ["admin", "coordinator"], "P-QTDT");
      await expect(round(tx, s, both.id)).rejects.toThrow(/quản trị/);
    });
  });

  it("người đang phụ trách khu vực không được chấm khu vực đó", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const a2 = await makeActor(tx, ["auditor"], "P-HC");
      await certify(tx, a2.id);
      await tx.insert(areaAssignments).values({ areaId: s.area.id, userId: a2.id, effectiveFrom: addDaysISO(today, -10), assignedBy: s.coord.id });
      await expect(round(tx, s, a2.id)).rejects.toThrow(/phụ trách khu vực/);
    });
  });

  it("BR-23 người đã duyệt tự đánh giá khu vực X kỳ K không được chấm kiểm tra X kỳ K", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await selfDone(tx, s, s.coord);
      await expect(round(tx, s, s.coord.id)).rejects.toThrow(/tách quyền/);
      // Người điều phối khác vẫn được giao.
      await expect(round(tx, s, s.coord2.id)).resolves.toBeTruthy();
    });
  });

  it("BR-23 người đã được giao chấm X không duyệt phiếu tự đánh giá X cùng kỳ", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await round(tx, s, s.coord.id);
      const selfId = await selfDone(tx, s);
      await expect(reviewSelfAssessment(tx, s.coord, selfId, { decision: "approve" })).rejects.toThrow(
        "Bạn đã chấm khu vực này trong kỳ, không thể duyệt phiếu tự đánh giá để bảo đảm tách quyền.",
      );
      const d = await loadSelfAssessment(tx, s.coord, selfId);
      expect(d.can.review).toBe(false);
      expect(d.reviewBlocked).toMatch(/tách quyền/);
    });
  });

  it("BR-16 kiểm tra chéo: không cho đơn vị tự chấm mình", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const own = await makeActor(tx, ["auditor"], "K-DIEN");
      await certify(tx, own.id);
      const input = { cycleId: s.cycle.id, name: "Chéo thử", plannedOn: today, pairs: [{ inspectedUnitId: s.dien, inspectorUserId: own.id }] };
      await expect(createCrossRound(tx, s.coord, input)).rejects.toBeInstanceOf(ValidationError);
      const nhiet = await makeActor(tx, ["auditor"], "K-NHIET");
      await certify(tx, nhiet.id);
      const r = await createCrossRound(tx, s.coord, { ...input, pairs: [{ inspectedUnitId: s.dien, inspectorUserId: nhiet.id }] });
      expect(r.assessments).toBeGreaterThan(0);
    });
  });
});

describe("Chênh lệch (BR-14) và ý kiến phản hồi (BR-15)", () => {
  it("BR-14 gắn cờ tiêu chí lệch ≥ large_gap_item; màn chênh lệch hiện khu vực lệch ≥ large_gap_total", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await selfDone(tx, s, s.coord2);
      const id = await round(tx, s, s.auditor.id);
      await scoreInspection(tx, s, id);
      const r = await publishInspection(tx, s.auditor, id);
      expect(r.flagged).toBe(1);
      const by = await itemsOf(tx, id);
      expect(by("S21").flag).toBe(true);
      expect(by("S11").flag).toBe(false);
      const g = await gapReport(tx, s.coord, { cycleId: s.cycle.id });
      const row = g.rows.find((x) => x.id === id);
      expect(row?.delta).toBeGreaterThanOrEqual(10);
      expect(row?.flagged).toBe(1);
      await expect(gapReport(tx, s.focal, { cycleId: s.cycle.id })).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  it("BR-15 quá hạn không gửi được ý kiến; đơn vị khác không gửi được", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await round(tx, s, s.auditor.id);
      await scoreInspection(tx, s, id);
      await publishInspection(tx, s.auditor, id);
      const late = addDaysISO(today, 6);
      await expect(submitInspectionFeedback(tx, s.focal, id, { content: "Gửi muộn quá hạn" }, late)).rejects.toThrow(/hết hạn/);
      const nhietFocal = await makeActor(tx, ["unit_focal"], "K-NHIET");
      await expect(submitInspectionFeedback(tx, nhietFocal, id, { content: "Không phải đơn vị mình" })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(
        submitInspectionFeedback(tx, s.focal, id, { content: "Gửi đúng hạn cuối" }, addDaysISO(today, 5)),
      ).resolves.toBeTruthy();
    });
  });
});
