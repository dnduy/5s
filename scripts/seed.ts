import "./_env";
import { db } from "../src/server/db";
import { seedBase } from "../src/server/seed/base";

seedBase(db)
  .then(() => {
    console.log("Đã seed dữ liệu cấu hình.");
    process.exit(0);
  })
  .catch((e) => {
    console.error("Seed lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
