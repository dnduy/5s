import sharp from "sharp";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import {
  alertRecipients,
  alerts,
  areaAssignments,
  assessmentItems,
  assessments,
  correctiveActionMedia,
  correctiveActionUpdates,
  correctiveActions,
  criteria,
  media,
  notifications,
  user,
} from "@/server/db/schema";
import { canViewMedia } from "@/server/authz/media-access";
import { createCriteriaSet, createCriterion } from "@/server/services/criteria";
import { createCycle, openCycle, setCycleCriteriaSets } from "@/server/services/cycles";
import { addInspectionPhoto, createInspectionRound, publishInspection, saveInspectionItem } from "@/server/services/inspections";
import { addItemPhoto, confirmSelfAssessment, createSelfAssessment, reviewSelfAssessment, saveAssessmentItem, submitSelfAssessment } from "@/server/services/self-assessments";
import {
  addAfterPhoto,
  approveDue,
  assignVerifier,
  listCorrective,
  loadCorrective,
  requestRework,
  submitForVerification,
  updateProgress,
  verifyAndClose,
} from "@/server/services/corrective";
import { listAlerts, markAlertRead, setEmailEnabled } from "@/server/services/alerts";
import { runAlertSweep } from "@/server/jobs/alert-sweep";
import { buildWeeklyReport } from "@/server/jobs/weekly-report";
import { dispatchPendingEmails, type EmailMessage } from "@/server/notify/email";
import { areaByCode, areaTypeId, inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();
const base = { maxScore: 4, weight: 1 };
const photo = () => sharp({ create: { width: 32, height: 24, channels: 3, background: "#7a8" } }).jpeg().toBuffer();

async function certify(tx: DbOrTx, id: string) {
  await tx.update(user).set({ auditorCertifiedAt: new Date() }).where(eq(user.id, id));
}

async function setup(tx: DbOrTx) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối A");
  const coord2 = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối B");
  const focal = await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối Điện");
  const head = await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng khoa Điện");
  const owner = await makeActor(tx, ["member"], "K-DIEN", "Người phụ trách xưởng");
  const auditor = await makeActor(tx, ["auditor"], "P-DT", "Kiểm tra viên Đào tạo");
  const verifier = await makeActor(tx, ["auditor"], "P-HC", "Kiểm tra viên Hành chính");
  await certify(tx, auditor.id);
  await certify(tx, verifier.id);
  const ws = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, "WORKSHOP"), versionLabel: "P06-WS" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S11", content: "Lối thoát hiểm thông thoáng", defaultSeverity: "safety" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S21", content: "Dụng cụ đúng vị trí", defaultSeverity: "housekeeping" });
  await createCriterion(tx, coord, ws.id, { ...base, code: "S31", content: "Máy được bảo trì", defaultSeverity: "procurement" });
  const cycle = await createCycle(tx, coord, {
    code: "TEST-P06",
    name: "Chu kỳ TEST-P06",
    periodType: "semester",
    startsOn: today,
    endsOn: addDaysISO(today, 120),
    feedbackWindowDays: 5,
    unitIds: [await unitId(tx, "K-DIEN")],
  });
  const sets: Record<string, string> = { [await areaTypeId(tx, "WORKSHOP")]: ws.id };
  for (const t of ["OFFICE", "LAB_CHEM"]) {
    const cs = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, t), versionLabel: `P06-${t}` });
    await createCriterion(tx, coord, cs.id, { ...base, code: "S11", content: "Gọn gàng", defaultSeverity: "housekeeping" });
    sets[await areaTypeId(tx, t)] = cs.id;
  }
  await setCycleCriteriaSets(tx, coord, cycle.id, sets);
  await openCycle(tx, coord, cycle.id);
  const area = await areaByCode(tx, "K-DIEN-XUONG");
  await tx.insert(areaAssignments).values({ areaId: area.id, userId: owner.id, effectiveFrom: addDaysISO(today, -30), assignedBy: coord.id });
  const dien = await unitId(tx, "K-DIEN");
  return { coord, coord2, focal, head, owner, auditor, verifier, cycle, area, dien };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function itemsOf(tx: DbOrTx, assessmentId: string) {
  const rows = await tx
    .select({ id: assessmentItems.id, code: criteria.code })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId));
  return (c: string) => rows.find((r) => r.code === c)!;
}

