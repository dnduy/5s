import { eq, inArray } from "drizzle-orm";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { TrainingAudience } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { courseMaterials, courses, enrollments, quizOptions, quizQuestions, quizzes } from "@/server/db/schema";
import { COURSE_CODES, recordCompletion } from "@/server/services/training";
import { DEMO_PREFIX } from "./demo-criteria";

const TODO = "[CẦN BIÊN SOẠN]";

/**
 * 4 khóa khung (prompts/P10). Chỉ có tên, đối tượng và đề mục; nội dung và câu hỏi do Ban Điều phối biên soạn.
 * Khóa Kiểm tra viên nội bộ là khóa bắt buộc để được giao chấm (BR-24). Idempotent theo mã khóa.
 */
export const COURSE_SKELETON: {
  code: string;
  name: string;
  audience: TrainingAudience;
  required: boolean;
  deadlineDays: number;
  outline: string;
}[] = [
  {
    code: COURSE_CODES.basic,
    name: "5S cơ bản",
    audience: "all_staff",
    required: false,
    deadlineDays: 30,
    outline: "Dành cho toàn thể cán bộ, giảng viên và sinh viên trực xưởng.",
  },
  {
    code: COURSE_CODES.leads,
    name: "Trưởng đơn vị và đầu mối 5S",
    audience: "unit_leads",
    required: false,
    deadlineDays: 30,
    outline: "Dành cho trưởng đơn vị và đầu mối 5S.",
  },
  {
    code: COURSE_CODES.auditor,
    name: "Kiểm tra viên nội bộ",
    audience: "auditors",
    required: true,
    deadlineDays: 30,
    outline: "Dành cho kiểm tra viên nội bộ. Phải hoàn thành khóa này mới được giao lịch chấm.",
  },
  {
    code: COURSE_CODES.leadership,
    name: "Lãnh đạo (buổi hướng dẫn)",
    audience: "leadership",
    required: false,
    deadlineDays: 30,
    outline: "Buổi hướng dẫn dành cho lãnh đạo nhà trường.",
  },
];

export async function seedCourseSkeleton(conn: DbOrTx): Promise<void> {
  for (const [i, c] of COURSE_SKELETON.entries()) {
    const [row] = await conn
      .insert(courses)
      .values({
        code: c.code,
        name: c.name,
        description: `${c.outline}\n\nNội dung khóa: ${TODO}`,
        audience: c.audience,
        isRequiredForScoring: c.required,
        deadlineDays: c.deadlineDays,
        needsReview: true,
        sortOrder: (i + 1) * 10,
      })
      .onConflictDoNothing({ target: courses.code })
      .returning({ id: courses.id });
    if (!row) continue;
    await conn.insert(quizzes).values({ courseId: row.id, passScore: 80 });
    await conn.insert(courseMaterials).values({
      courseId: row.id,
      title: `Tài liệu khóa ${c.name}`,
      type: "document",
      body: `## ${c.name}\n\n${c.outline}\n\n${TODO}`,
      sortOrder: 10,
    });
  }
}

/** Câu hỏi giả để chạy thử luồng làm bài. Không phải nội dung đào tạo thật. */
const DEMO_QUESTIONS: { prompt: string; options: [string, boolean][] }[] = [
  {
    prompt: `${DEMO_PREFIX} Câu hỏi mẫu 1: chọn phương án đúng.`,
    options: [
      ["Phương án mẫu A (đúng)", true],
      ["Phương án mẫu B", false],
      ["Phương án mẫu C", false],
    ],
  },
  {
    prompt: `${DEMO_PREFIX} Câu hỏi mẫu 2: chọn phương án đúng.`,
    options: [
      ["Phương án mẫu A", false],
      ["Phương án mẫu B (đúng)", true],
      ["Phương án mẫu C", false],
    ],
  },
];

/**
 * DỮ LIỆU MẪU P10: câu hỏi giả cho khóa 5S cơ bản và Kiểm tra viên nội bộ; lượt học ở đủ trạng thái.
 * Kiểm tra viên mẫu và Ban Điều phối mẫu đã hoàn thành, nên kiểm tra viên được giao chấm (BR-24).
 */
export async function seedDemoTraining(conn: DbOrTx, ids: Partial<Record<string, string>>) {
  const today = todayVN();
  const list = await conn.select().from(courses).where(inArray(courses.code, [COURSE_CODES.basic, COURSE_CODES.auditor]));
  for (const c of list) {
    const quiz = await conn.query.quizzes.findFirst({ where: eq(quizzes.courseId, c.id) });
    if (!quiz) continue;
    const existing = await conn.query.quizQuestions.findFirst({ where: eq(quizQuestions.quizId, quiz.id) });
    if (existing) continue;
    for (const [i, q] of DEMO_QUESTIONS.entries()) {
      const [row] = await conn
        .insert(quizQuestions)
        .values({ quizId: quiz.id, prompt: q.prompt, sortOrder: (i + 1) * 10 })
        .returning({ id: quizQuestions.id });
      await conn.insert(quizOptions).values(q.options.map(([label, isCorrect], j) => ({ questionId: row!.id, label, isCorrect, sortOrder: j })));
    }
  }
  const basic = list.find((c) => c.code === COURSE_CODES.basic);
  const done = async (code: string, userId: string | undefined, score: number, daysAgo: number) => {
    if (userId) await recordCompletion(conn, { courseCode: code, userId, score, completedAt: new Date(Date.now() - daysAgo * 86_400_000), isDemo: true });
  };
  await done(COURSE_CODES.basic, ids.coordinator, 100, 40);
  await done(COURSE_CODES.basic, ids.auditor, 100, 35);
  await done(COURSE_CODES.auditor, ids.auditor, 90, 30);
  await done(COURSE_CODES.basic, ids.unit_head, 80, 20);
  if (!basic) return;
  const open = (userId: string | undefined, status: "assigned" | "in_progress" | "overdue", dueOn: string) =>
    userId
      ? conn
          .insert(enrollments)
          .values({ courseId: basic.id, userId, status, dueOn, isDemo: true, attempts: status === "overdue" ? 1 : 0, score: status === "overdue" ? 50 : null })
          .onConflictDoNothing({ target: [enrollments.courseId, enrollments.userId] })
      : null;
  await open(ids.unit_focal, "in_progress", addDaysISO(today, 10));
  await open(ids.member, "overdue", addDaysISO(today, -5));
  await open(ids.leadership, "assigned", addDaysISO(today, 20));
}
