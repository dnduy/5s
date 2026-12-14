import {
  date,
  index,
  inet,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { auditActionEnum, jobStatusEnum, mediaKindEnum } from "../enums";
import { createdAt, id, updatedAt } from "./_common";
import { user } from "./auth";
import { areas } from "./org";
import { criteria } from "./criteria";
import { cycles } from "./cycles";

export const settings = pgTable("settings", {
  id: id(),
  key: varchar("key", { length: 80 }).notNull().unique(),
  value: jsonb("value"),
  updatedBy: uuid("updated_by").references(() => user.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Append-only (BR-35): trigger trong migration chặn UPDATE/DELETE. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    userId: uuid("user_id").references(() => user.id),
    action: auditActionEnum("action").notNull(),
    auditableType: varchar("auditable_type", { length: 60 }).notNull(),
    auditableId: uuid("auditable_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_logs_auditable_idx").on(t.auditableType, t.auditableId),
    index("audit_logs_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const media = pgTable(
  "media",
  {
    id: id(),
    blobPathname: text("blob_pathname").notNull(),
    /** Không bao giờ trả ra client (D13): ảnh đi qua /api/media/[id]. */
    blobUrl: text("blob_url").notNull(),
    thumbUrl: text("thumb_url"),
    kind: mediaKindEnum("kind").notNull(),
    areaId: uuid("area_id").references(() => areas.id),
    cycleId: uuid("cycle_id").references((): AnyPgColumn => cycles.id),
    criterionId: uuid("criterion_id").references((): AnyPgColumn => criteria.id, { onDelete: "set null" }),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => user.id),
    takenAt: timestamp("taken_at", { withTimezone: true }),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sha256: varchar("sha256", { length: 64 }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("media_cycle_idx").on(t.cycleId),
    index("media_context_sha_idx").on(t.areaId, t.cycleId, t.criterionId, t.sha256),
  ],
);

export const jobRuns = pgTable(
  "job_runs",
  {
    id: id(),
    job: varchar("job", { length: 40 }).notNull(),
    runDate: date("run_date").notNull(),
    status: jobStatusEnum("status").notNull().default("running"),
    cursor: jsonb("cursor"),
    processed: integer("processed").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [unique("job_runs_job_date_uq").on(t.job, t.runDate)],
);