async function round(tx: DbOrTx, s: Setup, assessorId: string, type: "periodic" | "surprise" = "periodic") {
  const r = await createInspectionRound(tx, s.coord, {
    cycleId: s.cycle.id,
    type,
    name: "Đợt P06",
    plannedOn: today,
    assignments: [{ unitId: s.dien, assessorId }],
  });
  const [row] = await tx
    .select({ id: assessments.id })
    .from(assessments)
    .where(and(eq(assessments.inspectionRoundId, r.id), eq(assessments.areaId, s.area.id)));
  return row!.id;
}

const low = { note: "Chưa đạt", rootCause: "Chưa phân công", proposedAction: "Phân công người kiểm tra hằng ngày" };

/** Kiểm tra XUONG rồi công bố. scores: điểm từng tiêu chí; tiêu chí từ 2 điểm trở xuống có ảnh và nhận xét. */
async function inspect(tx: DbOrTx, s: Setup, scores: Record<string, number>, severity: Record<string, "safety" | "housekeeping" | "procurement"> = {}, type: "periodic" | "surprise" = "periodic") {
  const id = await round(tx, s, s.auditor.id, type);
  const by = await itemsOf(tx, id);
  for (const [code, score] of Object.entries(scores)) {
    await saveInspectionItem(tx, s.auditor, by(code).id, { score, ...(score <= 2 ? low : {}), ...(severity[code] ? { severity: severity[code] } : {}) });
    if (score <= 2) await addInspectionPhoto(tx, s.auditor, by(code).id, await photo());
  }
  await publishInspection(tx, s.auditor, id);
  return id;
}

async function caFor(tx: DbOrTx, s: Setup, code: string) {
  const [r] = await tx
    .select({ ca: correctiveActions })
    .from(correctiveActions)
    .innerJoin(criteria, eq(criteria.id, correctiveActions.criterionId))
    .where(and(eq(correctiveActions.areaId, s.area.id), eq(criteria.code, code)));
  return r?.ca;
}

describe("BR-18 sinh việc khắc phục", () => {
  it("chỉ tiêu chí 1 điểm sinh việc; mã KP, hạn theo mức độ, ảnh trước được chép sang; không trùng khi lặp lại", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await inspect(tx, s, { S11: 3, S21: 1, S31: 2 });
      const all = await tx.select().from(correctiveActions).where(eq(correctiveActions.areaId, s.area.id));
      expect(all).toHaveLength(1);
      const ca = all[0]!;
      expect(ca.code).toMatch(/^KP-TEST-P06-\d{6}$/);
      expect(ca).toMatchObject({ status: "new", severity: "housekeeping", dueOn: addDaysISO(today, 7), responsibleUserId: s.owner.id });
      const before = await tx.select().from(correctiveActionMedia).where(eq(correctiveActionMedia.correctiveActionId, ca.id));
      expect(before.map((m) => m.kind)).toEqual(["before"]);
      const n = await tx.select().from(notifications).where(eq(notifications.userId, s.focal.id));
      expect(n.some((x) => x.type.startsWith("corrective"))).toBe(true);

      // Kiểm tra đột xuất cùng kỳ lại chấm 1 điểm: không tạo việc mới, ghi "lặp lại".
      await inspect(tx, s, { S11: 3, S21: 1, S31: 3 }, {}, "surprise");
      const again = await tx.select().from(correctiveActions).where(eq(correctiveActions.areaId, s.area.id));
      expect(again).toHaveLength(1);
      const ups = await tx.select().from(correctiveActionUpdates).where(eq(correctiveActionUpdates.correctiveActionId, ca.id));
      expect(ups.map((u) => u.type)).toContain("recurred");
    });
  });

  it("việc cũng sinh khi Ban Điều phối duyệt tự đánh giá có tiêu chí 1 điểm", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const by = await itemsOf(tx, id);
      await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 4 });
      await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 1, ...low });
      await addItemPhoto(tx, s.focal, by("S21").id, await photo());
      await saveAssessmentItem(tx, s.focal, by("S31").id, { score: 4 });
      await confirmSelfAssessment(tx, s.head, id);
      await submitSelfAssessment(tx, s.focal, id);
      expect(await caFor(tx, s, "S21")).toBeUndefined();
      await reviewSelfAssessment(tx, s.coord, id, { decision: "approve" });
      expect((await caFor(tx, s, "S21"))?.status).toBe("new");
    });
  });
});

