import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { classificationEnum, fiveSEnum, forecastScopeEnum } from "../enums";
import { createdAt, id } from "./_common";
import { criteria } from "./criteria";
import { cycles } from "./cycles";
import { areas, units } from "./org";
import { media } from "./system";

/**
 * Dự báo điểm kỳ tới (M11, docs/07 mục 2, BR-29.4). Chỉ để tham khảo, không đổi điểm chính thức.
 * `cycle_id` là kỳ được dự báo (null khi kỳ tới chưa mở); `based_on_cycle_id` là kỳ đã đóng gần nhất dùng làm dữ liệu.
 * Dòng `scope = unit`: `peer_group` null là toàn đơn vị, có giá trị là nhóm khu vực (để đặt cạnh xếp hạng BR-32).
 * `five_s_group` null là điểm tổng. Mỗi lần chạy thay toàn bộ dự báo của cùng `based_on_cycle_id`.
 */
export const forecasts = pgTable(
  "forecasts",
  {
    id: id(),
    cycleId: uuid("cycle_id").references(() => cycles.id),
    basedOnCycleId: uuid("based_on_cycle_id")
      .notNull()
      .references(() => cycles.id),
    scope: forecastScopeEnum("scope").notNull(),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    areaId: uuid("area_id").references(() => areas.id),
    peerGroup: varchar("peer_group", { length: 40 }),
    fiveSGroup: fiveSEnum("five_s_group"),
    predictedScore: numeric("predicted_score", { precision: 5, scale: 2, mode: "number" }).notNull(),
    ciLow: numeric("ci_low", { precision: 5, scale: 2, mode: "number" }).notNull(),
    ciHigh: numeric("ci_high", { precision: 5, scale: 2, mode: "number" }).notNull(),
    predictedClassification: classificationEnum("predicted_classification").notNull(),
    method: varchar("method", { length: 20 }).notNull().default("rule_v1"),
    inputsJson: jsonb("inputs_json").notNull(),
    isDemo: boolean("is_demo").notNull().default(false),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("forecasts_cycle_idx").on(t.cycleId),
    unique("forecasts_uq")
      .on(t.basedOnCycleId, t.scope, t.unitId, t.areaId, t.peerGroup, t.fiveSGroup)
      .nullsNotDistinct(),
    index("forecasts_unit_idx").on(t.unitId, t.basedOnCycleId),
    index("forecasts_area_idx").on(t.areaId),
    check("forecasts_scope_ck", sql`(${t.scope} = 'area') = (${t.areaId} is not null)`),
    check(
      "forecasts_range_ck",
      sql`${t.ciLow} between 0 and 100 and ${t.ciHigh} between 0 and 100 and ${t.predictedScore} between ${t.ciLow} and ${t.ciHigh}`,
    ),
  ],
);

/**
 * Tiêu chí có nguy cơ lỗi lặp (docs/07 mục 2.4): bị chấm ≤ `corrective_threshold` ở các kỳ chính thức liên tiếp,
 * tính đến kỳ đã đóng `cycle_id`. Xếp đầu danh sách khắc phục của đơn vị, kèm ảnh kỳ trước.
 */
export const riskCriteria = pgTable(
  "risk_criteria",
  {
    id: id(),
    cycleId: uuid("cycle_id")
      .notNull()
      .references(() => cycles.id),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    criterionId: uuid("criterion_id")
      .notNull()
      .references(() => criteria.id),
    criterionCode: varchar("criterion_code", { length: 10 }).notNull(),
    consecutiveFailCount: smallint("consecutive_fail_count").notNull(),
    lastScore: smallint("last_score").notNull(),
    lastMediaId: uuid("last_media_id").references(() => media.id),
    suggestion: text("suggestion"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("risk_criteria_area_idx").on(t.areaId),
    unique("risk_criteria_uq").on(t.cycleId, t.areaId, t.criterionCode),
    index("risk_criteria_unit_idx").on(t.unitId, t.cycleId),
    check("risk_criteria_count_ck", sql`${t.consecutiveFailCount} >= 2`),
  ],
);
