import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { FiveS } from "@/lib/labels";
import { classificationEnum } from "../enums";
import { createdAt, id } from "./_common";
import { areas, units } from "./org";
import { assessments } from "./assessments";
import { cycles } from "./cycles";

/**
 * Kết quả chính thức khi đóng kỳ (BR-33, docs/03 mục 4). Ghi một lần, trigger DB chặn sửa và xóa.
 * area_id null = dòng tổng hợp cấp đơn vị trong một peer_group (có xếp hạng BR-32).
 */
export const cycleResults = pgTable(
  "cycle_results",
  {
    id: id(),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    areaId: uuid("area_id").references(() => areas.id),
    peerGroup: varchar("peer_group", { length: 40 }).notNull(),
    score: numeric("score", { precision: 5, scale: 2, mode: "number" }),
    classification: classificationEnum("classification"),
    rank: smallint("rank"),
    rankOf: smallint("rank_of"),
    groupScores: jsonb("group_scores").$type<Record<FiveS, number | null>>().notNull(),
    overdueCount: integer("overdue_count").notNull().default(0),
    redTagBacklogCount: integer("red_tag_backlog_count").notNull().default(0),
    officialAssessmentId: uuid("official_assessment_id").references(() => assessments.id),
    needsImprovement: boolean("needs_improvement").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("cycle_results_area_idx").on(t.areaId),
    unique("cycle_results_uq").on(t.cycleId, t.unitId, t.areaId, t.peerGroup).nullsNotDistinct(),
    index("cycle_results_cycle_idx").on(t.cycleId, t.peerGroup),
    index("cycle_results_unit_idx").on(t.unitId, t.cycleId),
    check("cycle_results_rank_ck", sql`(${t.areaId} is null) or (${t.rank} is null)`),
    check("cycle_results_score_ck", sql`${t.score} is null or ${t.score} between 0 and 100`),
  ],
);
