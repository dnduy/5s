import "./_env";
import { runMigrations } from "../src/server/db/migrate";

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error("Thiếu DATABASE_URL_UNPOOLED.");
  process.exit(1);
}
runMigrations(url)
  .then(() => {
    console.log("Đã áp migration.");
    process.exit(0);
  })
  .catch((e) => {
    console.error("Migration lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
