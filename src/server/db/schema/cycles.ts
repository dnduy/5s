import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import {
  cycleStatusEnum,
  dailySessionEnum,
  periodTypeEnum,
  planStatusEnum,
  scheduleKindEnum,
  semesterPhaseEnum,
} from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { criteriaSets } from "./criteria";
import { areaTypes, areas, units } from "./org";
import { media } from "./system";

/** Chu kỳ 5S (học kỳ hoặc tháng). draft → open → closed (đóng ở P08). */
export const cycles = pgTable(
  "cycles",
  {
    id: id(),
    code: varchar("code", { length: 40 }).notNull().unique(),
    name: varchar("name", { length: 200 }).notNull(),
    periodType: periodTypeEnum("period_type").notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    status: cycleStatusEnum("status").notNull().default("draft"),
    feedbackWindowDays: smallint("feedback_window_days").notNull().default(5),
    /** Hạn đơn vị nộp kế hoạch 5S của kỳ (P09: nhắc hạn). Để trống thì không nhắc. */
    planDueOn: date("plan_due_on"),
    semesterPhase: semesterPhaseEnum("semester_phase"),
    openedBy: uuid("opened_by").references(() => user.id),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    closedBy: uuid("closed_by").references(() => user.id),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    isDemo: boolean("is_demo").notNull().default(false),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("cycles_range_ck", sql`${t.endsOn} >= ${t.startsOn}`),
    check("cycles_feedback_ck", sql`${t.feedbackWindowDays} between 0 and 60`),
    index("cycles_status_idx").on(t.status, t.startsOn),
  ],
);

/** Phiên bản tiêu chí chốt cho chu kỳ, mỗi loại khu vực một bộ (phải locked khi chu kỳ mở). */
export const cycleCriteriaSets = pgTable(
  "cycle_criteria_sets",
  {
    id: id(),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "cascade" }),
    areaTypeId: uuid("area_type_id")
      .notNull()
      .references(() => areaTypes.id),
    criteriaSetId: uuid("criteria_set_id")
      .notNull()
      .references(() => criteriaSets.id),
    createdAt: createdAt(),
  },
  (t) => [unique("cycle_criteria_sets_uq").on(t.cycleId, t.areaTypeId)],
);

/** Đơn vị tham gia chu kỳ, kèm hạn tự đánh giá và ngày kiểm tra dự kiến. */
export const cycleUnits = pgTable(
  "cycle_units",
  {
    id: id(),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "cascade" }),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    selfAssessmentDueOn: date("self_assessment_due_on"),
    inspectionPlannedOn: date("inspection_planned_on"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("cycle_units_uq").on(t.cycleId, t.unitId), index("cycle_units_unit_idx").on(t.unitId)],
);

/** Kế hoạch 5S của đơn vị trong chu kỳ. draft/returned → submitted → approved. */
export const unitPlans = pgTable(
  "unit_plans",
  {
    id: id(),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "cascade" }),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    status: planStatusEnum("status").notNull().default("draft"),
    note: text("note"),
    submittedBy: uuid("submitted_by").references(() => user.id),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    approvedBy: uuid("approved_by").references(() => user.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    returnReason: text("return_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("unit_plans_unit_idx").on(t.unitId),
    index("unit_plans_status_idx").on(t.status),
    unique("unit_plans_uq").on(t.cycleId, t.unitId),
    check("unit_plans_approved_ck", sql`${t.status} <> 'approved' or ${t.approvedAt} is not null`),
  ],
);

/** Lịch trong kế hoạch: tự vệ sinh, tự kiểm, kiểm tra 5 phút. */
export const planSchedules = pgTable(
  "plan_schedules",
  {
    id: id(),
    unitPlanId: uuid("unit_plan_id")
      .notNull()
      .references(() => unitPlans.id, { onDelete: "cascade" }),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    kind: scheduleKindEnum("kind").notNull(),
    scheduledOn: date("scheduled_on").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("plan_schedules_plan_idx").on(t.unitPlanId, t.scheduledOn),
    index("plan_schedules_area_idx").on(t.areaId),
  ],
);

/** Nhật ký 5S hằng ngày (5 phút đầu/cuối buổi). Không tính điểm (D12). */
export const dailyLogs = pgTable(
  "daily_logs",
  {
    id: id(),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    logDate: date("log_date").notNull(),
    session: dailySessionEnum("session").notNull(),
    /** [{ item: string, ok: boolean }] */
    checkedItems: jsonb("checked_items").$type<{ item: string; ok: boolean }[]>().notNull(),
    note: text("note"),
    mediaId: uuid("media_id").references((): AnyPgColumn => media.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("daily_logs_uq").on(t.areaId, t.logDate, t.session),
    index("daily_logs_user_idx").on(t.userId, t.logDate),
  ],
);

/** Thông báo in-app (BR-31, kênh chính thức). P06 bổ sung email và tùy chọn nhận. */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 60 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body"),
    link: varchar("link", { length: 500 }),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.readAt, t.createdAt)],
);
