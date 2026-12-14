import { and, asc, count, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { addDaysISO, todayVN } from "@/lib/dates";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { COURSE_MATERIAL_TYPES, TRAINING_AUDIENCES, type TrainingAudience } from "@/lib/labels";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can, scopeOf } from "@/server/authz/authorize";
import type { DbOrTx } from "@/server/db";
import {
  courseMaterials,
  courses,
  enrollments,
  quizOptions,
  quizQuestions,
  quizzes,
  roles,
  units,
  user,
  userRoles,
} from "@/server/db/schema";
import { saveEvidence } from "@/server/media/evidence-storage";
import { notifyInApp } from "@/server/notify/notify";
import { resolveAlertsFor } from "@/server/services/alerts";
import type { RoleCode } from "@/lib/labels";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

/** Mã 4 khóa khung (prompts/P10). Mã là định danh ổn định, nội dung do Ban Điều phối biên soạn. */
export const COURSE_CODES = {
  basic: "5S-CO-BAN",
  leads: "5S-TRUONG-DV",
  auditor: "5S-KTV-NOI-BO",
  leadership: "5S-LANH-DAO",
} as const;

/** Vai trò gợi ý khi giao khóa theo đối tượng. */
export const AUDIENCE_ROLES: Record<TrainingAudience, RoleCode[]> = {
  all_staff: ["member", "unit_focal", "unit_head", "auditor", "coordinator"],
  unit_leads: ["unit_head", "unit_focal"],
  auditors: ["auditor"],
  leadership: ["leadership"],
};

const NOT_FOUND = "Không tìm thấy khóa học.";
const canManage = (a: ActorLike) => can(a, "training.manage");
const assertManage = (a: ActorLike) => assertCan(a, "training.manage", undefined, "Chỉ Ban Điều phối quản lý đào tạo.");

function assertUuid(id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(NOT_FOUND);
}

async function loadCourse(conn: DbOrTx, actor: ActorLike, id: string) {
  assertUuid(id);
  const c = await conn.query.courses.findFirst({ where: eq(courses.id, id) });
  if (!c || (!c.isActive && !canManage(actor))) throw new NotFoundError(NOT_FOUND);
  return c;
}

async function ensureQuiz(tx: DbOrTx, courseId: string) {
  const q = await tx.query.quizzes.findFirst({ where: eq(quizzes.courseId, courseId) });
  if (q) return q;
  const [row] = await tx.insert(quizzes).values({ courseId }).returning();
  return row!;
}

// ---------- Đọc ----------

/** Danh sách khóa kèm trạng thái của chính người xem. Người học không thấy khóa đã ngừng. */
export async function listCourses(conn: DbOrTx, actor: ActorLike) {
  const rows = await conn
    .select({
      id: courses.id,
      code: courses.code,
      name: courses.name,
      description: courses.description,
      audience: courses.audience,
      isRequiredForScoring: courses.isRequiredForScoring,
      deadlineDays: courses.deadlineDays,
      isActive: courses.isActive,
      needsReview: courses.needsReview,
      myStatus: enrollments.status,
      myScore: enrollments.score,
      myDueOn: enrollments.dueOn,
      questionCount: sql<number>`(select count(*)::int from ${quizQuestions} qq join ${quizzes} q on q.id = qq.quiz_id where q.course_id = ${courses.id})`,
      enrolled: sql<number>`(select count(*)::int from ${enrollments} e where e.course_id = ${courses.id})`,
      completed: sql<number>`(select count(*)::int from ${enrollments} e where e.course_id = ${courses.id} and e.status = 'completed')`,
    })
    .from(courses)
    .leftJoin(enrollments, and(eq(enrollments.courseId, courses.id), eq(enrollments.userId, actor.id)))
    .where(canManage(actor) ? undefined : eq(courses.isActive, true))
    .orderBy(asc(courses.sortOrder), asc(courses.name));
  return rows;
}

