import "./_env";
import { db } from "../src/server/db";
import { seedDemo } from "../src/server/seed/demo";

// Chỉ chạy khi APP_DEMO=true; không bao giờ chạy ở production.
if (process.env.APP_DEMO !== "true") {
  console.log("Bỏ qua seed-demo (APP_DEMO khác true).");
  process.exit(0);
}
if (process.env.NODE_ENV === "production" || process.env.NEON_BRANCH === "main") {
  console.error("Từ chối seed-demo trên production.");
  process.exit(1);
}
seedDemo(db)
  .then(() => {
    console.log("Đã seed DỮ LIỆU MẪU.");
    process.exit(0);
  })
  .catch((e) => {
    console.error("Seed demo lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
