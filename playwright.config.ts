import { defineConfig, devices } from "@playwright/test";

/**
 * E2E giao diện mobile (docs/08 mục 3, bước 3 đến 6).
 * Chạy trên máy có trình duyệt: `pnpm exec playwright install chromium` một lần,
 * rồi `pnpm db:reset && pnpm build && pnpm e2e`.
 * Dữ liệu dựa trên seed APP_DEMO=true; mỗi lần chạy nên reset DB trước.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
  },
  projects: [
    {
      name: "mobile-375",
      use: { ...devices["iPhone 13"], browserName: "chromium", viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "pnpm start",
        url: "http://localhost:3000/login",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});