/** Chi tiết khóa: tài liệu, câu hỏi (đáp án đúng chỉ trả cho Ban Điều phối), lượt học của người xem. */
export async function getCourseDetail(conn: DbOrTx, actor: ActorLike, id: string) {
  const course = await loadCourse(conn, actor, id);
  const manage = canManage(actor);
  const materials = await conn
    .select()
    .from(courseMaterials)
    .where(eq(courseMaterials.courseId, id))
    .orderBy(asc(courseMaterials.sortOrder), asc(courseMaterials.createdAt));
  const quiz = await conn.query.quizzes.findFirst({ where: eq(quizzes.courseId, id) });
  const questions = quiz
    ? await conn.select().from(quizQuestions).where(eq(quizQuestions.quizId, quiz.id)).orderBy(asc(quizQuestions.sortOrder), asc(quizQuestions.createdAt))
    : [];
  const options = questions.length
    ? await conn
        .select()
        .from(quizOptions)
        .where(
          inArray(
            quizOptions.questionId,
            questions.map((q) => q.id),
          ),
        )
        .orderBy(asc(quizOptions.sortOrder))
    : [];
  const enrollment = await conn.query.enrollments.findFirst({
    where: and(eq(enrollments.courseId, id), eq(enrollments.userId, actor.id)),
  });
  return {
    course,
    materials: materials.map((m) => ({ ...m, mediaId: m.mediaId })),
    passScore: quiz?.passScore ?? 80,
    questions: questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: options
        .filter((o) => o.questionId === q.id)
        .map((o) => ({ id: o.id, label: o.label, ...(manage ? { isCorrect: o.isCorrect } : {}) })),
    })),
    enrollment: enrollment ?? null,
    canManage: manage,
  };
}

/** Các khóa được giao cho người xem. */
export async function myEnrollments(conn: DbOrTx, actor: ActorLike) {
  return conn
    .select({
      id: enrollments.id,
      courseId: courses.id,
      name: courses.name,
      status: enrollments.status,
      score: enrollments.score,
      dueOn: enrollments.dueOn,
      completedAt: enrollments.completedAt,
    })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(and(eq(enrollments.userId, actor.id), eq(courses.isActive, true)))
    .orderBy(asc(enrollments.dueOn));
}

// ---------- BR-24: chứng nhận chấm ----------

/**
 * Những người trong danh sách đã hoàn thành mọi khóa bắt buộc để chấm (BR-24).
 * Nếu chưa có khóa nào đánh dấu bắt buộc (dữ liệu cũ), dùng cờ auditor_certified_at để tương thích.
 */
export async function scoringCertifiedIds(conn: DbOrTx, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const required = await conn
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.isActive, true), eq(courses.isRequiredForScoring, true)));
  if (required.length === 0) {
    const rows = await conn
      .select({ id: user.id })
      .from(user)
      .where(and(inArray(user.id, userIds), sql`${user.auditorCertifiedAt} is not null`));
    return new Set(rows.map((r) => r.id));
  }
  const rows = await conn
    .select({ userId: enrollments.userId, n: count() })
    .from(enrollments)
    .where(
      and(
        inArray(enrollments.userId, userIds),
        eq(enrollments.status, "completed"),
        inArray(
          enrollments.courseId,
          required.map((r) => r.id),
        ),
      ),
    )
    .groupBy(enrollments.userId);
  return new Set(rows.filter((r) => r.n >= required.length).map((r) => r.userId));
}

/** Những người trong danh sách đã hoàn thành khóa 5S cơ bản (BR-29.6). Chưa có khóa này thì coi như đạt. */
export async function basicTrainedIds(conn: DbOrTx, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const basic = await conn.query.courses.findFirst({ where: and(eq(courses.code, COURSE_CODES.basic), eq(courses.isActive, true)) });
  if (!basic) return new Set(userIds);
  const rows = await conn
    .select({ userId: enrollments.userId })
    .from(enrollments)
    .where(and(eq(enrollments.courseId, basic.id), eq(enrollments.status, "completed"), inArray(enrollments.userId, userIds)));
  return new Set(rows.map((r) => r.userId));
}

