// Tham số mặc định (docs/09 mục 6). Không hard-code ngưỡng ở nơi khác: luôn đọc qua getSetting().

export interface SettingTypes {
  classification_thresholds: { excellent: number; good: number; pass: number };
  needs_improvement_plan_days: number;
  corrective_threshold: number;
  evidence_required_max_score: number;
  due_days: { safety: number; housekeeping: number };
  remind_before_days: number;
  escalate_after_days: number[];
  large_gap_item: number;
  large_gap_total: number;
  score_drop_points: number;
  red_tag_review_days: number | null;
  official_score_source: "inspection_then_self" | "self_only";
  forecast: { k: number; min_ci: number; window: number; ml_min_periods: number };
  alert_run_time: string;
  /** P01: số khu vực tối đa một người phụ trách. */
  max_areas_per_person: number;
  /** P03: các mục kiểm tra 5 phút đầu/cuối buổi trong nhật ký 5S (D12, không tính điểm). */
  daily_log_items: string[];
  /** P03: số ngày tối thiểu từ ngày mở chu kỳ đến hạn tự đánh giá (gợi ý mặc định ở wizard). */
  self_assessment_default_days: number;
  /** P12: khóa tài khoản sau số lần đăng nhập sai liên tiếp (0 = tắt). */
  login_max_failed: number;
}

export const SETTING_DEFAULTS: SettingTypes = {
  classification_thresholds: { excellent: 90, good: 75, pass: 60 },
  needs_improvement_plan_days: 14,
  corrective_threshold: 1,
  evidence_required_max_score: 2,
  due_days: { safety: 3, housekeeping: 7 },
  remind_before_days: 3,
  escalate_after_days: [3, 7],
  large_gap_item: 2,
  large_gap_total: 10,
  score_drop_points: 10,
  red_tag_review_days: null,
  official_score_source: "inspection_then_self",
  forecast: { k: 1.5, min_ci: 4, window: 3, ml_min_periods: 6 },
  alert_run_time: "01:00",
  max_areas_per_person: 6,
  daily_log_items: [
    "Lối đi, lối thoát hiểm thông thoáng",
    "Dụng cụ, thiết bị để đúng vị trí đã đánh dấu",
    "Sàn, bàn, máy sạch sẽ, không có rác",
    "Không có vật dụng không cần thiết",
    "Đã tắt điện, nước, khí khi không sử dụng",
  ],
  self_assessment_default_days: 30,
  login_max_failed: 5,
};

export type SettingKey = keyof SettingTypes;
export type SettingValue<K extends SettingKey> = SettingTypes[K];
export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];

/** Nhãn tiếng Việt cho màn hình tham số (P01). */
export const SETTING_LABELS: Record<SettingKey, string> = {
  classification_thresholds: "Ngưỡng xếp loại (Xuất sắc / Tốt / Đạt)",
  needs_improvement_plan_days: "Số ngày nộp kế hoạch cải tiến khi Cần cải thiện",
  corrective_threshold: "Điểm sinh việc khắc phục (≤)",
  evidence_required_max_score: "Bắt buộc ảnh khi điểm ≤",
  due_days: "Số ngày hạn khắc phục theo mức độ",
  remind_before_days: "Nhắc trước hạn (ngày)",
  escalate_after_days: "Leo thang sau hạn (ngày)",
  large_gap_item: "Chênh lệch lớn từng tiêu chí (điểm)",
  large_gap_total: "Chênh lệch lớn tổng điểm",
  score_drop_points: "Mức giảm điểm sinh cảnh báo",
  red_tag_review_days: "Hạn xem xét thẻ đỏ (ngày, để trống nếu chưa chốt)",
  official_score_source: "Nguồn điểm chính thức",
  forecast: "Tham số dự báo",
  alert_run_time: "Giờ chạy cảnh báo hằng đêm",
  max_areas_per_person: "Số khu vực tối đa mỗi người phụ trách",
  daily_log_items: "Các mục kiểm tra 5 phút đầu/cuối buổi (nhật ký 5S)",
  self_assessment_default_days: "Hạn tự đánh giá gợi ý (số ngày từ khi mở chu kỳ)",
  login_max_failed: "Khóa tài khoản sau số lần đăng nhập sai liên tiếp (0 = không khóa)",
};
