import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { correctiveStatusEnum, correctiveUpdateTypeEnum, mediaKindEnum, severityEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { assessmentItems, assessments } from "./assessments";
import { user } from "./auth";
import { criteria } from "./criteria";
import { cycles } from "./cycles";
import { areas, units } from "./org";
import { media } from "./system";

/** Số thứ tự cho mã KP-{mã kỳ}-{000123}. */
export const correctiveCodeSeq = pgSequence("corrective_code_seq", { startWith: 1, increment: 1 });

/** Yêu cầu khắc phục (docs/03 mục 5, BR-18..BR-22). "Quá hạn" là cờ tính từ due_on, không phải trạng thái. */
export const correctiveActions = pgTable(
  "corrective_actions",
  {
    id: id(),
    code: varchar("code", { length: 60 }).notNull().unique(),
    assessmentItemId: uuid("assessment_item_id")
      .notNull()
      .references(() => assessmentItems.id),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessments.id),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    criterionId: uuid("criterion_id")
      .notNull()
      .references(() => criteria.id),
    severity: severityEnum("severity").notNull(),
    dueOn: date("due_on"),
    dueApprovedBy: uuid("due_approved_by").references(() => user.id),
    dueApprovedAt: timestamp("due_approved_at", { withTimezone: true }),
    responsibleUserId: uuid("responsible_user_id").references(() => user.id),
    /** Kiểm tra viên được Ban Điều phối giao phúc tra (BR-21). */
    verifierUserId: uuid("verifier_user_id").references(() => user.id),
    status: correctiveStatusEnum("status").notNull().default("new"),
    returnCount: integer("return_count").notNull().default(0),
    submittedForReviewAt: timestamp("submitted_for_review_at", { withTimezone: true }),
    reportedCompletedOn: date("reported_completed_on"),
    closedBy: uuid("closed_by").references(() => user.id),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    actualCompletedOn: date("actual_completed_on"),
    description: text("description").notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("corrective_actions_assessment_idx").on(t.assessmentId),
    index("corrective_actions_due_idx").on(t.dueOn),
    // BR-18: mỗi (khu vực, tiêu chí, kỳ) tối đa 1 yêu cầu đang mở.
    uniqueIndex("corrective_open_uq")
      .on(t.areaId, t.criterionId, t.cycleId)
      .where(sql`${t.status} <> 'closed'`),
    // BR-21, BR-36: đóng phải có người đóng, ngày hoàn thành thực tế.
    check(
      "corrective_closed_ck",
      sql`${t.status} <> 'closed' or (${t.closedBy} is not null and ${t.closedAt} is not null and ${t.actualCompletedOn} is not null)`,
    ),
    check(
      "corrective_closer_ck",
      sql`${t.closedBy} is null or ${t.closedBy} is distinct from ${t.responsibleUserId}`,
    ),
    check("corrective_due_ck", sql`${t.severity} = 'procurement' or ${t.dueOn} is not null`),
    index("corrective_unit_status_idx").on(t.unitId, t.status),
    index("corrective_cycle_idx").on(t.cycleId, t.status),
    index("corrective_due_idx").on(t.status, t.dueOn),
  ],
);

/** Nhật ký tiến độ của việc khắc phục. */
export const correctiveActionUpdates = pgTable(
  "corrective_action_updates",
  {
    id: id(),
    correctiveActionId: uuid("corrective_action_id")
      .notNull()
      .references(() => correctiveActions.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id),
    type: correctiveUpdateTypeEnum("type").notNull(),
    content: text("content"),
    newDueOn: date("new_due_on"),
    createdAt: createdAt(),
  },
  (t) => [index("corrective_updates_ca_idx").on(t.correctiveActionId, t.createdAt)],
);

/** Ảnh trước/sau của việc khắc phục. */
export const correctiveActionMedia = pgTable(
  "corrective_action_media",
  {
    correctiveActionId: uuid("corrective_action_id")
      .notNull()
      .references(() => correctiveActions.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id),
    kind: mediaKindEnum("kind").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.correctiveActionId, t.mediaId] }),
    check("corrective_media_kind_ck", sql`${t.kind} in ('before','after')`),
  ],
);
