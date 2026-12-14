import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { alerts, courses, enrollments, notifications, quizOptions, quizQuestions, quizzes, user } from "@/server/db/schema";
import { runAlertSweep } from "@/server/jobs/alert-sweep";
import { COURSE_SKELETON, seedCourseSkeleton } from "@/server/seed/training";
import { createCriteriaSet, createCriterion } from "@/server/services/criteria";
import { createCycle, openCycle, setCycleCriteriaSets } from "@/server/services/cycles";
import { createInspectionRound, eligibleAssessors } from "@/server/services/inspections";
import {
  COURSE_CODES,
  addQuestion,
  assignCourse,
  createCourse,
  getCourseDetail,
  markOverdueEnrollments,
  quizScore,
  recordCompletion,
  scoringCertifiedIds,
  submitQuiz,
  trainingReport,
  updateCourse,
} from "@/server/services/training";
import { areaTypeId, inRollback, makeActor, unitId } from "./helpers";

const today = todayVN();

async function courseByCode(tx: DbOrTx, code: string) {
  const c = await tx.query.courses.findFirst({ where: eq(courses.code, code) });
  if (!c) throw new Error(`Không có khóa ${code}`);
  return c;
}

/** Thêm 2 câu hỏi cho khóa; trả về map câu hỏi → [đáp án đúng, đáp án sai]. */
async function twoQuestions(tx: DbOrTx, coord: Awaited<ReturnType<typeof makeActor>>, courseId: string) {
  await addQuestion(tx, coord, courseId, { prompt: "Câu thử thứ nhất?", options: "Sai một\n*Đúng một\nSai hai" });
  await addQuestion(tx, coord, courseId, { prompt: "Câu thử thứ hai?", options: "*Đúng hai\nSai ba" });
  const quiz = await tx.query.quizzes.findFirst({ where: eq(quizzes.courseId, courseId) });
  const qs = await tx.select().from(quizQuestions).where(eq(quizQuestions.quizId, quiz!.id));
  const out: Record<string, { right: string; wrong: string }> = {};
  for (const q of qs) {
    const opts = await tx.select().from(quizOptions).where(eq(quizOptions.questionId, q.id));
    out[q.id] = { right: opts.find((o) => o.isCorrect)!.id, wrong: opts.find((o) => !o.isCorrect)!.id };
  }
  return out;
}

const answersFrom = (m: Record<string, { right: string; wrong: string }>, pick: (i: number) => "right" | "wrong") =>
  Object.fromEntries(Object.entries(m).map(([q, o], i) => [q, o[pick(i)]]));

