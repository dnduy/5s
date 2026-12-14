// Ma trận quyền (docs/05). Đây là nguồn để seed bảng roles/permissions/role_permissions.
// Khi chạy, quyền của người dùng đọc từ DB (role_permissions), không đọc từ hằng số này.
import type { PermissionScope, RoleCode } from "@/lib/labels";

export const PERMISSIONS = {
  "users.manage": { name: "Quản lý người dùng", scope: "global" },
  "roles.assign": { name: "Gán vai trò", scope: "global" },
  "settings.manage": { name: "Quản lý tham số hệ thống", scope: "global" },
  "units.manage": { name: "Quản lý đơn vị", scope: "global" },
  "areas.manage": { name: "Quản lý khu vực", scope: "global" },
  "areas.assign_responsible": { name: "Gán người phụ trách khu vực", scope: "unit" },
  "criteria.manage": { name: "Quản lý bộ tiêu chí", scope: "global" },
  "criteria.lock": { name: "Khóa bộ tiêu chí", scope: "global" },
  "cycles.manage": { name: "Quản lý kỳ đánh giá", scope: "global" },
  "cycles.close": { name: "Đóng kỳ đánh giá", scope: "global" },
  "plans.edit": { name: "Lập kế hoạch 5S đơn vị", scope: "unit" },
  "plans.approve": { name: "Phê duyệt kế hoạch 5S đơn vị", scope: "unit" },
  "self_assessment.edit": { name: "Chấm tự đánh giá", scope: "unit" },
  "self_assessment.submit": { name: "Nộp tự đánh giá", scope: "unit" },
  "self_assessment.confirm": { name: "Trưởng đơn vị xác nhận tự đánh giá", scope: "unit" },
  "self_assessment.review": { name: "Duyệt hoặc trả lại tự đánh giá", scope: "global" },
  "inspections.schedule": { name: "Lập lịch kiểm tra", scope: "global" },
  "inspections.score": { name: "Chấm kiểm tra", scope: "assigned" },
  "inspections.feedback": { name: "Phản hồi kết quả kiểm tra", scope: "unit" },
  "corrective.update": { name: "Cập nhật tiến độ khắc phục", scope: "unit" },
  "corrective.verify_close": { name: "Xác nhận và đóng việc khắc phục", scope: "assigned" },
  "corrective.approve_due": { name: "Duyệt hạn khắc phục cần mua sắm", scope: "global" },
  "red_tags.create": { name: "Gắn thẻ đỏ", scope: "unit" },
  "red_tags.decide": { name: "Quyết định xử lý thẻ đỏ", scope: "unit" },
  "training.manage": { name: "Quản lý đào tạo", scope: "global" },
  "training.learn": { name: "Học khóa đào tạo", scope: "global" },
  "dashboard.school": { name: "Xem tổng quan toàn trường", scope: "global" },
  "dashboard.unit": { name: "Xem tổng quan đơn vị", scope: "unit" },
  "reports.export": { name: "Xuất báo cáo", scope: "unit" },
  "audit.view": { name: "Tra cứu nhật ký thao tác", scope: "global" },
  "guides.manage": { name: "Quản lý tài liệu hướng dẫn", scope: "global" },
  "daily_log.write": { name: "Ghi nhật ký 5S hằng ngày", scope: "unit" },
} as const satisfies Record<string, { name: string; scope: PermissionScope }>;

export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_CODES = Object.keys(PERMISSIONS) as Permission[];

const G = "global" as const;
const U = "unit" as const;
const A = "assigned" as const;

/** ✔ = global; ◐ = unit (trưởng, đầu mối, thành viên) hoặc assigned (kiểm tra viên). */
export const ROLE_MATRIX: Record<RoleCode, Partial<Record<Permission, PermissionScope>>> = {
  admin: {
    "users.manage": G,
    "roles.assign": G,
    "settings.manage": G,
    "units.manage": G,
    "areas.manage": G,
    "areas.assign_responsible": G,
    "training.learn": G,
    "audit.view": G,
  },
  coordinator: {
    "units.manage": G,
    "areas.manage": G,
    "areas.assign_responsible": G,
    "criteria.manage": G,
    "criteria.lock": G,
    "cycles.manage": G,
    "cycles.close": G,
    "self_assessment.review": G,
    "inspections.schedule": G,
    "inspections.score": G,
    "corrective.verify_close": G,
    "corrective.approve_due": G,
    "red_tags.create": G,
    "red_tags.decide": G,
    "training.manage": G,
    "training.learn": G,
    "dashboard.school": G,
    "dashboard.unit": G,
    "reports.export": G,
    "audit.view": G,
    "guides.manage": G,
  },
  unit_head: {
    "areas.assign_responsible": U,
    "plans.edit": U,
    "plans.approve": U,
    "self_assessment.confirm": U,
    "inspections.feedback": U,
    "corrective.update": U,
    "red_tags.create": U,
    "red_tags.decide": U,
    "training.learn": G,
    "dashboard.unit": U,
    "reports.export": U,
    "daily_log.write": U,
  },
  unit_focal: {
    "areas.assign_responsible": U,
    "plans.edit": U,
    "self_assessment.edit": U,
    "self_assessment.submit": U,
    "inspections.feedback": U,
    "corrective.update": U,
    "red_tags.create": U,
    "training.learn": G,
    "dashboard.unit": U,
    "reports.export": U,
    "daily_log.write": U,
  },
  auditor: {
    "inspections.score": A,
    "corrective.verify_close": A,
    "training.learn": G,
  },
  member: {
    "red_tags.create": U,
    "training.learn": G,
    "dashboard.unit": U,
    "daily_log.write": U,
  },
  leadership: {
    "training.learn": G,
    "dashboard.school": G,
    "dashboard.unit": G,
    "reports.export": G,
  },
};

const SCOPE_RANK: Record<PermissionScope, number> = { assigned: 1, unit: 2, global: 3 };

/** Gộp quyền của nhiều vai trò, giữ phạm vi rộng nhất. */
export function mergeScopes(list: { permission: string; scope: PermissionScope }[]): Map<string, PermissionScope> {
  const m = new Map<string, PermissionScope>();
  for (const { permission, scope } of list) {
    const cur = m.get(permission);
    if (!cur || SCOPE_RANK[scope] > SCOPE_RANK[cur]) m.set(permission, scope);
  }
  return m;
}

/** Quyền theo mã vai trò, dùng cho test và khi chưa có DB. */
export function permissionsForRoles(roles: readonly RoleCode[]): Map<string, PermissionScope> {
  return mergeScopes(
    roles.flatMap((r) =>
      Object.entries(ROLE_MATRIX[r]).map(([permission, scope]) => ({ permission, scope: scope as PermissionScope })),
    ),
  );
}
