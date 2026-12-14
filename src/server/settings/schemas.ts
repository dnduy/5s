import { z } from "zod";
import type { SettingKey } from "./defaults";

const posInt = (max = 365) => z.coerce.number().int("Nhập số nguyên.").min(0, "Không được âm.").max(max);
const score = z.coerce.number().min(0).max(100);

/** Kiểm tra giá trị tham số trước khi lưu (màn hình tham số, P01). */
export const SETTING_SCHEMAS: { [K in SettingKey]: z.ZodType } = {
  classification_thresholds: z
    .object({ excellent: score, good: score, pass: score })
    .refine((v) => v.excellent > v.good && v.good > v.pass, "Ngưỡng phải giảm dần: Xuất sắc > Tốt > Đạt."),
  needs_improvement_plan_days: posInt(),
  corrective_threshold: z.coerce.number().int().min(1, "Điểm thang 1-4.").max(4, "Điểm thang 1-4."),
  evidence_required_max_score: z.coerce.number().int().min(1, "Điểm thang 1-4.").max(4, "Điểm thang 1-4."),
  due_days: z.object({ safety: posInt(), housekeeping: posInt() }),
  remind_before_days: posInt(),
  escalate_after_days: z.array(posInt()).min(1).max(5),
  large_gap_item: z.coerce.number().int().min(1).max(3),
  large_gap_total: score,
  score_drop_points: score,
  red_tag_review_days: z.union([z.null(), posInt()]),
  official_score_source: z.enum(["inspection_then_self", "self_only"]),
  forecast: z.object({
    k: z.coerce.number().min(0).max(5),
    min_ci: z.coerce.number().min(0).max(50),
    window: posInt(12),
    ml_min_periods: posInt(24),
  }),
  alert_run_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ dạng HH:MM."),
  max_areas_per_person: z.coerce.number().int().min(1).max(100),
  daily_log_items: z
    .array(z.string().trim().min(3, "Mỗi mục ít nhất 3 ký tự.").max(200))
    .min(1, "Cần ít nhất 1 mục.")
    .max(20, "Tối đa 20 mục."),
  self_assessment_default_days: posInt(),
  login_max_failed: z.coerce.number().int().min(0).max(50),
};

/** Kiểu nhập trên màn hình: số, giờ, lựa chọn, hoặc JSON cho tham số có cấu trúc. */
export const SETTING_INPUT: Record<SettingKey, "number" | "nullable-number" | "time" | "select" | "json"> = {
  classification_thresholds: "json",
  needs_improvement_plan_days: "number",
  corrective_threshold: "number",
  evidence_required_max_score: "number",
  due_days: "json",
  remind_before_days: "number",
  escalate_after_days: "json",
  large_gap_item: "number",
  large_gap_total: "number",
  score_drop_points: "number",
  red_tag_review_days: "nullable-number",
  official_score_source: "select",
  forecast: "json",
  alert_run_time: "time",
  max_areas_per_person: "number",
  daily_log_items: "json",
  self_assessment_default_days: "number",
  login_max_failed: "number",
};

export const OFFICIAL_SCORE_SOURCE_LABELS: Record<string, string> = {
  inspection_then_self: "Ưu tiên điểm kiểm tra, nếu không có thì dùng tự đánh giá đã duyệt",
  self_only: "Chỉ dùng tự đánh giá đã duyệt",
};
