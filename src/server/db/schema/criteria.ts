import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { criteriaSetStatusEnum, fiveSEnum, severityEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { areaTypes } from "./org";
import { media } from "./system";

/** Phiên bản bộ tiêu chí theo loại khu vực (BR-08). */
export const criteriaSets = pgTable(
  "criteria_sets",
  {
    id: id(),
    areaTypeId: uuid("area_type_id")
      .notNull()
      .references(() => areaTypes.id),
    versionLabel: varchar("version_label", { length: 40 }).notNull(),
    status: criteriaSetStatusEnum("status").notNull().default("draft"),
    lockedBy: uuid("locked_by").references(() => user.id),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    clonedFromId: uuid("cloned_from_id").references((): AnyPgColumn => criteriaSets.id),
    /** Bộ tiêu chí giả tạo bởi seed-demo (nội dung "[DỮ LIỆU MẪU]"). */
    isDemo: boolean("is_demo").notNull().default(false),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("criteria_sets_type_version_uq").on(t.areaTypeId, t.versionLabel),
    check("criteria_sets_locked_ck", sql`(${t.status} = 'draft') or (${t.lockedAt} is not null)`),
  ],
);

/** Tiêu chí trong một phiên bản. Bộ đã khóa thì không sửa được (service + trigger Postgres). */
export const criteria = pgTable(
  "criteria",
  {
    id: id(),
    criteriaSetId: uuid("criteria_set_id")
      .notNull()
      .references(() => criteriaSets.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 10 }).notNull(),
    group: fiveSEnum("group").notNull(),
    content: text("content").notNull(),
    maxScore: smallint("max_score").notNull().default(4),
    weight: numeric("weight", { precision: 5, scale: 2, mode: "number" }).notNull().default(1),
    evidenceNote: text("evidence_note"),
    defaultSeverity: severityEnum("default_severity").notNull().default("housekeeping"),
    comparesPrevious: boolean("compares_previous").notNull().default(false),
    requiresCrossUnitConfirmation: boolean("requires_cross_unit_confirmation").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    samplePassMediaId: uuid("sample_pass_media_id").references((): AnyPgColumn => media.id),
    sampleFailMediaId: uuid("sample_fail_media_id").references((): AnyPgColumn => media.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("criteria_set_code_uq").on(t.criteriaSetId, t.code),
    index("criteria_set_order_idx").on(t.criteriaSetId, t.group, t.sortOrder),
    check("criteria_max_score_ck", sql`${t.maxScore} between 1 and 4`),
    check("criteria_weight_ck", sql`${t.weight} > 0`),
  ],
);