/** Đồng bộ cờ auditor_certified_at khi người học đã xong mọi khóa bắt buộc để chấm. */
async function syncCertification(tx: DbOrTx, userId: string) {
  const ok = await scoringCertifiedIds(tx, [userId]);
  if (!ok.has(userId)) return false;
  await tx
    .update(user)
    .set({ auditorCertifiedAt: new Date() })
    .where(and(eq(user.id, userId), isNull(user.auditorCertifiedAt)));
  return true;
}

// ---------- Quản lý khóa ----------

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v ?? "");
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("1"), z.boolean()])
  .optional()
  .transform((v) => v === true || v === "on" || v === "true" || v === "1");

export const courseSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,40}$/, "Mã khóa gồm chữ in hoa, số và dấu gạch ngang (2 đến 40 ký tự)."),
  name: z.string().trim().min(3, "Tên khóa ít nhất 3 ký tự.").max(200),
  description: optText(5000),
  audience: z.enum(TRAINING_AUDIENCES, { message: "Chọn đối tượng." }),
  deadlineDays: z.coerce.number().int().min(1, "Hạn hoàn thành từ 1 ngày.").max(365, "Hạn hoàn thành tối đa 365 ngày."),
  passScore: z.coerce.number().int().min(1, "Điểm đạt từ 1 đến 100.").max(100, "Điểm đạt từ 1 đến 100."),
  isRequiredForScoring: checkbox,
  isActive: checkbox,
  reviewed: checkbox,
  sortOrder: z.coerce.number().int().min(0).max(999).optional().default(100),
});

export async function createCourse(tx: DbOrTx, actor: ActorLike, input: unknown) {
  assertManage(actor);
  const v = courseSchema.parse(input);
  const dup = await tx.query.courses.findFirst({ where: eq(courses.code, v.code) });
  if (dup) throw new ValidationError("Mã khóa đã tồn tại.");
  const [row] = await tx
    .insert(courses)
    .values({
      code: v.code,
      name: v.name,
      description: v.description,
      audience: v.audience,
      deadlineDays: v.deadlineDays,
      isRequiredForScoring: v.isRequiredForScoring,
      isActive: true,
      needsReview: !v.reviewed,
      sortOrder: v.sortOrder,
      createdBy: actor.id,
      updatedBy: actor.id,
    })
    .returning();
  await tx.insert(quizzes).values({ courseId: row!.id, passScore: v.passScore });
  await auditLog(tx, { userId: actor.id, action: "create", type: "course", id: row!.id, after: row });
  return row!;
}

export async function updateCourse(tx: DbOrTx, actor: ActorLike, id: string, input: unknown) {
  assertManage(actor);
  const before = await loadCourse(tx, actor, id);
  const v = courseSchema.parse(input);
  if (v.code !== before.code) {
    const dup = await tx.query.courses.findFirst({ where: eq(courses.code, v.code) });
    if (dup) throw new ValidationError("Mã khóa đã tồn tại.");
  }
  const [after] = await tx
    .update(courses)
    .set({
      code: v.code,
      name: v.name,
      description: v.description,
      audience: v.audience,
      deadlineDays: v.deadlineDays,
      isRequiredForScoring: v.isRequiredForScoring,
      isActive: v.isActive,
      needsReview: !v.reviewed,
      sortOrder: v.sortOrder,
      updatedBy: actor.id,
    })
    .where(eq(courses.id, id))
    .returning();
  const quiz = await ensureQuiz(tx, id);
  if (quiz.passScore !== v.passScore) await tx.update(quizzes).set({ passScore: v.passScore }).where(eq(quizzes.id, quiz.id));
  await auditLog(tx, { userId: actor.id, action: "update", type: "course", id, before, after: { ...after, passScore: v.passScore } });
  return after!;
}