describe("Đào tạo nội bộ (P10, M9)", () => {
  it("seed 4 khóa khung chờ biên soạn, chạy lại không nhân đôi; khóa Kiểm tra viên là bắt buộc để chấm", async () => {
    await inRollback(async (tx) => {
      await seedCourseSkeleton(tx);
      for (const c of COURSE_SKELETON) {
        const row = await courseByCode(tx, c.code);
        expect(row.needsReview).toBe(true);
        expect(row.description).toContain("[CẦN BIÊN SOẠN]");
        expect(row.isRequiredForScoring).toBe(c.code === COURSE_CODES.auditor);
      }
      expect(COURSE_SKELETON).toHaveLength(4);
    });
  });

  it("quản lý khóa: chỉ Ban Điều phối; câu hỏi phải có đúng một đáp án đúng; đáp án đúng không lộ cho người học", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối ĐT");
      const member = await makeActor(tx, ["member"], "K-DIEN", "Thành viên ĐT");
      const input = { code: "THU-01", name: "Khóa thử", audience: "all_staff", deadlineDays: 14, passScore: 50, reviewed: "on" };
      await expect(createCourse(tx, member, input)).rejects.toThrow(ForbiddenError);
      const c = await createCourse(tx, coord, input);
      await expect(createCourse(tx, coord, input)).rejects.toThrow(ValidationError);
      await expect(addQuestion(tx, coord, c.id, { prompt: "Không có đáp án đúng?", options: "A\nB" })).rejects.toThrow();
      await expect(addQuestion(tx, coord, c.id, { prompt: "Hai đáp án đúng?", options: "*A\n*B" })).rejects.toThrow();
      await twoQuestions(tx, coord, c.id);
      const forLearner = await getCourseDetail(tx, member, c.id);
      expect(forLearner.questions).toHaveLength(2);
      expect(forLearner.questions.flatMap((q) => q.options).some((o) => "isCorrect" in o)).toBe(false);
      const forCoord = await getCourseDetail(tx, coord, c.id);
      expect(forCoord.questions.flatMap((q) => q.options).filter((o) => "isCorrect" in o && o.isCorrect)).toHaveLength(2);
      await updateCourse(tx, coord, c.id, { ...input, passScore: 80 });
      expect((await getCourseDetail(tx, coord, c.id)).passScore).toBe(80);
    });
  });

  it("giao khóa theo vai trò và đơn vị, có hạn; giao lại không đặt lại người đã hoàn thành; có thông báo", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối GK");
      const head = await makeActor(tx, ["unit_head"], "K-DIEN", "Trưởng khoa GK");
      const focal = await makeActor(tx, ["unit_focal"], "K-DIEN", "Đầu mối GK");
      const other = await makeActor(tx, ["unit_focal"], "K-NHIET", "Đầu mối Nhiệt GK");
      const course = await courseByCode(tx, COURSE_CODES.leads);
      await expect(assignCourse(tx, head, course.id, { roles: ["unit_focal"] })).rejects.toThrow(ForbiddenError);
      await expect(assignCourse(tx, coord, course.id, {}, today)).rejects.toThrow(ValidationError);
      await expect(assignCourse(tx, coord, course.id, { roles: ["unit_focal"], dueOn: addDaysISO(today, -1) }, today)).rejects.toThrow(
        ValidationError,
      );

      const r = await assignCourse(tx, coord, course.id, { roles: ["unit_head", "unit_focal"], unitId: await unitId(tx, "K-DIEN") }, today);
      expect(r.added).toBe(2);
      expect(r.dueOn).toBe(addDaysISO(today, course.deadlineDays));
      const mine = await tx.select().from(enrollments).where(eq(enrollments.courseId, course.id));
      expect(mine.map((e) => e.userId).sort()).toEqual([head.id, focal.id].sort());
      expect(mine.every((e) => e.status === "assigned")).toBe(true);
      expect(mine.map((e) => e.userId)).not.toContain(other.id);
      const n = await tx.select().from(notifications).where(and(eq(notifications.userId, focal.id), eq(notifications.type, "training_assigned")));
      expect(n).toHaveLength(1);

      await recordCompletion(tx, { courseCode: COURSE_CODES.leads, userId: focal.id, score: 90 });
      const again = await assignCourse(tx, coord, course.id, { roles: ["unit_focal"] }, today);
      expect(again.added).toBe(1); // chỉ đầu mối Khoa Nhiệt là người mới
      const f = await tx.query.enrollments.findFirst({ where: and(eq(enrollments.courseId, course.id), eq(enrollments.userId, focal.id)) });
      expect(f!.status).toBe("completed");
    });
  });

  it("làm bài: chưa đủ câu thì báo, không đạt thì làm lại, đạt thì hoàn thành; khóa chưa có câu hỏi thì không làm được", async () => {
    await inRollback(async (tx) => {
      expect(quizScore(3, 2)).toBe(67);
      expect(quizScore(0, 0)).toBe(0);
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối LB");
      const learner = await makeActor(tx, ["member"], "K-DIEN", "Người học LB");
      const empty = await courseByCode(tx, COURSE_CODES.leadership);
      await expect(submitQuiz(tx, learner, empty.id, {})).rejects.toThrow("chưa được biên soạn");

      const basic = await courseByCode(tx, COURSE_CODES.basic);
      const qs = await twoQuestions(tx, coord, basic.id);
      await expect(submitQuiz(tx, learner, basic.id, { [Object.keys(qs)[0]!]: Object.values(qs)[0]!.right })).rejects.toThrow("1 câu");

      const fail = await submitQuiz(tx, learner, basic.id, answersFrom(qs, (i) => (i === 0 ? "right" : "wrong")), today);
      expect(fail).toMatchObject({ score: 50, passed: false, passScore: 80 });
      expect(fail.enrollment.status).toBe("in_progress");
      expect(fail.enrollment.dueOn).toBe(addDaysISO(today, basic.deadlineDays));

      const pass = await submitQuiz(tx, learner, basic.id, answersFrom(qs, () => "right"), today);
      expect(pass).toMatchObject({ score: 100, passed: true, certified: false });
      expect(pass.enrollment.status).toBe("completed");
      expect(pass.enrollment.attempts).toBe(2);
      await expect(submitQuiz(tx, learner, basic.id, answersFrom(qs, () => "right"))).rejects.toThrow("đã hoàn thành");
    });
  });

  it("BR-24: kiểm tra viên được giao chấm dựa trên khóa Kiểm tra viên nội bộ, hoàn thành thì đồng bộ auditor_certified_at", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối BR24");
      const auditor = await makeActor(tx, ["auditor"], "P-DT", "Kiểm tra viên BR24");
      const ktv = await courseByCode(tx, COURSE_CODES.auditor);

      // Cờ cũ không còn đủ khi đã có khóa bắt buộc.
      await tx.update(user).set({ auditorCertifiedAt: new Date() }).where(eq(user.id, auditor.id));
      expect((await scoringCertifiedIds(tx, [auditor.id])).has(auditor.id)).toBe(false);
      await tx.update(user).set({ auditorCertifiedAt: null }).where(eq(user.id, auditor.id));
      expect((await eligibleAssessors(tx)).map((e) => e.id)).not.toContain(auditor.id);
      expect((await eligibleAssessors(tx)).map((e) => e.id)).toContain(coord.id);

      const ws = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, "WORKSHOP"), versionLabel: "P10-WS" });
      await createCriterion(tx, coord, ws.id, { maxScore: 4, weight: 1, defaultSeverity: "housekeeping", code: "S11", content: "Gọn gàng ngăn nắp" });
      const sets: Record<string, string> = { [await areaTypeId(tx, "WORKSHOP")]: ws.id };
      for (const t of ["OFFICE", "LAB_CHEM"]) {
        const cs = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, t), versionLabel: `P10-${t}` });
        await createCriterion(tx, coord, cs.id, { maxScore: 4, weight: 1, defaultSeverity: "housekeeping", code: "S11", content: "Gọn gàng ngăn nắp" });
        sets[await areaTypeId(tx, t)] = cs.id;
      }
      const cycle = await createCycle(tx, coord, {
        code: "TEST-P10",
        name: "Chu kỳ TEST-P10",
        periodType: "semester",
        startsOn: today,
        endsOn: addDaysISO(today, 120),
        feedbackWindowDays: 5,
        unitIds: [await unitId(tx, "K-DIEN")],
      });
      await setCycleCriteriaSets(tx, coord, cycle.id, sets);
      await openCycle(tx, coord, cycle.id);
      const dien = await unitId(tx, "K-DIEN");
      const schedule = (assessorId: string) =>
        createInspectionRound(tx, coord, { cycleId: cycle.id, type: "periodic", name: "Đợt thử P10", plannedOn: today, assignments: [{ unitId: dien, assessorId }] });
      await expect(schedule(auditor.id)).rejects.toThrow("chưa hoàn thành khóa Kiểm tra viên nội bộ");

      // Làm bài khóa Kiểm tra viên nội bộ và đạt.
      const qs = await twoQuestions(tx, coord, ktv.id);
      const res = await submitQuiz(tx, auditor, ktv.id, answersFrom(qs, () => "right"), today);
      expect(res.certified).toBe(true);
      const u = await tx.query.user.findFirst({ where: eq(user.id, auditor.id) });
      expect(u!.auditorCertifiedAt).not.toBeNull();
      expect((await eligibleAssessors(tx)).map((e) => e.id)).toContain(auditor.id);
      await expect(schedule(auditor.id)).resolves.toBeTruthy();

      // BR-29.6: Ban Điều phối được giao chấm nhưng chưa xong khóa 5S cơ bản → cảnh báo; kiểm tra viên đã xong khóa chấm nhưng thiếu khóa cơ bản cũng bị cảnh báo.
      await schedule(coord.id);
      await runAlertSweep(today, { conn: tx });
      const raised = await tx.select().from(alerts).where(eq(alerts.type, "untrained_scorer"));
      const msgs = raised.map((a) => a.message);
      expect(msgs.some((m) => m.startsWith("Điều phối BR24 chưa hoàn thành khóa 5S cơ bản nhưng"))).toBe(true);
      expect(msgs.some((m) => m.startsWith("Kiểm tra viên BR24 chưa hoàn thành khóa 5S cơ bản nhưng"))).toBe(true);
      // Ban Điều phối được miễn khóa Kiểm tra viên nội bộ.
      expect(msgs.some((m) => m.startsWith("Điều phối BR24") && m.includes("Kiểm tra viên nội bộ"))).toBe(false);
    });
  });

  it("quá hạn: job gắn overdue, cảnh báo người học và lãnh đạo đơn vị; hoàn thành thì đóng cảnh báo; báo cáo theo đơn vị", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT", "Điều phối QH");
      const head = await makeActor(tx, ["unit_head"], "K-NHIET", "Trưởng khoa QH");
      const learner = await makeActor(tx, ["member"], "K-NHIET", "Người học QH");
      const basic = await courseByCode(tx, COURSE_CODES.basic);
      const due = addDaysISO(today, 3);
      await assignCourse(tx, coord, basic.id, { roles: ["member"], unitId: await unitId(tx, "K-NHIET"), dueOn: due }, today);

      expect(await markOverdueEnrollments(tx, due)).toBe(0); // đúng hạn chưa phải quá hạn
      const runDate = addDaysISO(due, 2);
      await runAlertSweep(runDate, { conn: tx });
      const enr = await tx.query.enrollments.findFirst({ where: and(eq(enrollments.courseId, basic.id), eq(enrollments.userId, learner.id)) });
      expect(enr!.status).toBe("overdue");
      const [al] = await tx.select().from(alerts).where(and(eq(alerts.type, "training_overdue"), eq(alerts.subjectId, enr!.id)));
      expect(al).toBeTruthy();
      expect(al!.message).toContain("quá hạn 2 ngày");
      expect(al!.level).toBe("warning");
      const toHead = await tx.select().from(notifications).where(and(eq(notifications.userId, head.id), eq(notifications.type, "alert_training_overdue")));
      expect(toHead.length).toBeGreaterThan(0);
      await runAlertSweep(runDate, { conn: tx });
      expect(await tx.select().from(alerts).where(and(eq(alerts.type, "training_overdue"), eq(alerts.subjectId, enr!.id)))).toHaveLength(1);

      // Báo cáo: trưởng khoa thấy đơn vị mình, thành viên không xem được.
      const rep = await trainingReport(tx, head, { courseId: basic.id });
      expect(rep.scope).toBe("unit");
      expect(rep.rows.map((r) => r.userName)).toContain("Người học QH");
      expect(rep.summary[0]).toMatchObject({ overdue: 1, completed: 0 });
      await expect(trainingReport(tx, learner)).rejects.toThrow(ForbiddenError);

      // Làm bài đạt sau hạn: hoàn thành và cảnh báo được đóng.
      const qs = await twoQuestions(tx, coord, basic.id);
      const failLate = await submitQuiz(tx, learner, basic.id, answersFrom(qs, (i) => (i ? "wrong" : "right")), runDate);
      expect(failLate.enrollment.status).toBe("overdue");
      await submitQuiz(tx, learner, basic.id, answersFrom(qs, () => "right"), runDate);
      const [closed] = await tx.select().from(alerts).where(eq(alerts.id, al!.id));
      expect(closed!.status).toBe("resolved");
      const rep2 = await trainingReport(tx, coord, { courseId: basic.id, unitId: await unitId(tx, "K-NHIET") });
      expect(rep2.summary[0]).toMatchObject({ completed: 1, overdue: 0, avgScore: 100 });
    });
  });
});
