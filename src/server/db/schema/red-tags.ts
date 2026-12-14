import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { redTagDecisionEnum, redTagStatusEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { areas, units } from "./org";
import { media } from "./system";

/** Số thứ tự cho mã TD-{năm}-{000123}. */
export const redTagCodeSeq = pgSequence("red_tag_code_seq", { startWith: 1, increment: 1 });

/** Thẻ đỏ (docs/03 mục 6, BR-25, BR-26). "Tồn đọng" là cờ tính từ red_tag_review_days, không phải trạng thái. */
export const redTags = pgTable(
  "red_tags",
  {
    id: id(),
    code: varchar("code", { length: 40 }).notNull().unique(),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    itemName: varchar("item_name", { length: 200 }).notNull(),
    reason: text("reason").notNull(),
    taggedOn: date("tagged_on").notNull(),
    taggedBy: uuid("tagged_by")
      .notNull()
      .references(() => user.id),
    decision: redTagDecisionEnum("decision"),
    decidedBy: uuid("decided_by").references(() => user.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    processedOn: date("processed_on"),
    status: redTagStatusEnum("status").notNull().default("tagged"),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("red_tags_status_idx").on(t.status),
    index("red_tags_unit_status_idx").on(t.unitId, t.status),
    index("red_tags_area_idx").on(t.areaId),
    check(
      "red_tags_decided_ck",
      sql`(${t.status} in ('tagged','pending_decision') and ${t.decision} is null) or (${t.status} not in ('tagged','pending_decision') and ${t.decision} is not null and ${t.decidedBy} is not null and ${t.processedOn} is not null)`,
    ),
    check("red_tags_processed_ck", sql`${t.processedOn} is null or ${t.processedOn} >= ${t.taggedOn}`),
  ],
);