export const materialSchema = z
  .object({
    title: z.string().trim().min(2, "Tiêu đề ít nhất 2 ký tự.").max(200),
    type: z.enum(COURSE_MATERIAL_TYPES, { message: "Chọn loại tài liệu." }),
    body: z.string().max(50_000, "Nội dung quá dài.").optional().default(""),
    url: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => !v || /^https:\/\/[^\s]+$/.test(v), "Đường dẫn phải bắt đầu bằng https://"),
    sortOrder: z.coerce.number().int().min(0).max(999).optional().default(100),
  })
  .refine((v) => !(v.type === "video" || v.type === "link") || !!v.url, {
    message: "Video và liên kết cần đường dẫn https://",
    path: ["url"],
  });

export async function addMaterial(tx: DbOrTx, actor: ActorLike, courseId: string, input: unknown, image: Buffer | null = null) {
  assertManage(actor);
  await loadCourse(tx, actor, courseId);
  const v = materialSchema.parse(input);
  let mediaId: string | null = null;
  if (image) {
    const saved = await saveEvidence(tx, {
      bytes: image,
      kind: "other",
      uploadedBy: actor.id,
      codes: { cycleCode: "DAO-TAO", areaCode: "CHUNG", criterionCode: "TAI-LIEU" },
    });
    mediaId = saved.id;
  }
  if (v.type === "image" && !mediaId) throw new ValidationError("Tài liệu hình ảnh cần tải một ảnh lên.");
  if (v.type === "document" && !v.body.trim()) throw new ValidationError("Tài liệu cần có nội dung.");
  const [row] = await tx
    .insert(courseMaterials)
    .values({ courseId, ...v, mediaId })
    .returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "course_material", id: row!.id, after: row });
  return row!;
}

export async function deleteMaterial(tx: DbOrTx, actor: ActorLike, materialId: string) {
  assertManage(actor);
  assertUuid(materialId);
  const [row] = await tx.delete(courseMaterials).where(eq(courseMaterials.id, materialId)).returning();
  if (!row) throw new NotFoundError("Không tìm thấy tài liệu.");
  await auditLog(tx, { userId: actor.id, action: "delete", type: "course_material", id: materialId, before: row });
  return row;
}

/**
 * Câu hỏi trắc nghiệm một đáp án. Mỗi dòng một phương án; dòng đáp án đúng bắt đầu bằng dấu `*`.
 */
export const questionSchema = z
  .object({
    prompt: z.string().trim().min(5, "Câu hỏi ít nhất 5 ký tự.").max(1000),
    options: z.string().max(5000),
  })
  .transform((v, ctx) => {
    const lines = v.options
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => ({ label: l.replace(/^\*\s*/, "").slice(0, 500), isCorrect: l.startsWith("*") }))
      .filter((o) => o.label.length > 0);
    if (lines.length < 2) ctx.addIssue({ code: "custom", message: "Cần ít nhất 2 phương án.", path: ["options"] });
    if (lines.length > 8) ctx.addIssue({ code: "custom", message: "Tối đa 8 phương án.", path: ["options"] });
    if (lines.filter((o) => o.isCorrect).length !== 1)
      ctx.addIssue({ code: "custom", message: "Đánh dấu đúng một đáp án đúng bằng dấu * ở đầu dòng.", path: ["options"] });
    return { prompt: v.prompt, options: lines };
  });

export async function addQuestion(tx: DbOrTx, actor: ActorLike, courseId: string, input: unknown) {
  assertManage(actor);
  await loadCourse(tx, actor, courseId);
  const v = questionSchema.parse(input);
  const quiz = await ensureQuiz(tx, courseId);
  const [{ n } = { n: 0 }] = await tx.select({ n: count() }).from(quizQuestions).where(eq(quizQuestions.quizId, quiz.id));
  const [q] = await tx
    .insert(quizQuestions)
    .values({ quizId: quiz.id, prompt: v.prompt, sortOrder: (n + 1) * 10 })
    .returning();
  await tx.insert(quizOptions).values(v.options.map((o, i) => ({ questionId: q!.id, label: o.label, isCorrect: o.isCorrect, sortOrder: i })));
  await auditLog(tx, { userId: actor.id, action: "create", type: "quiz_question", id: q!.id, after: v });
  return q!;
}

