import { expect, type Page } from "@playwright/test";

export const PASSWORD = process.env.E2E_PASSWORD ?? "password";

export const accounts = {
  coordinator: "dieuphoi@demo.local",
  unitHead: "truongkhoa.nhiet@demo.local",
  focal: "daumoi.nhiet@demo.local",
  auditor: "kiemtravien@demo.local",
  member: "thanhvien@demo.local",
  leadership: "lanhdao@demo.local",
  admin: "admin@demo.local",
} as const;

/** Ảnh PNG 1x1 hợp lệ để tải lên (sharp đọc được). */
export const tinyPng = {
  name: "anh.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
};

export async function login(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu").fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  // Seed demo bắt đổi mật khẩu lần đầu; tắt cờ này trước khi chạy e2e (xem docs/uat-checklist.md).
  await expect(page, "tài khoản còn cờ đổi mật khẩu lần đầu").not.toHaveURL(/\/change-password/);
}

/** Không có thanh cuộn ngang ở bề rộng 375px. */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "trang bị tràn ngang").toBeLessThanOrEqual(1);
}

export function acceptDialogs(page: Page) {
  page.on("dialog", (d) => void d.accept());
}
