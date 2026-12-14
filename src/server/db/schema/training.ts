import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { courseMaterialTypeEnum, trainingAudienceEnum, trainingStatusEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { media } from "./system";

/**
 * Khóa đào tạo nội bộ (M9, docs/03 mục 7). `is_required_for_scoring`: phải hoàn thành mới được giao chấm (BR-24).
 * `needs_review`: nội dung khung "[CẦN BIÊN SOẠN]" chờ Ban Điều phối biên soạn.
 */
export const courses = pgTable(
  "courses",
  {
    id: id(),
    code: varchar("code", { length: 40 }).notNull().unique(),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description").notNull().default(""),
    audience: trainingAudienceEnum("audience").notNull(),
    isRequiredForScoring: boolean("is_required_for_scoring").notNull().default(false),
    /** Số ngày phải hoàn thành tính từ ngày giao. */
    deadlineDays: smallint("deadline_days").notNull().default(30),
    isActive: boolean("is_active").notNull().default(true),
    needsReview: boolean("needs_review").notNull().default(false),
    sortOrder: smallint("sort_order").notNull().default(100),
    createdBy: uuid("created_by").references(() => user.id),
    updatedBy: uuid("updated_by").references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("courses_deadline_ck", sql`${t.deadlineDays} between 1 and 365`)],
);

export const courseMaterials = pgTable(
  "course_materials",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    type: courseMaterialTypeEnum("type").notNull(),
    /** Nội dung tài liệu dạng Markdown an toàn (type = document). */
    body: text("body").notNull().default(""),
    mediaId: uuid("media_id").references(() => media.id),
    url: text("url"),
    sortOrder: smallint("sort_order").notNull().default(100),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("course_materials_url_ck", sql`${t.url} is null or ${t.url} ~ '^https://'`),
    index("course_materials_course_idx").on(t.courseId, t.sortOrder),
  ],
);

/** Mỗi khóa có một bài kiểm tra trắc nghiệm; `pass_score` tính theo phần trăm câu đúng. */
export const quizzes = pgTable(
  "quizzes",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .unique()
      .references(() => courses.id, { onDelete: "cascade" }),
    passScore: smallint("pass_score").notNull().default(80),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("quizzes_pass_ck", sql`${t.passScore} between 1 and 100`)],
);

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: id(),
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    prompt: text("prompt").notNull(),
    sortOrder: smallint("sort_order").notNull().default(100),
    createdAt: createdAt(),
  },
  (t) => [index("quiz_questions_quiz_idx").on(t.quizId, t.sortOrder)],
);

export const quizOptions = pgTable(
  "quiz_options",
  {
    id: id(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => quizQuestions.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 500 }).notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
    sortOrder: smallint("sort_order").notNull().default(100),
  },
  (t) => [index("quiz_options_question_idx").on(t.questionId, t.sortOrder)],
);

/** Một người được giao một khóa. `overdue` do job hằng đêm gắn; hoàn thành sau hạn vẫn thành `completed`. */
export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    status: trainingStatusEnum("status").notNull().default("assigned"),
    /** Điểm lần làm bài gần nhất (phần trăm). */
    score: smallint("score"),
    attempts: integer("attempts").notNull().default(0),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    dueOn: date("due_on").notNull(),
    assignedBy: uuid("assigned_by").references(() => user.id),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("enrollments_course_user_uq").on(t.courseId, t.userId),
    check("enrollments_score_ck", sql`${t.score} is null or ${t.score} between 0 and 100`),
    check("enrollments_completed_ck", sql`(${t.status} = 'completed') = (${t.completedAt} is not null)`),
    index("enrollments_user_idx").on(t.userId, t.status),
    index("enrollments_status_due_idx").on(t.status, t.dueOn),
  ],
);