export async function deleteQuestion(tx: DbOrTx, actor: ActorLike, questionId: string) {
  assertManage(actor);
  assertUuid(questionId);
  const [row] = await tx.delete(quizQuestions).where(eq(quizQuestions.id, questionId)).returning();
  if (!row) throw new NotFoundError("Không tìm thấy câu hỏi.");
  await auditLog(tx, { userId: actor.id, action: "delete", type: "quiz_question", id: questionId, before: row });
  return row;
}

// ---------- Giao khóa ----------

export const assignSchema = z.object({
  roles: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]).filter(Boolean)),
  unitId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => !v || z.uuid().safeParse(v).success, "Đơn vị không hợp lệ."),
  dueOn: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Ngày không hợp lệ."),
});

/**
 * Giao khóa cho người dùng đang hoạt động theo vai trò và/hoặc đơn vị (Quy trình 8).
 * Người đã được giao thì giữ nguyên (không đặt lại người đã hoàn thành). Trả về số người mới được giao.
 */
export async function assignCourse(tx: DbOrTx, actor: ActorLike, courseId: string, input: unknown, today = todayVN()) {
  assertManage(actor);
  const course = await loadCourse(tx, actor, courseId);
  if (!course.isActive) throw new ValidationError("Khóa đã ngừng, không giao được.");
  const v = assignSchema.parse(input);
  if (v.roles.length === 0 && !v.unitId) throw new ValidationError("Chọn ít nhất một vai trò hoặc một đơn vị.");
  const dueOn = v.dueOn ?? addDaysISO(today, course.deadlineDays);
  if (dueOn < today) throw new ValidationError("Hạn hoàn thành không được trước hôm nay.");

  const conds = [eq(user.isActive, true)];
  if (v.unitId) conds.push(eq(user.unitId, v.unitId));
  if (v.roles.length)
    conds.push(
      inArray(
        user.id,
        tx
          .select({ id: userRoles.userId })
          .from(userRoles)
          .innerJoin(roles, eq(roles.id, userRoles.roleId))
          .where(inArray(roles.code, v.roles)),
      ),
    );
  const people = await tx.select({ id: user.id }).from(user).where(and(...conds));
  if (people.length === 0) return { added: 0, matched: 0, dueOn };
  const inserted = await tx
    .insert(enrollments)
    .values(people.map((p) => ({ courseId, userId: p.id, dueOn, assignedBy: actor.id })))
    .onConflictDoNothing({ target: [enrollments.courseId, enrollments.userId] })
    .returning({ userId: enrollments.userId });
  if (inserted.length) {
    await notifyInApp(
      tx,
      inserted.map((r) => r.userId),
      { type: "training_assigned", title: `Bạn được giao khóa "${course.name}"`, body: `Hạn hoàn thành ${dueOn.split("-").reverse().join("/")}.`, link: `/training/${courseId}` },
    );
  }
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "enrollment_batch",
    id: courseId,
    after: { roles: v.roles, unitId: v.unitId, dueOn, added: inserted.length },
  });
  return { added: inserted.length, matched: people.length, dueOn };
}

// ---------- Học và làm bài ----------

