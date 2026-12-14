import { config } from "dotenv";

// Nạp biến môi trường cho script chạy bằng tsx (Next tự nạp khi chạy app).
config({ path: [".env.local", ".env"], quiet: true });
