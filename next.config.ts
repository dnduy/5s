import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** CSP cơ bản (P12). Next.js App Router cần 'unsafe-inline' cho script khởi tạo khi không dùng nonce. */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

const nextConfig: NextConfig = {
  // Giữ nguyên AGENTS.md của chủ dự án (next dev mặc định ghi thêm khối quy tắc vào file này).
  agentRules: false,
  // sharp, pg chạy ở Node runtime; không bundle.
  serverExternalPackages: ["sharp", "pg", "@react-pdf/renderer", "exceljs"],
  experimental: {
    authInterrupts: true,
    serverActions: { bodySizeLimit: "4mb" },
  },
  // Font Be Vietnam Pro đọc bằng fs khi tạo PDF; khai báo để Vercel đóng gói kèm hàm.
  outputFileTracingIncludes: {
    "/api/red-tags/[id]/label": ["./assets/fonts/**"],
    "/api/reports/summary": ["./assets/fonts/**"],
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
