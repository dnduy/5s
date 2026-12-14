# P00 - Khởi tạo dự án và nền móng (Next.js + Neon + Vercel)

**Phụ thuộc:** không. **Đọc:** AGENTS.md, docs/02-architecture.md (toàn bộ), docs/09-seed-data.md (mục 6).

**Chủ dự án chuẩn bị trước:**
1. Tạo project Neon (region Singapore), tạo nhánh `dev`; lấy chuỗi kết nối pooled + direct của nhánh `dev`.
2. Tạo project Vercel, nối repo GitHub; bật tích hợp Neon (nhánh cho Preview) và tạo Blob store.
3. Đặt `.env.local` theo bảng biến ở docs/02 mục 7, **trỏ tới nhánh `dev`**.

## Prompt (dán cho agent)

```
Thực hiện giai đoạn P00 của dự án HueIC 5S Digital theo AGENTS.md và docs/02-architecture.md.
Mục tiêu: khởi tạo khung Next.js + Drizzle + Neon + Better Auth với đầy đủ nền móng kỹ thuật,
chưa làm nghiệp vụ. Kiểm tra .env.local đang trỏ nhánh Neon dev. Trình bày kế hoạch trước,
chờ tôi duyệt rồi mới làm.
```

## Việc cần làm

1. `create-next-app` (TypeScript, App Router, Tailwind, ESLint, `src/`), pnpm; cài shadcn/ui; font Be Vietnam Pro qua `next/font`; `lang="vi"`.
2. Cài: `drizzle-orm`, `drizzle-kit`, `@neondatabase/serverless`, `ws` (nếu cần cho môi trường Node local), `better-auth`, `zod`, `react-hook-form`, `@vercel/blob`, `sharp`, `browser-image-compression`, `exceljs`, `@react-pdf/renderer`, `date-fns`, `date-fns-tz`, `recharts`, `vitest`, `@playwright/test`, `tsx`.
3. `src/server/db/index.ts`: Pool của `@neondatabase/serverless` + `drizzle-orm/neon-serverless`, `casing: 'snake_case'`; helper `withTx(fn)`. `drizzle.config.ts` dùng `DATABASE_URL_UNPOOLED`.
4. Script trong `package.json`: `dev`, `build` (`next build`; migrate tách riêng, xem docs/02 mục 7), `lint`, `typecheck`, `test`, `e2e`, `db:generate`, `db:migrate`, `db:seed`, `db:reset` (**từ chối chạy nếu chuỗi kết nối là của nhánh `main`**: kiểm tra biến `NEON_BRANCH` hoặc tên host).
5. Better Auth: email + mật khẩu, session DB, **tắt đăng ký công khai**, rate limit đăng nhập; trang `/login` tiếng Việt; `getActor()` trong `src/server/authz`; `middleware.ts` chỉ chặn route `(app)` khi thiếu cookie session (không query DB).
6. Nền móng chung (schema + code + test):
   - `settings` + `getSetting(key)` có cache theo request; `scripts/seed.ts` nạp giá trị docs/09 mục 6.
   - `audit_logs` + `auditLog(tx, {...})` + migration SQL tạo **trigger chặn UPDATE/DELETE** (BR-35).
   - `media` + `src/server/media/evidence-storage.ts` (nén bằng sharp, xóa GPS, sha256, đặt pathname theo docs/02 mục 4, `put()` lên Blob) + route `/api/media/[id]` kiểm tra quyền (giai đoạn này: chỉ người đã đăng nhập).
   - `job_runs` + khung `/api/cron/[job]/route.ts` kiểm tra `CRON_SECRET` + `vercel.json` khai báo 3 cron (giờ UTC, xem docs/07 mục 4) trỏ tới handler rỗng.
   - `src/lib/labels.ts` với enum mẫu `classification` để thống nhất pattern.
7. Layout `(app)`: header, menu theo vai trò (để trống mục chưa có), responsive; banner "DỮ LIỆU MẪU" khi `APP_DEMO=true`.
8. PWA tối thiểu: `app/manifest.ts` (tên "HueIC 5S", icon placeholder), service worker cache app shell.
9. `docker-compose.yml` chỉ có Postgres 16 để chạy integration test offline (tùy chọn); `vitest.config.ts` tách project `unit` và `integration`.
10. `scripts/create-admin.ts` tạo tài khoản quản trị đầu tiên (bắt đổi mật khẩu lần đầu).
11. Tạo `PROGRESS.md` từ `templates/PROGRESS.template.md`.

## Nghiệm thu

- [ ] `pnpm db:reset` sạch trên nhánh `dev`; script từ chối chạy khi trỏ nhánh `main` (có test).
- [ ] `pnpm tsx scripts/create-admin.ts` tạo được admin; đăng nhập/đăng xuất chạy được; không có trang đăng ký.
- [ ] Test integration: UPDATE/DELETE trên `audit_logs` bị DB từ chối (BR-35); `getSetting` trả mặc định đúng; evidence-storage đặt pathname đúng mẫu và loại bỏ GPS.
- [ ] Gọi `/api/cron/alerts` thiếu hoặc sai `CRON_SECRET` thì nhận 401.
- [ ] Deploy Preview lên Vercel thành công, kết nối được nhánh Neon của preview.
- [ ] Trang chủ đúng ở 375px và 1280px; toàn bộ chữ tiếng Việt có dấu. `pnpm test`, `lint`, `typecheck`, `build` qua.
