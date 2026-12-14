# PROGRESS - HueIC 5S Digital

> Agent cập nhật file này **cuối mỗi giai đoạn**. Chủ dự án đọc file này để biết tình trạng mà không cần đọc code.

## Tổng quan

| Giai đoạn | Nội dung | Trạng thái | Ngày xong | Review R1 |
|---|---|---|---|---|
| P00 | Khởi tạo, nền móng | ⚠ Hoàn thành có tồn | 2026-12-14 | Tự rà theo R1 |
| P01 | Người dùng, đơn vị, khu vực | ☑ Hoàn thành | 2026-12-14 | Tự rà theo R1 |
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

### P01 - Người dùng, phân quyền, đơn vị, khu vực - 2026-12-14
**Agent/công cụ:** Claude Code (phiên đám mây, nhánh `claude/hueic-5s-fullstack`)
**Đã làm:**
- Bảng `units`, `area_types`, `areas`, `area_assignments` (một bản ghi mở mỗi khu vực, có CHECK khoảng ngày), `roles`, `permissions`, `role_permissions` (có cột phạm vi global/unit/assigned), `user_roles`; FK `user.unit_id` và `media.area_id`. pgEnum `unit_type`, `risk_level`, `permission_scope` + nhãn tiếng Việt.
- Seed idempotent (upsert theo `code`): 7 vai trò + 32 quyền theo ma trận docs/05, 9 loại khu vực (tổng 152 tiêu chí kỳ vọng), 9 đơn vị, 23 khu vực khởi tạo (5 khu vực công cộng của P-QTDT để trống người phụ trách → hiện "Thiếu người phụ trách"). Seed mẫu: 7 tài khoản `@demo.local`, Khoa Nhiệt có trưởng khoa và đầu mối mẫu.
- `src/server/authz`: `loadActor()` nạp vai trò + quyền từ DB, `can()/assertCan()/authorize()`, `scopeToActor()`, `orgViewScope()/scopeOrgView()`, `requirePagePerm()` trả 403 qua `forbidden()`.
- Service `responsibleOn(areaId, ngày)`; đổi người phụ trách có ngày hiệu lực, tự đóng bản ghi cũ bằng `effective_to` = ngày trước đó, chặn chèn ngược ngày, khóa dòng khi đổi.
- Màn hình: Người dùng (lọc đơn vị/vai trò/trạng thái, tạo, sửa, khóa, nhiều vai trò, cảnh báo vừa Quản trị vừa Ban Điều phối, đặt lại mật khẩu tạm), Đơn vị (theo Khoa/Phòng/Trung tâm, gán trưởng đơn vị và đầu mối 5S), Khu vực (lọc, tạo, sửa, đổi người phụ trách, lịch sử), Cảnh báo cấu hình (thiếu người phụ trách, quá `max_areas_per_person`), Tham số hệ thống (admin, kiểm tra giá trị bằng Zod), Nhật ký thao tác (admin + Ban Điều phối, lọc đối tượng/thao tác/người/ngày, phân trang).
- Menu lọc theo quyền của 7 vai trò; chân sidebar hiện vai trò.
**File chính:** `src/server/db/schema/org.ts`, `src/server/authz/*`, `src/server/seed/org.ts`, `src/server/services/{areas,units,users,roles,settings-admin,audit-query}.ts`, `src/server/actions/admin.ts`, `src/app/(app)/{admin,units,areas,config-warnings,audit}/**`, `src/components/ui/action-form.tsx`.
**Migration mới:** `0002_org_rbac.sql`.
**Test:** 27 pass / 0 fail. Mới: seed đúng 9 đơn vị/9 loại/23 khu vực, ma trận quyền trong DB khớp docs/05, seed chạy lại không nhân đôi; khu vực công cộng thiếu người phụ trách bị từ chối; lịch sử phụ trách theo ngày; đầu mối Khoa Nhiệt mở khu vực Khoa Điện bị 403; đầu mối chỉ giao việc trong đơn vị mình; cảnh báo cấu hình; đổi vai trò và đổi tham số có audit trước/sau; menu đúng cho 7 vai trò. `pnpm db:reset`, `lint`, `typecheck`, `build`: qua. Chạy thử `next start` bằng tài khoản mẫu: admin vào được mọi màn hình quản trị; đầu mối bị 403 ở Người dùng, Tham số, Nhật ký và ở khu vực của đơn vị khác; kiểm tra viên chỉ thấy Trang chủ; lãnh đạo xem khu vực toàn trường.
**Quyết định kỹ thuật đã đưa ra:**
- Đầu mối 5S của đơn vị lưu ở cột `units.coordinator_user_id` (đúng tên cột docs/03), hiển thị là "Đầu mối 5S".
- Gán trưởng đơn vị/đầu mối ở màn hình Đơn vị **không tự cấp vai trò** (vì `roles.assign` chỉ thuộc quản trị); hệ thống cảnh báo nếu người được chọn chưa có vai trò.
- Phạm vi xem đơn vị/khu vực: toàn trường với vai trò có quyền điều hành toàn trường (Ban Điều phối, lãnh đạo, quản trị); đơn vị mình với trưởng đơn vị, đầu mối, thành viên. Kiểm tra viên xem khu vực được giao từ P05.
**Còn tồn:** không.
**Cần chủ dự án quyết:** không có mục mới.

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