/** Người học mở khóa: tự ghi danh nếu chưa được giao, chuyển "Chưa học" sang "Đang học". */
export async function startCourse(tx: DbOrTx, actor: ActorLike, courseId: string, today = todayVN()) {
  assertCan(actor, "training.learn");
  const course = await loadCourse(tx, actor, courseId);
  if (!course.isActive) throw new ValidationError("Khóa đã ngừng.");
  const existing = await tx.query.enrollments.findFirst({ where: and(eq(enrollments.courseId, courseId), eq(enrollments.userId, actor.id)) });
  if (!existing) {
    const [row] = await tx
      .insert(enrollments)
      .values({ courseId, userId: actor.id, status: "in_progress", dueOn: addDaysISO(today, course.deadlineDays) })
      .returning();
    return row!;
  }
  if (existing.status === "assigned") {
    const [row] = await tx.update(enrollments).set({ status: "in_progress" }).where(eq(enrollments.id, existing.id)).returning();
    return row!;
  }
  return existing;
}

/** Chấm bài: phần trăm câu đúng, làm tròn. */
export function quizScore(total: number, correct: number) {
  if (total <= 0) return 0;
  return Math.round((correct * 100) / total);
}

/**
 * Nộp bài kiểm tra. Đạt `pass_score` thì hoàn thành khóa; khóa bắt buộc để chấm thì đồng bộ chứng nhận (BR-24).
 * Không đạt thì làm lại được, giữ trạng thái quá hạn nếu đã quá hạn.
 */
export async function submitQuiz(tx: DbOrTx, actor: ActorLike, courseId: string, answers: Record<string, string>, today = todayVN()) {
  const course = await loadCourse(tx, actor, courseId);
  const enr = await startCourse(tx, actor, courseId, today);
  if (enr.status === "completed") throw new ValidationError("Bạn đã hoàn thành khóa này.");
  const quiz = await tx.query.quizzes.findFirst({ where: eq(quizzes.courseId, courseId) });
  const questions = quiz ? await tx.select({ id: quizQuestions.id }).from(quizQuestions).where(eq(quizQuestions.quizId, quiz.id)) : [];
  if (!quiz || questions.length === 0) throw new ValidationError("Bài kiểm tra của khóa này chưa được biên soạn.");
  const missing = questions.filter((q) => !answers[q.id]);
  if (missing.length) throw new ValidationError(`Bạn còn ${missing.length} câu chưa chọn đáp án.`);
  const correct = await tx
    .select({ questionId: quizOptions.questionId, id: quizOptions.id })
    .from(quizOptions)
    .where(
      and(
        eq(quizOptions.isCorrect, true),
        inArray(
          quizOptions.questionId,
          questions.map((q) => q.id),
        ),
      ),
    );
  const right = correct.filter((o) => answers[o.questionId] === o.id).length;
  const score = quizScore(questions.length, right);
  const passed = score >= quiz.passScore;
  const status = passed ? "completed" : enr.status === "overdue" || enr.dueOn < today ? "overdue" : "in_progress";
  const [after] = await tx
    .update(enrollments)
    .set({ score, attempts: enr.attempts + 1, status, completedAt: passed ? new Date() : null })
    .where(eq(enrollments.id, enr.id))
    .returning();
  let certified = false;
  if (passed) {
    await resolveAlertsFor(tx, "enrollment", enr.id);
    if (course.isRequiredForScoring) certified = await syncCertification(tx, actor.id);
  }
  await auditLog(tx, {
    userId: actor.id,
    action: "submit",
    type: "enrollment",
    id: enr.id,
    before: { status: enr.status, score: enr.score },
    after: { status, score, passed },
  });
  return { score, passed, passScore: quiz.passScore, total: questions.length, correct: right, certified, enrollment: after! };
}

/** Ghi nhận hoàn thành trực tiếp (dùng cho seed dữ liệu mẫu và kiểm thử). */
export async function recordCompletion(
  tx: DbOrTx,
  p: { courseCode: string; userId: string; score?: number; completedAt?: Date; isDemo?: boolean },
) {
  const course = await tx.query.courses.findFirst({ where: eq(courses.code, p.courseCode) });
  if (!course) throw new NotFoundError(NOT_FOUND);
  const completedAt = p.completedAt ?? new Date();
  const dueOn = todayVN(completedAt);
  await tx
    .insert(enrollments)
    .values({ courseId: course.id, userId: p.userId, status: "completed", score: p.score ?? 100, attempts: 1, completedAt, dueOn, isDemo: p.isDemo ?? false })
    .onConflictDoUpdate({
      target: [enrollments.courseId, enrollments.userId],
      set: { status: "completed", score: p.score ?? 100, completedAt },
    });
  if (course.isRequiredForScoring) await syncCertification(tx, p.userId);
}

