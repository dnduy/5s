import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { alertLevelEnum, alertStatusEnum, alertTypeEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { areas, units } from "./org";

/** Cảnh báo (docs/03 mục 8, BR-27..BR-30). dedupe_key chống sinh trùng mỗi đêm. */
export const alerts = pgTable(
  "alerts",
  {
    id: id(),
    type: alertTypeEnum("type").notNull(),
    level: alertLevelEnum("level").notNull(),
    status: alertStatusEnum("status").notNull().default("open"),
    subjectType: varchar("subject_type", { length: 60 }).notNull(),
    subjectId: uuid("subject_id").notNull(),
    unitId: uuid("unit_id").references(() => units.id),
    areaId: uuid("area_id").references(() => areas.id),
    message: text("message").notNull(),
    dueReferenceOn: date("due_reference_on"),
    escalatedAt: timestamp("escalated_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    dedupeKey: varchar("dedupe_key", { length: 200 }).notNull().unique(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("alerts_area_idx").on(t.areaId),
    index("alerts_subject_idx").on(t.subjectType, t.subjectId),
    index("alerts_status_idx").on(t.status, t.level),
    index("alerts_unit_idx").on(t.unitId, t.status),
  ],
);

/** Người nhận cảnh báo; phải bấm "Đã đọc" (BR-28). */
export const alertRecipients = pgTable(
  "alert_recipients",
  {
    id: id(),
    alertId: uuid("alert_id")
      .notNull()
      .references(() => alerts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }),
    notifiedChannels: jsonb("notified_channels")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    unique("alert_recipients_uq").on(t.alertId, t.userId),
    index("alert_recipients_user_idx").on(t.userId, t.readAt),
  ],
);

/** Tùy chọn thông báo của người dùng (email bật mặc định). */
export const notificationPreferences = pgTable("notification_preferences", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  emailEnabled: boolean("email_enabled").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
