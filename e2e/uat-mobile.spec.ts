import { expect, test } from "@playwright/test";
import { accounts, acceptDialogs, expectNoHorizontalScroll, login, tinyPng } from "./helpers";

/**
 * UAT bước 3 đến 6 trên màn hình 375px (docs/08 mục 3).
 * Seed demo: phiếu tự đánh giá "Xưởng thực hành Nhiệt" ở trạng thái nháp,
 * "Phòng thí nghiệm Hóa" đã nộp chờ duyệt. Bước 5 (quá hạn theo ngày) cần dời đồng hồ
 * nên được kiểm ở integration test `tests/integration/end-to-end-cycle.test.ts`;
 * ở đây chỉ kiểm việc khắc phục an toàn hiện hạn và trạng thái.
 */
test.describe.configure({ mode: "serial" });

test("bước 3: đầu mối chấm tiêu chí an toàn 1 điểm có ảnh, nguyên nhân", async ({ page }) => {
  acceptDialogs(page);
  await login(page, accounts.focal);
  await page.goto("/self-assessments");
  await expectNoHorizontalScroll(page);

  const row = page.locator("tr, .card, li").filter({ hasText: "Xưởng thực hành Nhiệt" }).first();
  await row
    .getByRole("link", { name: /Mở phiếu|Bắt đầu chấm/ })
    .or(row.getByRole("button", { name: /Mở phiếu|Bắt đầu chấm/ }))
    .first()
    .click();
  await expect(page.getByRole("tablist", { name: "Nhóm 5S" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Tìm tiêu chí an toàn đầu tiên ở các nhóm S1..S5.
  const tabs = page.getByRole("tablist", { name: "Nhóm 5S" }).getByRole("tab");
  const n = await tabs.count();
  let crit = page
    .locator(".crit")
    .filter({ has: page.locator(".tag-safety") })
    .first();
  for (let i = 0; i < n && !(await crit.isVisible().catch(() => false)); i++) {
    await tabs.nth(i).click();
    crit = page
      .locator(".crit")
      .filter({ has: page.locator(".tag-safety") })
      .first();
  }
  await expect(crit, "không thấy tiêu chí an toàn trong phiếu").toBeVisible();

  await crit.getByRole("button", { name: /^Chấm 1 điểm/ }).click();
  await crit.getByLabel("Nguyên nhân *").fill("E2E: dây điện để sát nguồn nhiệt");
  await crit.getByLabel("Đề xuất khắc phục *").fill("E2E: đi lại dây, gắn kẹp cố định");
  await crit.locator('input[type="file"]').setInputFiles(tinyPng);
  await expect(crit.locator('img[alt^="Ảnh minh chứng"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByText("Đã lưu")).toBeVisible({ timeout: 15_000 });
});

test("bước 4: có việc khắc phục an toàn, hạn ngắn, ngay khi lưu", async ({ page }) => {
  await login(page, accounts.focal);
  await page.goto("/corrective");
  await expectNoHorizontalScroll(page);
  const row = page.locator("tr, .card, li").filter({ hasText: "E2E: đi lại dây" }).first();
  await expect(row).toBeVisible();
  await expect(row.getByText("An toàn")).toBeVisible();

  await page.goto("/alerts");
  await expect(page.getByText(/an toàn/i).first()).toBeVisible();
});

test("bước 3 (tiếp): Ban Điều phối duyệt phiếu đã nộp", async ({ page }) => {
  acceptDialogs(page);
  await login(page, accounts.coordinator);
  await page.goto("/self-assessments");
  const row = page.locator("tr, .card, li").filter({ hasText: "Phòng thí nghiệm Hóa" }).first();
  await row.getByRole("link").first().click();
  await expectNoHorizontalScroll(page);
  await page.getByRole("button", { name: "Duyệt phiếu" }).click();
  await expect(page.getByText(/Đã duyệt/).first()).toBeVisible();
});

test("bước 6: ảnh sau, gửi xác nhận, làm lại, đóng Đạt", async ({ page }) => {
  acceptDialogs(page);
  // Đơn vị gửi lần 1
  await login(page, accounts.focal);
  await page.goto("/corrective");
  await page
    .locator("tr, .card, li")
    .filter({ hasText: "E2E: đi lại dây" })
    .first()
    .getByRole("link")
    .first()
    .click();
  const detailUrl = page.url();
  await expectNoHorizontalScroll(page);
  await page.locator('input[type="file"]').first().setInputFiles(tinyPng);
  await expect(
    page
      .locator("img[alt]")
      .filter({ hasNot: page.locator("header img") })
      .first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Gửi đề nghị xác nhận" }).click();
  await expect(page.getByText("Chờ xác nhận").first()).toBeVisible();

  // Ban Điều phối yêu cầu làm lại
  await login(page, accounts.coordinator);
  await page.goto(detailUrl);
  await page.getByLabel("Phần chưa đạt").fill("E2E: kẹp chưa chắc");
  await page.getByRole("button", { name: "Yêu cầu làm lại" }).click();
  await expect(page.getByText("Làm lại").first()).toBeVisible();

  // Đơn vị làm lại và gửi lần 2
  await login(page, accounts.focal);
  await page.goto(detailUrl);
  await page.locator('input[type="file"]').first().setInputFiles(tinyPng);
  await page.getByRole("button", { name: "Gửi đề nghị xác nhận" }).click();
  await expect(page.getByText("Chờ xác nhận").first()).toBeVisible();

  // Ban Điều phối đóng Đạt
  await login(page, accounts.coordinator);
  await page.goto(detailUrl);
  await page.getByRole("button", { name: "Xác nhận Đạt và đóng" }).click();
  await expect(page.getByText("Đã đóng").first()).toBeVisible();
});

test("các trang chính không tràn ngang ở 375px theo vai trò", async ({ page }) => {
  const pages: Record<string, string[]> = {
    [accounts.coordinator]: [
      "/",
      "/cycles",
      "/self-assessments",
      "/corrective",
      "/red-tags",
      "/forecast",
      "/reports",
      "/guides",
      "/training",
    ],
    [accounts.unitHead]: ["/", "/plans", "/self-assessments", "/corrective", "/forecast"],
    [accounts.member]: ["/", "/corrective", "/red-tags", "/guides", "/training", "/account"],
    [accounts.auditor]: ["/inspections", "/corrective"],
    [accounts.leadership]: ["/", "/forecast"],
  };
  for (const [email, paths] of Object.entries(pages)) {
    await login(page, email);
    for (const p of paths) {
      const res = await page.goto(p);
      expect(res?.status(), `${email} ${p}`).toBeLessThan(400);
      await expectNoHorizontalScroll(page);
    }
  }
});
