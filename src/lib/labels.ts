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

/** Lớp pill theo bản demo: xs (xanh), tot (lam), dat (vàng), kem (đỏ). */
export const classificationPill: Record<Classification, string> = {
  excellent: "pill-xs",
  good: "pill-tot",
  pass: "pill-dat",
  needs_improvement: "pill-kem",
};

/** Nhóm so sánh (area_types.peer_group). BR-32: chỉ xếp hạng trong cùng nhóm. */
export const peerGroupLabels: Record<string, string> = {
  workshop: "Xưởng thực hành",
  lab: "Phòng thí nghiệm, phòng máy",
  office: "Văn phòng",
  classroom: "Phòng học",
  storage: "Kho",
  public: "Khu vực công cộng",
  sport: "Khu thể thao",
};
export const peerGroupLabel = (g: string) => peerGroupLabels[g] ?? g;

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
  "open",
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
  open: "Mở",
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

// ---------- P02: bộ tiêu chí ----------
export const CRITERIA_SET_STATUSES = ["draft", "locked"] as const;
export type CriteriaSetStatus = (typeof CRITERIA_SET_STATUSES)[number];
export const criteriaSetStatusLabels: Record<CriteriaSetStatus, string> = {
  draft: "Bản nháp",
  locked: "Đã khóa",
};

export const FIVE_S = ["S1", "S2", "S3", "S4", "S5"] as const;
export type FiveS = (typeof FIVE_S)[number];
export const fiveSLabels: Record<FiveS, string> = {
  S1: "S1 Sàng lọc",
  S2: "S2 Sắp xếp",
  S3: "S3 Sạch sẽ",
  S4: "S4 Săn sóc",
  S5: "S5 Sẵn sàng",
};
/** Màu nhóm S lấy theo bản demo. */
export const fiveSColors: Record<FiveS, string> = {
  S1: "#BE3A2B",
  S2: "#D97A06",
  S3: "#0E7C7B",
  S4: "#2563A8",
  S5: "#5B4A8A",
};

export const SEVERITIES = ["safety", "housekeeping", "procurement"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const severityLabels: Record<Severity, string> = {
  safety: "An toàn",
  housekeeping: "Ngăn nắp, vệ sinh",
  procurement: "Cần mua sắm, sửa chữa",
};

// P03
export const PERIOD_TYPES = ["semester", "month"] as const;
export type PeriodType = (typeof PERIOD_TYPES)[number];
export const periodTypeLabels: Record<PeriodType, string> = { semester: "Học kỳ", month: "Tháng" };

export const CYCLE_STATUSES = ["draft", "open", "closed"] as const;
export type CycleStatus = (typeof CYCLE_STATUSES)[number];
export const cycleStatusLabels: Record<CycleStatus, string> = {
  draft: "Đang chuẩn bị",
  open: "Đang diễn ra",
  closed: "Đã đóng",
};

export const SEMESTER_PHASES = ["early", "mid", "late"] as const;
export type SemesterPhase = (typeof SEMESTER_PHASES)[number];
export const semesterPhaseLabels: Record<SemesterPhase, string> = {
  early: "Đầu kỳ",
  mid: "Giữa kỳ",
  late: "Cuối kỳ",
};

export const PLAN_STATUSES = ["draft", "submitted", "approved", "returned"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const planStatusLabels: Record<PlanStatus, string> = {
  draft: "Đang lập",
  submitted: "Chờ duyệt",
  approved: "Đã duyệt",
  returned: "Bị trả lại",
};
export const planStatusPill: Record<PlanStatus, string> = {
  draft: "pill-gray",
  submitted: "pill-soon",
  approved: "pill-done",
  returned: "pill-over",
};

export const SCHEDULE_KINDS = ["self_clean", "self_check", "five_minute_check"] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];
export const scheduleKindLabels: Record<ScheduleKind, string> = {
  self_clean: "Tự vệ sinh",
  self_check: "Tự kiểm tra",
  five_minute_check: "Kiểm tra 5 phút đầu/cuối buổi",
};

export const DAILY_SESSIONS = ["start", "end"] as const;
export type DailySession = (typeof DAILY_SESSIONS)[number];
export const dailySessionLabels: Record<DailySession, string> = { start: "Đầu buổi", end: "Cuối buổi" };

// P04 - Phiếu đánh giá
export const ASSESSMENT_KINDS = ["self", "inspection"] as const;
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number];
export const assessmentKindLabels: Record<AssessmentKind, string> = {
  self: "Tự đánh giá",
  inspection: "Kiểm tra",
};

