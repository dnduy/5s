# P12 - Hoàn thiện, bảo mật, hiệu năng, triển khai, UAT

**Phụ thuộc:** P11. **Đọc:** docs/08 toàn bộ.

## Prompt

```
Thực hiện giai đoạn P12 theo AGENTS.md: rà soát toàn dự án, đóng các mục "Còn tồn" trong
PROGRESS.md, viết end-to-end-cycle.test.ts và Playwright e2e theo docs/08 mục 3, hoàn thiện tài liệu triển khai và
hướng dẫn sử dụng. Không thêm tính năng mới. Trình bày kế hoạch trước.
```

## Việc cần làm

1. **Bao phủ quy tắc:** tạo `docs/br-coverage.md` (bảng BR-01..BR-36 → tên test). Viết bổ sung test còn thiếu.
2. **`end-to-end-cycle.test.ts`** (integration) chạy đủ 9 bước UAT và **Playwright e2e** cho bước 3-6 trên 375px; viết `docs/uat-checklist.md` để Ban Điều phối tự tick khi thí điểm.
3. **Bảo mật:**
   - Rà toàn bộ Server Action và Route Handler: mỗi cái có `getActor()` + `assertCan()` + Zod (test 403 với từng role trên mỗi nhóm thao tác).
   - Rate limit đăng nhập (Better Auth); bắt đổi mật khẩu lần đầu; khóa tài khoản sau 5 lần sai (tham số).
   - Upload: kiểm tra MIME thật bằng `sharp`, xóa EXIF GPS (giữ ngày chụp), chặn file không phải ảnh; không bao giờ trả `blob_url` gốc.
   - Header bảo mật trong `next.config` (CSP cơ bản, X-Frame-Options, Referrer-Policy); không có secret nào trong `NEXT_PUBLIC_*`.
   - Route cron chỉ nhận `CRON_SECRET`; Preview deployment bật Vercel Deployment Protection.
4. **Hiệu năng:** index cho các cột lọc (cycle_id, area_id, unit_id, status, due_on); tránh N+1 (dùng `with` của Drizzle hoặc join); cache số liệu dashboard bằng `unstable_cache`/`revalidateTag` 5 phút; đo cold start của Neon (DB ngủ) và Vercel Function, ghi vào `docs/deploy.md`; chọn region Vercel Functions là Singapore (`sin1`) trùng region Neon.
5. **Sao lưu:** dùng tính năng khôi phục theo thời điểm của Neon (ghi rõ thời gian lưu giữ của gói đang dùng); thêm cron hằng tuần xuất dump nhẹ (hoặc hướng dẫn `pg_dump` tay); ảnh trên Vercel Blob: script liệt kê và tải về định kỳ. Ghi vào `docs/deploy.md`.
6. **Triển khai:** `docs/deploy.md` gồm: cấu hình project Vercel (env theo môi trường Production/Preview/Development), tích hợp Neon, quy trình migrate trước khi promote, cấu hình `vercel.json` cron, kiểm tra giới hạn gói Hobby/Pro (docs/02 mục 8). Checklist go-live: tạo `BETTER_AUTH_SECRET`/`CRON_SECRET` mới, tắt `APP_DEMO`, chạy `scripts/import-criteria.ts` với file thật trên nhánh `main`, tạo tài khoản thật, cấu hình email gửi đi (SPF/DKIM qua Resend), gắn tên miền.
7. **Hướng dẫn sử dụng** `docs/user-guide/` theo 7 vai trò (mỗi file 1 vai trò, có ảnh chụp màn hình).
8. **PWA:** kiểm tra cài được lên màn hình chính Android/iOS; icon thật (chủ dự án cung cấp logo).

## Nghiệm thu (= Definition of Done toàn dự án, docs/08 mục 4)

- [ ] Toàn bộ checklist docs/08 mục 4.
- [ ] `pnpm test`, `pnpm e2e`, `pnpm build` xanh; deploy Production trên Vercel chạy được với nhánh Neon `main`.
- [ ] `PROGRESS.md` không còn mục "Còn tồn" thuộc P0.
