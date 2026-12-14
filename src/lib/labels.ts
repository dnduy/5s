// Nhãn tiếng Việt cho mọi enum trạng thái. Không rải chuỗi trạng thái trong code.

export const CLASSIFICATIONS = ["excellent", "good", "pass", "needs_improvement"] as const;
export type Classification = (typeof CLASSIFICATIONS)[number];

export const classificationLabels: Record<Classification, string> = {
  excellent: "Xuất sắc",
  good: "Tốt",
  pass: "Đạt",
  needs_improvement: "Cần cải thiện",
};

/** Tông màu hiển thị cho từng xếp loại (luôn đi kèm nhãn chữ, không chỉ dùng màu). */
export const classificationTone: Record<Classification, "green" | "teal" | "amber" | "red"> = {
  excellent: "green",
  good: "teal",
  pass: "amber",
  needs_improvement: "red",
};

export const JOB_STATUSES = ["running", "done", "failed"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export const jobStatusLabels: Record<JobStatus, string> = {
  running: "Đang chạy",
  done: "Hoàn thành",
  failed: "Lỗi",
};

export const AUDIT_ACTIONS = [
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
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export const auditActionLabels: Record<AuditAction, string> = {
  create: "Tạo mới",
  update: "Cập nhật",
  delete: "Xóa",
  submit: "Nộp",
  approve: "Duyệt",
  return: "Trả lại",
  score: "Chấm điểm",
  publish: "Công bố",
  close: "Đóng",
  rework: "Yêu cầu làm lại",
  lock: "Khóa",
  role_change: "Đổi vai trò",
  setting_change: "Đổi tham số",
  login: "Đăng nhập",
};

export const MEDIA_KINDS = ["before", "after", "sample_pass", "sample_fail", "redtag", "other"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const mediaKindLabels: Record<MediaKind, string> = {
  before: "Ảnh trước",
  after: "Ảnh sau",
  sample_pass: "Ảnh mẫu đạt",
  sample_fail: "Ảnh mẫu không đạt",
  redtag: "Ảnh thẻ đỏ",
  other: "Ảnh khác",
};