/** BR-10. `submitted` chỉ là bước trung gian, nộp xong chuyển ngay sang `pending_review`. */
export const SELF_ASSESSMENT_STATUSES = ["draft", "submitted", "pending_review", "approved", "returned"] as const;
export type SelfAssessmentStatus = (typeof SELF_ASSESSMENT_STATUSES)[number];
export const selfAssessmentStatusLabels: Record<SelfAssessmentStatus, string> = {
  draft: "Đang chấm",
  submitted: "Đã nộp",
  pending_review: "Chờ Ban Điều phối duyệt",
  approved: "Đã duyệt",
  returned: "Bị trả lại",
};
export const selfAssessmentStatusPill: Record<SelfAssessmentStatus, string> = {
  draft: "pill-gray",
  submitted: "pill-soon",
  pending_review: "pill-soon",
  approved: "pill-done",
  returned: "pill-over",
};

/** BR-13. Dùng từ P05. */
export const INSPECTION_STATUSES = ["not_started", "in_progress", "published", "has_feedback"] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];
export const inspectionStatusLabels: Record<InspectionStatus, string> = {
  not_started: "Chưa chấm",
  in_progress: "Đang chấm",
  published: "Đã công bố",
  has_feedback: "Có ý kiến phản hồi",
};
export const inspectionStatusPill: Record<InspectionStatus, string> = {
  not_started: "pill-gray",
  in_progress: "pill-doing",
  published: "pill-done",
  has_feedback: "pill-violet",
};

export const INSPECTION_TYPES = ["periodic", "surprise", "cross"] as const;
export type InspectionType = (typeof INSPECTION_TYPES)[number];
export const inspectionTypeLabels: Record<InspectionType, string> = {
  periodic: "Định kỳ",
  surprise: "Đột xuất",
  cross: "Chéo",
};

export const scoreLabels: Record<1 | 2 | 3 | 4, string> = { 1: "Chưa đạt", 2: "Đạt", 3: "Tốt", 4: "Xuất sắc" };

/** BR-20. Dùng từ P06. "Quá hạn" là cờ tính từ hạn, không phải trạng thái. */
export const CORRECTIVE_STATUSES = ["new", "in_progress", "pending_verification", "rework", "closed"] as const;
export type CorrectiveStatus = (typeof CORRECTIVE_STATUSES)[number];
export const correctiveStatusLabels: Record<CorrectiveStatus, string> = {
  new: "Mới",
  in_progress: "Đang khắc phục",
  pending_verification: "Chờ xác nhận",
  rework: "Yêu cầu làm lại",
  closed: "Đã đóng",
};
export const correctiveStatusPill: Record<CorrectiveStatus, string> = {
  new: "pill-gray",
  in_progress: "pill-soon",
  pending_verification: "pill-tot",
  rework: "pill-violet",
  closed: "pill-done",
};
export const correctiveUpdateLabels: Record<string, string> = {
  create: "Tạo yêu cầu",
  progress: "Cập nhật tiến độ",
  submit: "Gửi xác nhận",
  approve: "Xác nhận đạt, đóng việc",
  rework: "Yêu cầu làm lại",
  extend: "Gia hạn",
  recurred: "Phát sinh lại",
  due_set: "Duyệt hạn",
  assign: "Giao kiểm tra viên phúc tra",
};