describe("BR-19/BR-20 mức độ và hạn xử lý", () => {
  it("người chấm đổi mức độ sang an toàn thì hạn 3 ngày; mua sắm chờ Ban Điều phối duyệt hạn", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await inspect(tx, s, { S11: 4, S21: 1, S31: 1 }, { S21: "safety" });
      const safety = (await caFor(tx, s, "S21"))!;
      expect(safety).toMatchObject({ severity: "safety", dueOn: addDaysISO(today, 3) });
      const proc = (await caFor(tx, s, "S31"))!;
      expect(proc.dueOn).toBeNull();
      await expect(approveDue(tx, s.focal, proc.id, { dueOn: addDaysISO(today, 30) })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(approveDue(tx, s.coord, proc.id, { dueOn: addDaysISO(today, -1) })).rejects.toBeInstanceOf(ValidationError);
      await approveDue(tx, s.coord, proc.id, { dueOn: addDaysISO(today, 30) });
      expect((await caFor(tx, s, "S31"))?.dueOn).toBe(addDaysISO(today, 30));
      const v = await listCorrective(tx, s.coord, { view: "due_pending" });
      expect(v.rows).toHaveLength(0);
    });
  });
});

describe("BR-21/BR-22/BR-23/BR-36 phúc tra và đóng việc", () => {
  it("đơn vị cập nhật, gửi xác nhận cần ảnh sau; người trong đơn vị không đóng được; Ban Điều phối đóng với ngày thực tế", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await inspect(tx, s, { S11: 4, S21: 1, S31: 4 });
      const ca = (await caFor(tx, s, "S21"))!;
      await updateProgress(tx, s.focal, ca.id, { content: "Đã mua giá treo dụng cụ" });
      expect((await caFor(tx, s, "S21"))?.status).toBe("in_progress");
      const noPhoto = await submitForVerification(tx, s.focal, ca.id, { reportedCompletedOn: today }).catch((e) => e);
      expect(noPhoto).toBeInstanceOf(ValidationError);
      expect(String(noPhoto.message)).toMatch(/ảnh sau/);
      await addAfterPhoto(tx, s.focal, ca.id, await photo());
      await submitForVerification(tx, s.focal, ca.id, { reportedCompletedOn: today });
      expect((await caFor(tx, s, "S21"))?.status).toBe("pending_verification");

      // Đơn vị (kể cả người có vai trò kiểm tra viên thuộc đơn vị) không đóng được.
      await expect(verifyAndClose(tx, s.focal, ca.id, { actualCompletedOn: today })).rejects.toBeInstanceOf(ForbiddenError);
      const insider = await makeActor(tx, ["auditor", "coordinator"], "K-DIEN", "Điều phối thuộc khoa Điện");
      await expect(verifyAndClose(tx, insider, ca.id, { actualCompletedOn: today })).rejects.toThrow(/đơn vị thực hiện/);
      // Lớp DB: trigger chặn người thuộc đơn vị đóng việc.
      await expect(
        tx.transaction((sp) =>
          sp
            .update(correctiveActions)
            .set({ status: "closed", closedBy: s.focal.id, closedAt: new Date(), actualCompletedOn: today })
            .where(eq(correctiveActions.id, ca.id)),
        ),
      ).rejects.toThrow();
      // Người chấm kiểm tra khu vực này kỳ này không phúc tra (BR-23).
      await expect(verifyAndClose(tx, s.auditor, ca.id, { actualCompletedOn: today })).rejects.toThrow();

      await expect(verifyAndClose(tx, s.coord, ca.id, { actualCompletedOn: addDaysISO(today, 1) })).rejects.toBeInstanceOf(ValidationError);
      await verifyAndClose(tx, s.coord, ca.id, { actualCompletedOn: today, content: "Đạt" });
      const closed = (await caFor(tx, s, "S21"))!;
      expect(closed).toMatchObject({ status: "closed", closedBy: s.coord.id, actualCompletedOn: today });
      // Đã đóng thì không mở lại.
      await expect(
        tx.transaction((sp) => sp.update(correctiveActions).set({ status: "in_progress" }).where(eq(correctiveActions.id, ca.id))),
      ).rejects.toThrow();
    });
  });

  it("yêu cầu làm lại phải có phần chưa đạt và hạn mới; kiểm tra viên được giao phúc tra được", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await inspect(tx, s, { S11: 4, S21: 1, S31: 4 });
      const ca = (await caFor(tx, s, "S21"))!;
      await addAfterPhoto(tx, s.focal, ca.id, await photo());
      await submitForVerification(tx, s.focal, ca.id, { reportedCompletedOn: today });
      await expect(requestRework(tx, s.coord, ca.id, { content: "", newDueOn: addDaysISO(today, 5) })).rejects.toThrow(/phần chưa đạt/);
      await requestRework(tx, s.coord, ca.id, { content: "Còn 2 dụng cụ để sai chỗ", newDueOn: addDaysISO(today, 5) });
      expect(await caFor(tx, s, "S21")).toMatchObject({ status: "rework", returnCount: 1, dueOn: addDaysISO(today, 5) });

      // Ban Điều phối giao kiểm tra viên ngoài đơn vị; người chấm kỳ này thì không giao được.
      await expect(assignVerifier(tx, s.coord, ca.id, { verifierId: s.auditor.id })).rejects.toBeInstanceOf(ValidationError);
      await assignVerifier(tx, s.coord, ca.id, { verifierId: s.verifier.id });
      const d = await loadCorrective(tx, s.verifier, ca.id);
      expect(d.can.verify).toBe(false);
      await submitForVerification(tx, s.focal, ca.id, { reportedCompletedOn: today });
      const other = await makeActor(tx, ["auditor"], "P-HC");
      await certify(tx, other.id);
      await expect(verifyAndClose(tx, other, ca.id, { actualCompletedOn: today })).rejects.toThrow();
      expect((await loadCorrective(tx, s.verifier, ca.id)).can.verify).toBe(true);
      await verifyAndClose(tx, s.verifier, ca.id, { actualCompletedOn: today });
      expect((await caFor(tx, s, "S21"))?.closedBy).toBe(s.verifier.id);
    });
  });

  it("người đã duyệt tự đánh giá khu vực kỳ này không đóng việc khắc phục (BR-23)", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      const id = await createSelfAssessment(tx, s.focal, s.cycle.id, s.area.id);
      const by = await itemsOf(tx, id);
      await saveAssessmentItem(tx, s.focal, by("S11").id, { score: 4 });
      await saveAssessmentItem(tx, s.focal, by("S21").id, { score: 1, ...low });
      await addItemPhoto(tx, s.focal, by("S21").id, await photo());
      await saveAssessmentItem(tx, s.focal, by("S31").id, { score: 4 });
      await confirmSelfAssessment(tx, s.head, id);
      await submitSelfAssessment(tx, s.focal, id);
      await reviewSelfAssessment(tx, s.coord2, id, { decision: "approve" });
      const ca = (await caFor(tx, s, "S21"))!;
      await addAfterPhoto(tx, s.focal, ca.id, await photo());
      await submitForVerification(tx, s.focal, ca.id, { reportedCompletedOn: today });
      expect((await loadCorrective(tx, s.coord2, ca.id)).verifyBlocked).toBeTruthy();
      await expect(verifyAndClose(tx, s.coord2, ca.id, { actualCompletedOn: today })).rejects.toThrow();
      await verifyAndClose(tx, s.coord, ca.id, { actualCompletedOn: today });
    });
  });
});

