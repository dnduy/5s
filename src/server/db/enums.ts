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
  "open",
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

// P03
export const periodTypeEnum = pgEnum("period_type", ["semester", "month"]);
export const cycleStatusEnum = pgEnum("cycle_status", ["draft", "open", "closed"]);
export const semesterPhaseEnum = pgEnum("semester_phase", ["early", "mid", "late"]);
export const planStatusEnum = pgEnum("plan_status", ["draft", "submitted", "approved", "returned"]);
export const scheduleKindEnum = pgEnum("schedule_kind", ["self_clean", "self_check", "five_minute_check"]);
export const dailySessionEnum = pgEnum("daily_session", ["start", "end"]);

// P04
export const assessmentKindEnum = pgEnum("assessment_kind", ["self", "inspection"]);
export const inspectionTypeEnum = pgEnum("inspection_type", ["periodic", "surprise", "cross"]);

// P06
export const correctiveStatusEnum = pgEnum("corrective_status", [
  "new",
  "in_progress",
  "pending_verification",
  "rework",
  "closed",
]);
export const correctiveUpdateTypeEnum = pgEnum("corrective_update_type", [
  "create",
  "progress",
  "submit",
  "approve",
  "rework",
  "extend",
  "recurred",
  "due_set",
  "assign",
]);
export const alertTypeEnum = pgEnum("alert_type", [
  "late_self_assessment",
  "overdue_corrective",
  "red_tag_backlog",
  "score_drop",
  "safety_fail",
  "untrained_scorer",
  "training_overdue",
]);
export const alertLevelEnum = pgEnum("alert_level", ["remind", "warning", "escalated"]);
export const alertStatusEnum = pgEnum("alert_status", ["open", "resolved"]);
/** BR-25: tagged → pending_decision → keep | relocate | disposed. */
export const redTagStatusEnum = pgEnum("red_tag_status", ["tagged", "pending_decision", "keep", "relocate", "disposed"]);
export const redTagDecisionEnum = pgEnum("red_tag_decision", ["keep", "relocate", "dispose"]);
/** M12: loại tài liệu hướng dẫn (docs/03 `guides`). */
export const guideCategoryEnum = pgEnum("guide_category", ["regulation", "guide", "sample_image", "video", "faq"]);

// P10
/** Đối tượng của khóa học (docs/03 mục 7). */
export const trainingAudienceEnum = pgEnum("training_audience", ["all_staff", "unit_leads", "auditors", "leadership"]);
/** Trạng thái học: overdue do job hằng đêm gắn khi quá due_on mà chưa hoàn thành. */
export const trainingStatusEnum = pgEnum("training_status", ["assigned", "in_progress", "completed", "overdue"]);
export const courseMaterialTypeEnum = pgEnum("course_material_type", ["document", "video", "image", "link"]);

/** P11: phạm vi dự báo (docs/03 mục 8). */
export const forecastScopeEnum = pgEnum("forecast_scope", ["area", "unit"]);
