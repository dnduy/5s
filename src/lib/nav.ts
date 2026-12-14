// Cấu hình menu. Mỗi mục gắn permission (docs/05); layout lọc theo quyền của người dùng.
export interface NavItem {
  href: string;
  label: string;
  icon: string;
  perm?: string | string[];
  mobile?: string;
  badge?: "corrective" | "alerts";
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: "Điều hành",
    items: [{ href: "/", label: "Trang chủ", icon: "layout-dashboard", mobile: "Trang chủ" }],
  },
];
