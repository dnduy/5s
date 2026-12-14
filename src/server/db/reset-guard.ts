/**
 * Chặn db:reset trên nhánh production (Neon `main`).
 * Từ chối khi: NEON_BRANCH=main, NODE_ENV=production, hoặc host Neon mà không khai báo NEON_BRANCH.
 */
export function assertSafeToReset(env: { url?: string; neonBranch?: string; nodeEnv?: string }): void {
  if (!env.url) throw new Error("Thiếu DATABASE_URL_UNPOOLED / DATABASE_URL.");
  if (env.nodeEnv === "production") throw new Error("Từ chối db:reset khi NODE_ENV=production.");
  const branch = (env.neonBranch ?? "").trim().toLowerCase();
  if (branch === "main" || branch === "production") {
    throw new Error("Từ chối db:reset trên nhánh Neon main.");
  }
  let host = "";
  try {
    host = new URL(env.url).hostname;
  } catch {
    throw new Error("Chuỗi kết nối không hợp lệ.");
  }
  if (host.endsWith(".neon.tech")) {
    if (!branch) throw new Error("Chuỗi kết nối Neon nhưng chưa khai báo NEON_BRANCH; từ chối db:reset.");
    if (/(^|[-.])main([-.]|$)/.test(host.split(".")[0] ?? "")) {
      throw new Error("Host Neon có dấu hiệu nhánh main; từ chối db:reset.");
    }
  }
}
