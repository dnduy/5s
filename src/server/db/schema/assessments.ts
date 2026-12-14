import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  date,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { InspectionStatus, SelfAssessmentStatus } from "@/lib/labels";
import { assessmentKindEnum, classificationEnum, inspectionTypeEnum, severityEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { criteria, criteriaSets } from "./criteria";
import { cycles } from "./cycles";
import { areas, units } from "./org";
import { media } from "./system";

/** Đợt kiểm tra (định kỳ, đột xuất, chéo) do Ban Điều phối lập (docs/03, P05). */
export const inspectionRounds = pgTable(
  "inspection_rounds",
  {
    id: id(),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id),
    type: inspectionTypeEnum("type").notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    plannedOn: date("planned_on").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("inspection_rounds_cycle_idx").on(t.cycleId)],
);

/**
 * Phiếu tự đánh giá hoặc phiếu kiểm tra (docs/03 mục 4). `status` là chuỗi theo loại phiếu
 * (SelfAssessmentStatus hoặc InspectionStatus), ràng buộc bằng CHECK.
 */
export const assessments = pgTable(
  "assessments",
  {
    id: id(),
    kind: assessmentKindEnum("kind").notNull(),
    inspectionType: inspectionTypeEnum("inspection_type"),
    inspectionRoundId: uuid("inspection_round_id").references(() => inspectionRounds.id),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    /** BR-07: lưu cứng phiên bản tiêu chí tại thời điểm tạo phiếu. */
    criteriaSetId: uuid("criteria_set_id")
      .notNull()
      .references(() => criteriaSets.id),
    assessorId: uuid("assessor_id")
      .notNull()
      .references(() => user.id),
    status: varchar("status", { length: 20 }).$type<SelfAssessmentStatus | InspectionStatus>().notNull(),
    score: numeric("score", { precision: 5, scale: 2, mode: "number" }),
    classification: classificationEnum("classification"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    submittedBy: uuid("submitted_by").references(() => user.id),
    reviewedBy: uuid("reviewed_by").references(() => user.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    returnReason: text("return_reason"),
    returnDeadline: date("return_deadline"),
    unitHeadConfirmedBy: uuid("unit_head_confirmed_by").references(() => user.id),
    unitHeadConfirmedAt: timestamp("unit_head_confirmed_at", { withTimezone: true }),
    /** Phiếu kiểm tra: thời điểm và người công bố; hạn phản hồi tính từ đây (BR-15). */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    publishedBy: uuid("published_by").references(() => user.id),
    strengths: text("strengths"),
    improvements: text("improvements"),
    isOfficial: boolean("is_official").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("assessments_area_idx").on(t.areaId),
    index("assessments_status_idx").on(t.status),
    check(
      "assessments_status_ck",
      sql`(${t.kind} = 'self' and ${t.status} in ('draft','submitted','pending_review','approved','returned'))
        or (${t.kind} = 'inspection' and ${t.status} in ('not_started','in_progress','published','has_feedback'))`,
    ),
    check("assessments_type_ck", sql`(${t.kind} = 'inspection') = (${t.inspectionType} is not null)`),
    check("assessments_score_ck", sql`${t.score} is null or ${t.score} between 0 and 100`),
    uniqueIndex("assessments_self_uq")
      .on(t.cycleId, t.areaId)
      .where(sql`${t.kind} = 'self'`),
    index("assessments_cycle_idx").on(t.cycleId, t.kind, t.status),
    index("assessments_round_idx").on(t.inspectionRoundId),
    check("assessments_round_ck", sql`${t.kind} = 'inspection' or ${t.inspectionRoundId} is null`),
    // Mỗi đợt kiểm tra chỉ có một phiếu cho một khu vực.
    uniqueIndex("assessments_round_area_uq")
      .on(t.inspectionRoundId, t.areaId)
      .where(sql`${t.kind} = 'inspection'`),
  ],
);

/** Dòng chấm. N/A là trạng thái riêng, không dùng 0 (BR-01, BR-02). */
export const assessmentItems = pgTable(
  "assessment_items",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    criterionId: uuid("criterion_id")
      .notNull()
      .references(() => criteria.id),
    score: smallint("score"),
    isNotApplicable: boolean("is_not_applicable").notNull().default(false),
    naAuto: boolean("na_auto").notNull().default(false),
    note: text("note"),
    rootCause: text("root_cause"),
    proposedAction: text("proposed_action"),
    largeGapFlag: boolean("large_gap_flag").notNull().default(false),
    /** Người chấm đổi mức độ so với criteria.default_severity (BR-19); null = theo tiêu chí. */
    severity: severityEnum("severity"),
    scoredBy: uuid("scored_by").references(() => user.id),
    scoredAt: timestamp("scored_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("assessment_items_uq").on(t.assessmentId, t.criterionId),
    check("assessment_items_score_ck", sql`${t.score} is null or ${t.score} between 1 and 4`),
    check("assessment_items_na_ck", sql`not ${t.isNotApplicable} or ${t.score} is null`),
    check("assessment_items_na_auto_ck", sql`not ${t.naAuto} or ${t.isNotApplicable}`),
  ],
);

export const assessmentItemMedia = pgTable(
  "assessment_item_media",
  {
    assessmentItemId: uuid("assessment_item_id")
      .notNull()
      .references(() => assessmentItems.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.assessmentItemId, t.mediaId] })],
);

/** Cặp kiểm tra chéo: đơn vị chấm - đơn vị được chấm (BR-16). */
export const crossCheckPairs = pgTable(
  "cross_check_pairs",
  {
    id: id(),
    inspectionRoundId: uuid("inspection_round_id")
      .notNull()
      .references(() => inspectionRounds.id, { onDelete: "cascade" }),
    inspectorUnitId: uuid("inspector_unit_id")
      .notNull()
      .references(() => units.id),
    inspectedUnitId: uuid("inspected_unit_id")
      .notNull()
      .references(() => units.id),
    inspectorUserId: uuid("inspector_user_id")
      .notNull()
      .references(() => user.id),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [
    check("cross_check_pairs_self_ck", sql`${t.inspectorUnitId} <> ${t.inspectedUnitId}`),
    unique("cross_check_pairs_inspected_uq").on(t.inspectionRoundId, t.inspectedUnitId),
  ],
);

/** Ý kiến phản hồi của đơn vị về kết quả kiểm tra; không làm đổi điểm (BR-15). */
export const assessmentFeedback = pgTable(
  "assessment_feedback",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    content: text("content").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("assessment_feedback_assessment_idx").on(t.assessmentId)],
);
