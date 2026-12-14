// Cấu hình menu. Mỗi mục gắn permission (docs/05); layout lọc theo quyền của người dùng.
export interface NavItem {
  href: string;
  label: string;
  icon: string;
  /** Hiện khi người dùng có ít nhất một quyền trong danh sách. Bỏ trống = mọi người đã đăng nhập. */
  perm?: string[];
  mobile?: string;
  badge?: "corrective" | "alerts";
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

const ORG_VIEW = ["units.manage", "areas.manage", "areas.assign_responsible", "dashboard.school", "dashboard.unit"];

export const NAV: NavGroup[] = [
  {
    label: "Điều hành",
    items: [
      { href: "/", label: "Trang chủ", icon: "layout-dashboard", mobile: "Trang chủ" },
      {
        href: "/self-assessments",
        label: "Tự đánh giá",
        icon: "list-checks",
        perm: [
          "self_assessment.edit",
          "self_assessment.submit",
          "self_assessment.confirm",
          "self_assessment.review",
          "dashboard.school",
          "dashboard.unit",
        ],
        mobile: "Chấm điểm",
      },
      {
        href: "/inspections",
        label: "Kiểm tra",
        icon: "search",
        perm: ["inspections.schedule", "inspections.score", "inspections.feedback", "dashboard.school", "dashboard.unit"],
        mobile: "Kiểm tra",
      },
      {
        href: "/corrective",
        label: "Khắc phục",
        icon: "wrench",
        perm: ["corrective.update", "corrective.verify_close", "corrective.approve_due", "dashboard.school", "dashboard.unit"],
        mobile: "Khắc phục",
        badge: "corrective",
      },
      {
        href: "/red-tags",
        label: "Thẻ đỏ",
        icon: "tag",
        perm: ["red_tags.create", "red_tags.decide", "dashboard.school", "dashboard.unit"],
      },
      { href: "/forecast", label: "Dự báo", icon: "trending-up", perm: ["dashboard.school", "dashboard.unit"] },
      { href: "/reports", label: "Báo cáo kỳ", icon: "file-bar-chart", perm: ["reports.export"] },
      { href: "/alerts", label: "Cảnh báo", icon: "bell", mobile: "Cảnh báo", badge: "alerts" },
      { href: "/cycles", label: "Chu kỳ 5S", icon: "clipboard-list", perm: ["cycles.manage", "dashboard.school"] },
      {
        href: "/plans",
        label: "Kế hoạch đơn vị",
        icon: "clipboard-check",
        perm: ["plans.edit", "plans.approve", "cycles.manage", "dashboard.school"],
        mobile: "Kế hoạch",
      },
      { href: "/daily-log", label: "Nhật ký 5S", icon: "book-open", perm: ["daily_log.write"], mobile: "Nhật ký" },
      { href: "/guides", label: "Hướng dẫn 5S", icon: "book", mobile: "Hướng dẫn" },
      { href: "/training", label: "Đào tạo", icon: "graduation-cap", perm: ["training.learn", "training.manage"], mobile: "Đào tạo" },
    ],
  },
  {
    label: "Tổ chức",
    items: [
      { href: "/units", label: "Đơn vị", icon: "building", perm: ORG_VIEW },
      { href: "/areas", label: "Khu vực", icon: "map-pin", perm: ORG_VIEW, mobile: "Khu vực" },
      {
        href: "/config-warnings",
        label: "Cảnh báo cấu hình",
        icon: "shield",
        perm: ["areas.manage", "areas.assign_responsible"],
      },
    ],
  },
  {
    label: "Thiết lập 5S",
    items: [{ href: "/criteria", label: "Bộ tiêu chí", icon: "list-checks", perm: ["criteria.manage"] }],
  },
  {
    label: "Cá nhân",
    items: [{ href: "/account", label: "Tài khoản và thông báo", icon: "user-cog" }],
  },
  {
    label: "Quản trị",
    items: [
      { href: "/admin/users", label: "Người dùng", icon: "users", perm: ["users.manage"] },
      { href: "/admin/settings", label: "Tham số hệ thống", icon: "settings", perm: ["settings.manage"] },
      { href: "/audit", label: "Nhật ký thao tác", icon: "history", perm: ["audit.view"] },
    ],
  },
];

/** Lọc menu theo tập quyền; bỏ nhóm rỗng. */
export function filterNav(perms: { has(p: string): boolean }, nav: NavGroup[] = NAV): NavGroup[] {
  return nav
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || i.perm.some((p) => perms.has(p))) }))
    .filter((g) => g.items.length > 0);
}

export function mobileItems(groups: NavGroup[], max = 5): NavItem[] {
  return groups
    .flatMap((g) => g.items)
    .filter((i) => i.mobile)
    .slice(0, max);
}
