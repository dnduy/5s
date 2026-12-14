import { config } from "dotenv";

config({ path: [".env.test", ".env.local", ".env"], quiet: true });
// Integration test luôn chạy trên DB test riêng, không bao giờ trên DB dev/prod.
if (!process.env.TEST_DATABASE_URL) throw new Error("Thiếu TEST_DATABASE_URL cho integration test.");
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL_UNPOOLED = process.env.TEST_DATABASE_URL;
process.env.MEDIA_LOCAL_DIR = ".data/test-media";
process.env.CRON_SECRET = "test-cron-secret";
process.env.BETTER_AUTH_SECRET ??= "test-secret-0123456789abcdef0123456789";
