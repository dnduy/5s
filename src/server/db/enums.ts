import { pgEnum } from "drizzle-orm/pg-core";

// Mọi trạng thái là Postgres enum; nhãn tiếng Việt nằm ở src/lib/labels.ts.

export const classificationEnum = pgEnum("classification", ["excellent", "good", "pass", "needs_improvement"]);

export const jobStatusEnum = pgEnum("job_status", ["running", "done", "failed"]);

export const auditActionEnum = pgEnum("audit_action", [
  "create",
  "update",
  "delete",
  "submit",
  "approve",
  "return",
  "score",
  "publish",
  "close",
  "rework",
  "lock",
  "role_change",
  "setting_change",
  "login",
]);

export const mediaKindEnum = pgEnum("media_kind", ["before", "after", "sample_pass", "sample_fail", "redtag", "other"]);

// P01
export const unitTypeEnum = pgEnum("unit_type", ["faculty", "office", "center"]);
export const riskLevelEnum = pgEnum("risk_level", ["high", "normal"]);
export const permissionScopeEnum = pgEnum("permission_scope", ["global", "unit", "assigned"]);

// P02
export const criteriaSetStatusEnum = pgEnum("criteria_set_status", ["draft", "locked"]);
export const fiveSEnum = pgEnum("five_s", ["S1", "S2", "S3", "S4", "S5"]);
export const severityEnum = pgEnum("severity", ["safety", "housekeeping", "procurement"]);