// ---------- Quá hạn ----------

/** Gắn trạng thái quá hạn cho lượt học chưa xong mà đã qua hạn. Trả về số dòng đổi. */
export async function markOverdueEnrollments(conn: DbOrTx, runDate: string) {
  const rows = await conn
    .update(enrollments)
    .set({ status: "overdue" })
    .where(and(inArray(enrollments.status, ["assigned", "in_progress"]), lt(enrollments.dueOn, runDate)))
    .returning({ id: enrollments.id });
  return rows.length;
}

// ---------- Báo cáo ----------

export interface TrainingReportFilter {
  courseId?: string | null;
  unitId?: string | null;
}

/**
 * Báo cáo đào tạo: ai đã học, chưa học, điểm, theo đơn vị.
 * Theo quyền xuất báo cáo: Ban Điều phối và lãnh đạo xem toàn trường; trưởng đơn vị và đầu mối xem đơn vị mình.
 */
export async function trainingReport(conn: DbOrTx, actor: ActorLike, f: TrainingReportFilter = {}) {
  const scope = canManage(actor) ? "global" : (scopeOf(actor, "reports.export") ?? "none");
  if (scope === "none" || scope === "assigned") throw new ForbiddenError("Bạn không có quyền xem báo cáo đào tạo.");
  if (scope === "unit" && !actor.unitId) throw new ForbiddenError("Tài khoản chưa gắn đơn vị.");
  const courseId = f.courseId && z.uuid().safeParse(f.courseId).success ? f.courseId : null;
  const unitId = scope === "unit" ? actor.unitId : f.unitId && z.uuid().safeParse(f.unitId).success ? f.unitId : null;
  const rows = await conn
    .select({
      id: enrollments.id,
      userName: user.name,
      email: user.email,
      unitId: user.unitId,
      unitName: units.name,
      courseId: courses.id,
      courseName: courses.name,
      status: enrollments.status,
      score: enrollments.score,
      attempts: enrollments.attempts,
      dueOn: enrollments.dueOn,
      completedAt: enrollments.completedAt,
    })
    .from(enrollments)
    .innerJoin(user, eq(user.id, enrollments.userId))
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .leftJoin(units, eq(units.id, user.unitId))
    .where(and(courseId ? eq(enrollments.courseId, courseId) : undefined, unitId ? eq(user.unitId, unitId) : undefined))
    .orderBy(asc(units.name), asc(user.name), asc(courses.sortOrder));
  const byUnit = new Map<string, { unitName: string; total: number; completed: number; overdue: number; scores: number[] }>();
  for (const r of rows) {
    const key = r.unitId ?? "none";
    const u = byUnit.get(key) ?? { unitName: r.unitName ?? "Chưa gắn đơn vị", total: 0, completed: 0, overdue: 0, scores: [] };
    u.total++;
    if (r.status === "completed") u.completed++;
    if (r.status === "overdue") u.overdue++;
    if (r.status === "completed" && r.score !== null) u.scores.push(r.score);
    byUnit.set(key, u);
  }
  const summary = [...byUnit.values()].map((u) => ({
    unitName: u.unitName,
    total: u.total,
    completed: u.completed,
    overdue: u.overdue,
    notDone: u.total - u.completed,
    completionPct: u.total ? Math.round((u.completed * 100) / u.total) : 0,
    avgScore: u.scores.length ? Math.round(u.scores.reduce((a, b) => a + b, 0) / u.scores.length) : null,
  }));
  return { scope, rows, summary };
}
