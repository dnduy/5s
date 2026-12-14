import { config } from "dotenv";
import { assertSafeToReset } from "../../src/server/db/reset-guard";
import { dropAll, runMigrations } from "../../src/server/db/migrate";

/** Tạo lại DB test sạch một lần cho mỗi lượt chạy. */
export default async function setup() {
  config({ path: [".env.test", ".env.local", ".env"], quiet: true });
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("Thiếu TEST_DATABASE_URL.");
  assertSafeToReset({ url, neonBranch: process.env.TEST_NEON_BRANCH ?? "test", nodeEnv: "test" });
  await dropAll(url);
  await runMigrations(url);
  process.env.DATABASE_URL = url;
  const { db } = await import("../../src/server/db");
  const { seedBase } = await import("../../src/server/seed/base");
  await seedBase(db);
  await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
}
