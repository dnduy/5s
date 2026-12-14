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

// ---------- P01 ----------
export const UNIT_TYPES = ["faculty", "office", "center"] as const;
export type UnitType = (typeof UNIT_TYPES)[number];
export const unitTypeLabels: Record<UnitType, string> = {
  faculty: "Khoa",
  office: "Phòng",
  center: "Trung tâm",
};

export const RISK_LEVELS = ["high", "normal"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const riskLevelLabels: Record<RiskLevel, string> = {
  high: "Rủi ro cao",
  normal: "Bình thường",
};

export const PERMISSION_SCOPES = ["global", "unit", "assigned"] as const;
export type PermissionScope = (typeof PERMISSION_SCOPES)[number];
export const permissionScopeLabels: Record<PermissionScope, string> = {
  global: "Toàn trường",
  unit: "Đơn vị mình",
  assigned: "Khu vực được giao",
};

export const ROLE_CODES = ["admin", "coordinator", "unit_head", "unit_focal", "auditor", "member", "leadership"] as const;
export type RoleCode = (typeof ROLE_CODES)[number];
export const roleLabels: Record<RoleCode, string> = {
  admin: "Quản trị hệ thống",
  coordinator: "Ban Điều phối 5S",
  unit_head: "Trưởng đơn vị",
  unit_focal: "Đầu mối 5S đơn vị",
  auditor: "Kiểm tra viên nội bộ",
  member: "Thành viên đơn vị",
  leadership: "Lãnh đạo nhà trường",
};

export const PEER_GROUP_LABELS: Record<string, string> = {
  classroom: "Phòng học",
  lab: "Phòng thí nghiệm / Lab",
  workshop: "Xưởng thực hành",
  office: "Văn phòng",
  storage: "Kho",
  public: "Khu vực công cộng",
  sport: "Sân thể chất",
};
