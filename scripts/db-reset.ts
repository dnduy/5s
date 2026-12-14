import "./_env";
import { execSync } from "node:child_process";
import { assertSafeToReset } from "../src/server/db/reset-guard";
import { dropAll, runMigrations } from "../src/server/db/migrate";

// drop + migrate + seed. KHÔNG BAO GIỜ chạy trên nhánh Neon main.
async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
  assertSafeToReset({ url, neonBranch: process.env.NEON_BRANCH, nodeEnv: process.env.NODE_ENV });
  await dropAll(url!);
  await runMigrations(url!);
  console.log("Đã xóa và áp lại migration.");
  execSync("tsx scripts/seed.ts", { stdio: "inherit" });
  if (process.env.APP_DEMO === "true") execSync("tsx scripts/seed-demo.ts", { stdio: "inherit" });
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