export const ALERT_TYPES = [
  "late_self_assessment",
  "overdue_corrective",
  "red_tag_backlog",
  "score_drop",
  "safety_fail",
  "untrained_scorer",
  "training_overdue",
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export const alertTypeLabels: Record<AlertType, string> = {
  late_self_assessment: "Chậm nộp tự đánh giá",
  overdue_corrective: "Khắc phục quá hạn",
  red_tag_backlog: "Thẻ đỏ tồn đọng",
  score_drop: "Điểm tụt",
  safety_fail: "Lỗi an toàn",
  untrained_scorer: "Người chấm chưa qua đào tạo",
  training_overdue: "Khóa đào tạo quá hạn",
};
export const ALERT_LEVELS = ["remind", "warning", "escalated"] as const;
export type AlertLevel = (typeof ALERT_LEVELS)[number];
export const alertLevelLabels: Record<AlertLevel, string> = { remind: "NHẮC", warning: "CẢNH BÁO", escalated: "LEO THANG" };
export const alertLevelClass: Record<AlertLevel, string> = { remind: "lvl-1", warning: "lvl-2", escalated: "lvl-3" };

export const RED_TAG_STATUSES = ["tagged", "pending_decision", "keep", "relocate", "disposed"] as const;
export type RedTagStatusCode = (typeof RED_TAG_STATUSES)[number];
export const redTagStatusLabels: Record<RedTagStatusCode, string> = {
  tagged: "Mới dán",
  pending_decision: "Chờ quyết định",
  keep: "Giữ lại",
  relocate: "Chuyển nơi khác",
  disposed: "Đã loại bỏ",
};
export const redTagStatusPill: Record<RedTagStatusCode, string> = {
  tagged: "pill-soon",
  pending_decision: "pill-violet",
  keep: "pill-tot",
  relocate: "pill-tot",
  disposed: "pill-done",
};
export const RED_TAG_DECISIONS = ["keep", "relocate", "dispose"] as const;
export const redTagDecisionLabels: Record<(typeof RED_TAG_DECISIONS)[number], string> = {
  keep: "Giữ lại",
  relocate: "Chuyển nơi khác",
  dispose: "Loại bỏ",
};
/** Lý do hay gặp để chọn nhanh khi dán thẻ trên điện thoại. */
export const RED_TAG_REASONS = ["Hỏng, chờ sửa", "Không dùng đến", "Thừa so với nhu cầu", "Không rõ chủ sở hữu", "Hết hạn sử dụng"] as const;

// P09: tài liệu hướng dẫn
export const guideCategoryLabels: Record<string, string> = {
  regulation: "Quy định",
  guide: "Hướng dẫn",
  sample_image: "Ảnh mẫu",
  video: "Video",
  faq: "Hỏi đáp",
};

// P10: đào tạo
export const TRAINING_AUDIENCES = ["all_staff", "unit_leads", "auditors", "leadership"] as const;
export type TrainingAudience = (typeof TRAINING_AUDIENCES)[number];
export const trainingAudienceLabels: Record<TrainingAudience, string> = {
  all_staff: "Toàn thể cán bộ, giảng viên và sinh viên trực xưởng",
  unit_leads: "Trưởng đơn vị và đầu mối 5S",
  auditors: "Kiểm tra viên nội bộ",
  leadership: "Lãnh đạo nhà trường",
};
export const TRAINING_STATUSES = ["assigned", "in_progress", "completed", "overdue"] as const;
export type TrainingStatus = (typeof TRAINING_STATUSES)[number];
export const trainingStatusLabels: Record<TrainingStatus, string> = {
  assigned: "Chưa học",
  in_progress: "Đang học",
  completed: "Đã hoàn thành",
  overdue: "Quá hạn",
};
export const trainingStatusClass: Record<TrainingStatus, string> = {
  assigned: "pill pill-gray",
  in_progress: "pill pill-doing",
  completed: "pill pill-done",
  overdue: "pill pill-over",
};
export const COURSE_MATERIAL_TYPES = ["document", "video", "image", "link"] as const;
export type CourseMaterialType = (typeof COURSE_MATERIAL_TYPES)[number];
export const courseMaterialTypeLabels: Record<CourseMaterialType, string> = {
  document: "Tài liệu",
  video: "Video",
  image: "Hình ảnh",
  link: "Liên kết",
};