describe("BR-27..BR-30 cảnh báo", () => {
  it("quét theo ngày mô phỏng: nhắc, cảnh báo, leo thang đúng người nhận; quét lại không trùng; đóng việc thì cảnh báo được xử lý", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await inspect(tx, s, { S11: 4, S21: 1, S31: 4 });
      const ca = (await caFor(tx, s, "S21"))!;
      const due = ca.dueOn!;
      const ofLevel = async (level: "remind" | "warning" | "escalated") => {
        const rows = await tx
          .select({ id: alerts.id, userId: alertRecipients.userId })
          .from(alerts)
          .innerJoin(alertRecipients, eq(alertRecipients.alertId, alerts.id))
          .where(and(eq(alerts.subjectId, ca.id), eq(alerts.type, "overdue_corrective"), eq(alerts.level, level)));
        return { ids: new Set(rows.map((r) => r.id)), users: new Set(rows.map((r) => r.userId)) };
      };

      await runAlertSweep(addDaysISO(due, -5), { conn: tx });
      expect((await ofLevel("remind")).ids.size).toBe(0);

      await runAlertSweep(addDaysISO(due, -3), { conn: tx });
      const remind = await ofLevel("remind");
      expect(remind.ids.size).toBe(1);
      expect([...remind.users]).toEqual([s.focal.id]);

      await runAlertSweep(due, { conn: tx });
      const warn = await ofLevel("warning");
      expect(warn.users).toEqual(new Set([s.focal.id, s.owner.id]));
      expect(warn.users.has(s.head.id)).toBe(false);

      await runAlertSweep(addDaysISO(due, 3), { conn: tx });
      await runAlertSweep(addDaysISO(due, 3), { conn: tx });
      const esc = await ofLevel("escalated");
      expect(esc.ids.size).toBe(1);
      expect(esc.users.has(s.head.id)).toBe(true);
      expect(esc.users.has(s.coord.id)).toBe(true);

      await runAlertSweep(addDaysISO(due, 7), { conn: tx });
      expect((await ofLevel("escalated")).ids.size).toBe(2);
      const weekly = await buildWeeklyReport(addDaysISO(due, 7), tx);
      expect(weekly.overdueCount).toBeGreaterThanOrEqual(1);
      expect(weekly.body).toContain(ca.code);

      // BR-28: đánh dấu đã đọc chỉ cho người nhận.
      const [first] = [...esc.ids];
      await expect(markAlertRead(tx, s.verifier, first!)).rejects.toThrow();
      await markAlertRead(tx, s.head, first!);
      const mine = await listAlerts(tx, s.head, { view: "unread" });
      expect(mine.rows.some((r) => r.id === first)).toBe(false);

      // Gửi xác nhận thì cảnh báo quá hạn được xử lý.
      await addAfterPhoto(tx, s.focal, ca.id, await photo());
      await submitForVerification(tx, s.focal, ca.id, { reportedCompletedOn: today });
      const open = await tx.select().from(alerts).where(and(eq(alerts.subjectId, ca.id), eq(alerts.status, "open")));
      expect(open).toHaveLength(0);
    });
  });

  it("BR-29.5 tiêu chí an toàn bị 1 điểm báo ngay; email đi theo cấu hình người nhận", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await setEmailEnabled(tx, s.head, false);
      await inspect(tx, s, { S11: 1, S21: 4, S31: 4 });
      const safety = await tx.select().from(alerts).where(and(eq(alerts.type, "safety_fail"), eq(alerts.areaId, s.area.id)));
      expect(safety).toHaveLength(1);
      expect(safety[0]!.level).toBe("warning");
      const rec = await tx.select().from(alertRecipients).where(eq(alertRecipients.alertId, safety[0]!.id));
      expect(rec.map((r) => r.userId)).toEqual(expect.arrayContaining([s.focal.id, s.head.id, s.coord.id]));

      const sent: EmailMessage[] = [];
      await dispatchPendingEmails({ conn: tx, force: true, sender: async (m) => void sent.push(m) });
      const focalMail = await tx.query.user.findFirst({ where: eq(user.id, s.focal.id) });
      const headMail = await tx.query.user.findFirst({ where: eq(user.id, s.head.id) });
      expect(sent.some((m) => m.to === focalMail!.email)).toBe(true);
      expect(sent.some((m) => m.to === headMail!.email)).toBe(false);
      const again: EmailMessage[] = [];
      await dispatchPendingEmails({ conn: tx, force: true, sender: async (m) => void again.push(m) });
      expect(again.filter((m) => m.to === focalMail!.email)).toHaveLength(0);
    });
  });
});

describe("Ảnh của việc khắc phục", () => {
  it("người phúc tra được giao xem ảnh trước/sau của việc đó; kiểm tra viên khác thì không", async () => {
    await inRollback(async (tx) => {
      const s = await setup(tx);
      await inspect(tx, s, { S11: 4, S21: 1, S31: 4 });
      const ca = (await caFor(tx, s, "S21"))!;
      const { mediaId } = await addAfterPhoto(tx, s.focal, ca.id, await photo());
      const m = (await tx.query.media.findFirst({ where: eq(media.id, mediaId) }))!;
      expect(await canViewMedia(s.focal, m, tx)).toBe(true);
      expect(await canViewMedia(s.verifier, m, tx)).toBe(false);
      await assignVerifier(tx, s.coord, ca.id, { verifierId: s.verifier.id });
      expect(await canViewMedia(s.verifier, m, tx)).toBe(true);
    });
  });
});
