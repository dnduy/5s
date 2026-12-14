# PROGRESS - HueIC 5S Digital

> Agent cập nhật file này **cuối mỗi giai đoạn**. Chủ dự án đọc file này để biết tình trạng mà không cần đọc code.

## Tổng quan

| Giai đoạn | Nội dung | Trạng thái | Ngày xong | Review R1 |
|---|---|---|---|---|
| P00 | Khởi tạo, nền móng | ⚠ Hoàn thành có tồn | 2026-12-14 | Tự rà theo R1 |
| P01 | Người dùng, đơn vị, khu vực | ☐ | | |
| P02 | Bộ tiêu chí, import | ☐ | | |
| P03 | Chu kỳ, kế hoạch | ☐ | | |
| P04 | Engine điểm, tự đánh giá | ☐ | | |
| P05 | Kiểm tra, kiểm tra chéo | ☐ | | |
| P06 | Khắc phục, phúc tra, cảnh báo lõi | ☐ | | |
| P07 | Thẻ đỏ | ☐ | | |
| P08 | Dashboard, đóng kỳ, báo cáo | ☐ | | |
| P09 | Hướng dẫn, thông báo | ☐ | | |
| P10 | Đào tạo nội bộ | ☐ | | |
| P11 | Dự báo | ☐ | | |
| P12 | Hoàn thiện, triển khai | ☐ | | |

Trạng thái dùng: ☐ Chưa làm / ◐ Đang làm / ☑ Hoàn thành / ⚠ Hoàn thành có tồn.

---

## Nhật ký giai đoạn (thêm mới lên trên)

### P00 - Khởi tạo, nền móng - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Khung Next.js 16 (App Router, TypeScript strict + `noUncheckedIndexedAccess`), pnpm, Tailwind v4, font Be Vietnam Pro qua `next/font`, `lang="vi"`.
- Lớp DB: Drizzle (`casing: snake_case`), Neon Pool/WebSocket hoặc `pg` khi không phải Neon; `withTx()`; `drizzle.config.ts` dùng `DATABASE_URL_UNPOOLED`.
- Script `dev/build/lint/typecheck/test/e2e/db:generate/db:migrate/db:seed/db:reset`; `db:reset` từ chối nhánh Neon `main` (có test).
- Better Auth: email + mật khẩu, session lưu DB, tắt đăng ký (`/sign-up` trả 400), rate limit đăng nhập 5 lần/phút lưu DB, chặn tài khoản bị khóa, ghi audit `login`; trang `/login` và `/change-password` tiếng Việt; bắt đổi mật khẩu lần đầu.
- `getActor()` cache theo request; `src/proxy.ts` chỉ kiểm tra cookie.
- `settings` + `getSetting()`/`readSetting()` có mặc định docs/09 mục 6; `audit_logs` + `auditLog(tx, ...)` + trigger chặn UPDATE/DELETE/TRUNCATE (BR-35); `media` + `evidence-storage` (sharp: xoay, ≤1600px, JPEG, bỏ GPS, giữ ngày chụp, sha256, thumbnail 400px, pathname theo docs/02) + `/api/media/[id]` (chỉ người đã đăng nhập); `job_runs` + `/api/cron/[job]` kiểm tra `CRON_SECRET` + `vercel.json` 3 cron UTC; `src/lib/labels.ts` (classification...).
- Layout `(app)` theo bản demo: sidebar, menu theo nhóm, menu di động dưới đáy, banner "DỮ LIỆU MẪU".
- PWA: `app/manifest.ts`, `public/sw.js` (cache app shell, không cache API/dữ liệu chấm), trang `/offline`.
- `docker-compose.yml` (Postgres 16), `vitest.config.mts` tách `unit` và `integration`; `scripts/create-admin.ts`.
**File chính:** `src/server/db/*`, `src/server/auth/index.ts`, `src/server/authz/actor.ts`, `src/server/media/evidence-storage.ts`, `src/server/jobs/*`, `src/server/settings/*`, `src/server/audit/audit-logger.ts`, `src/app/(app)/layout.tsx`, `src/app/(auth)/login/*`, `src/proxy.ts`, `scripts/*`.
**Migration mới:** `0000_init.sql`, `0001_audit_logs_append_only.sql`.
**Test:** 13 pass / 0 fail (`pnpm test`); `pnpm lint`, `pnpm typecheck`, `pnpm build`: qua. Kiểm tra tay bằng `next start`: chưa đăng nhập bị chuyển về `/login`; đăng nhập admin mẫu chuyển sang `/change-password`; `/api/cron/alerts` không có secret trả 401; `/api/auth/sign-up/email` bị từ chối.
**Quyết định kỹ thuật đã đưa ra:** ghi ở docs/02 mục 1.1 (driver `pg` cho Postgres thường, `proxy.ts` của Next 16, ảnh lưu đĩa khi chạy local, UI theo bản demo thay shadcn CLI, màu xanh lá của bản demo).
**Còn tồn (chưa làm được, lý do):**
- Chưa deploy Preview lên Vercel/Neon: chủ dự án dặn không tạo tài nguyên Vercel/Neon; đã kiểm thử trên Postgres 16 local. Hướng dẫn deploy viết ở P12 (`docs/deploy.md`).
- `failed_login_count` chưa tăng khi đăng nhập sai (Better Auth chưa có hook lỗi đăng nhập); đang chặn dò mật khẩu bằng rate limit 5 lần/phút.
**Cần chủ dự án quyết (đã ghi D-xx trong docs/10):** không có mục mới.
