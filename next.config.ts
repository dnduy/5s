import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Giữ nguyên AGENTS.md của chủ dự án (next dev mặc định ghi thêm khối quy tắc vào file này).
  agentRules: false,
  // sharp, pg chạy ở Node runtime; không bundle.
  serverExternalPackages: ["sharp", "pg", "@react-pdf/renderer", "exceljs"],
  experimental: {
    authInterrupts: true,
    serverActions: { bodySizeLimit: "4mb" },
  },
  poweredByHeader: false,
};

export default nextConfig;
