import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { permissionScopeEnum, riskLevelEnum, unitTypeEnum } from "../enums";
import { createdAt, deletedAt, id, updatedAt } from "./_common";
import { user } from "./auth";

export const units = pgTable("units", {
  id: id(),
  code: varchar("code", { length: 20 }).notNull().unique(),
  name: varchar("name", { length: 200 }).notNull(),
  type: unitTypeEnum("type").notNull(),
  headUserId: uuid("head_user_id").references((): AnyPgColumn => user.id),
  coordinatorUserId: uuid("coordinator_user_id").references((): AnyPgColumn => user.id),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

export const areaTypes = pgTable("area_types", {
  id: id(),
  code: varchar("code", { length: 30 }).notNull().unique(),
  name: varchar("name", { length: 200 }).notNull(),
  riskLevel: riskLevelEnum("risk_level").notNull().default("normal"),
  isPublicSpace: boolean("is_public_space").notNull().default(false),
  peerGroup: varchar("peer_group", { length: 30 }).notNull(),
  /** Số tiêu chí kỳ vọng theo docs/09 (đối chiếu khi import). */
  expectedCriteriaCount: integer("expected_criteria_count"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const areas = pgTable(
  "areas",
  {
    id: id(),
    code: varchar("code", { length: 30 }).notNull().unique(),
    name: varchar("name", { length: 200 }).notNull(),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id),
    areaTypeId: uuid("area_type_id")
      .notNull()
      .references(() => areaTypes.id),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("areas_unit_idx").on(t.unitId)],
);

/** Người phụ trách theo ngày hiệu lực. Ràng buộc chống chồng ngày nằm ở migration (exclusion constraint). */
export const areaAssignments = pgTable(
  "area_assignments",
  {
    id: id(),
    areaId: uuid("area_id")
      .notNull()
      .references(() => areas.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    assignedBy: uuid("assigned_by").references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("area_assignments_area_idx").on(t.areaId, t.effectiveFrom),
    index("area_assignments_user_idx").on(t.userId),
    uniqueIndex("area_assignments_one_open_uq")
      .on(t.areaId)
      .where(sql`${t.effectiveTo} is null`),
    check(
      "area_assignments_range_chk",
      sql`${t.effectiveTo} is null or ${t.effectiveTo} >= ${t.effectiveFrom}`,
    ),
  ],
);

// ---------- RBAC ----------

export const roles = pgTable("roles", {
  id: id(),
  code: varchar("code", { length: 30 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const permissions = pgTable("permissions", {
  id: id(),
  code: varchar("code", { length: 60 }).notNull().unique(),
  name: varchar("name", { length: 200 }).notNull(),
  /** Phạm vi rộng nhất mà quyền này có thể có (docs/03). Phạm vi theo từng vai trò ở role_permissions.scope. */
  scope: permissionScopeEnum("scope").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: id(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id),
    /** Cột kỹ thuật: ✔ = global, ◐ = unit hoặc assigned (docs/05). */
    scope: permissionScopeEnum("scope").notNull(),
  },
  (t) => [unique("role_permissions_uq").on(t.roleId, t.permissionId)],
);

export const userRoles = pgTable(
  "user_roles",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id),
    grantedBy: uuid("granted_by").references(() => user.id),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("user_roles_uq").on(t.userId, t.roleId)],
);
