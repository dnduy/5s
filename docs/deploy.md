# Hướng dẫn triển khai (Vercel + Neon + Vercel Blob)

Tài liệu cho người phụ trách kỹ thuật khi đưa ứng dụng lên chạy thật. Kiến trúc ở `docs/02-architecture.md`.
Phiên phát triển P00 đến P12 chạy trên Postgres local, **chưa tạo project Vercel, Neon hay Blob nào**;
các bước dưới đây do chủ dự án làm bằng tài khoản của nhà trường.

## 1. Chuẩn bị tài khoản

| Dịch vụ | Dùng cho | Ghi chú |
|---|---|---|
| Vercel | Chạy ứng dụng Next.js, cron, lưu ảnh (Blob) | Hobby đủ để thí điểm; dùng chính thức cho nhà trường nên chuyển Pro (D11, điều khoản Hobby là phi thương mại). |
| Neon | Postgres | Chọn region **Singapore (aws-ap-southeast-1)**. Bật tích hợp Neon trên Vercel Marketplace để tự tạo nhánh DB cho mỗi Preview. |
| Resend | Gửi email thông báo | Cần tên miền đã xác thực SPF/DKIM. Không có thì app vẫn chạy, chỉ không gửi email. |
| GitHub | Mã nguồn | Repo `dnduy/5s`, nhánh `main` là Production. |

## 2. Neon

1. Tạo project Neon, region Singapore. Nhánh mặc định `main` dùng cho Production.
2. Tạo thêm nhánh `dev` (phát triển) và `test` (integration test). `pnpm db:reset` **từ chối chạy** khi `NEON_BRANCH=main`.
3. Lấy hai chuỗi kết nối của mỗi nhánh:
   - `DATABASE_URL`: chuỗi **pooled** (host có `-pooler`), dùng lúc chạy app.
   - `DATABASE_URL_UNPOOLED`: chuỗi **direct**, dùng cho migrate.
4. Bật **khôi phục theo thời điểm** (Point-in-time restore). Ghi lại thời gian lưu giữ của gói đang dùng vào mục 8 bên dưới (gói Free giữ ngắn, gói trả phí giữ lâu hơn; kiểm tra lại trên trang pricing của Neon lúc đăng ký).

## 3. Vercel

1. Import repo từ GitHub, Framework: Next.js, Build command mặc định (`pnpm build`), Node 22.
2. Region của Functions: **sin1 (Singapore)**, đã khai trong `vercel.json` để cùng region Neon.
3. Vào Storage > tạo **Blob store**, gắn vào project. Vercel tự thêm `BLOB_READ_WRITE_TOKEN`.
4. Bật **Deployment Protection** cho Preview (Settings > Deployment Protection > Vercel Authentication), để bản Preview không mở công khai.
5. Khai biến môi trường theo bảng dưới.

### Biến môi trường

| Biến | Production | Preview | Development (local) |
|---|---|---|---|
| `DATABASE_URL` | pooled, nhánh `main` | pooled, nhánh Preview do tích hợp Neon tạo | Postgres local hoặc nhánh `dev` |
| `DATABASE_URL_UNPOOLED` | direct, nhánh `main` | direct, nhánh Preview | như trên |
| `NEON_BRANCH` | `main` | `preview` | `dev` |
| `BETTER_AUTH_SECRET` | chuỗi ngẫu nhiên **mới**, 32 byte trở lên | chuỗi khác Production | tùy ý |
| `BETTER_AUTH_URL` | tên miền thật, ví dụ `https://5s.hueic.edu.vn` | để trống (lấy theo URL Preview) | `http://localhost:3000` |
| `CRON_SECRET` | chuỗi ngẫu nhiên **mới** | chuỗi khác | tùy ý |
| `BLOB_READ_WRITE_TOKEN` | Vercel tự thêm | Vercel tự thêm (nên dùng store riêng) | để trống: ảnh lưu ở `.data/media` |
| `RESEND_API_KEY`, `MAIL_FROM` | khóa thật, địa chỉ gửi trên tên miền đã xác thực | để trống (không gửi mail khi thử) | để trống |
| `APP_DEMO` | **`false`** | `true` nếu muốn dữ liệu mẫu | `true` |
| `APP_TZ` | `Asia/Ho_Chi_Minh` | như trên | như trên |

Tạo chuỗi ngẫu nhiên: `openssl rand -base64 32`.
Không có biến nào dạng `NEXT_PUBLIC_*`: mọi bí mật chỉ nằm ở server (đã rà ở P12).

## 4. Quy trình migrate trước khi promote

Migration nằm ở `drizzle/` và chỉ được thêm mới, không sửa file đã commit.

1. Mở pull request. Bản Preview build trên nhánh Neon Preview riêng.
2. Chạy migrate cho nhánh Preview: `DATABASE_URL_UNPOOLED=<direct preview> pnpm db:migrate`, rồi thử trên Preview.
3. Trước khi merge vào `main`: chạy migrate cho Production bằng chuỗi direct của nhánh `main` từ máy của người phụ trách:
   `DATABASE_URL_UNPOOLED=<direct main> pnpm db:migrate`.
   Migration của dự án chỉ thêm bảng, cột, index; không xóa dữ liệu. Nếu một migration sau này có bước xóa, tạo nhánh Neon sao lưu trước.
4. Merge pull request. Vercel build và promote bản Production.
5. Lần đầu triển khai: sau migrate, chạy `pnpm db:seed` **chỉ phần cấu hình** bằng `tsx scripts/seed.ts` (không chạy `seed-demo`).

## 5. Cron

Khai trong `vercel.json`, giờ theo UTC:

| Đường dẫn | Lịch (UTC) | Giờ Việt Nam | Việc |
|---|---|---|---|
| `/api/cron/alerts` | `0 18 * * *` | 01:00 hằng ngày | Nhắc hạn, cảnh báo, leo thang, thẻ đỏ tồn, đào tạo (BR-30) |
| `/api/cron/forecast` | `0 19 * * *` | 02:00 hằng ngày | Tính lại dự báo, lỗi lặp |
| `/api/cron/weekly-report` | `0 0 * * 1` | 07:00 thứ Hai | Bản tin tuần |

Route cron chỉ chạy khi header `Authorization: Bearer <CRON_SECRET>` đúng (Vercel tự gửi). Gói Hobby cho cron tối đa 1 lần mỗi ngày cho mỗi lịch, các lịch trên vừa giới hạn. Job idempotent nên chạy lại tay không sinh trùng:
`curl -H "Authorization: Bearer $CRON_SECRET" https://<tên miền>/api/cron/alerts`.

## 6. Giới hạn gói cần kiểm (docs/02 mục 8)

- Neon Free: giới hạn giờ compute và dung lượng (khoảng 0,5 GB). Ảnh không lưu trong DB nên dữ liệu chữ của một năm học dự kiến dưới vài chục MB.
- Vercel Hobby: thời gian chạy Function, băng thông, cron 1 lần/ngày. Route xuất báo cáo PDF và cron đặt `maxDuration = 60` giây.
- Giới hạn đăng nhập 5 lần mỗi phút tính theo **địa chỉ IP**. Nếu cả trường dùng chung một IP công cộng (NAT), giờ cao điểm nhiều người đăng nhập cùng lúc có thể gặp lỗi 429. Khi đó nâng `max` của `customRules["/sign-in/email"]` trong `src/server/auth/index.ts` (ví dụ 30); việc khóa tài khoản theo `login_max_failed` vẫn chặn dò mật khẩu cho từng người.
- Vercel Blob: dung lượng và băng thông. Ảnh đã nén khoảng 300 KB cộng ảnh thu nhỏ; 9 đơn vị, mỗi kỳ khoảng 500 ảnh thì khoảng 150 đến 200 MB mỗi kỳ.

## 7. Hiệu năng

- Functions và Neon cùng Singapore.
- Các cột hay lọc đã có index (P12 thêm migration `0018_p12_indexes.sql`: `assessments.area_id`, `assessments.status`, `corrective_actions.due_on`, `unit_plans.unit_id`, `user.unit_id`...).
- Neon tự ngủ khi rảnh: request đầu sau khi ngủ chậm hơn vài trăm mili giây đến khoảng 1 giây. Vercel Function lạnh cũng mất thêm thời gian lần đầu.
- **Cần đo khi có môi trường thật** và ghi vào bảng:

| Đo | Lần đầu (DB ngủ) | Lần sau | Ngày đo |
|---|---|---|---|
| Mở trang chủ sau đăng nhập | ... | ... | ... |
| Lưu một tiêu chí khi chấm | ... | ... | ... |
| Tải ảnh lên (ảnh điện thoại 3-4 MB) | ... | ... | ... |

- Bộ nhớ đệm số liệu dashboard (`unstable_cache` 5 phút) **chưa bật**: dashboard đọc theo phạm vi từng người và cần thấy ngay kết quả sau khi duyệt, đóng việc. Bật khi đo thấy chậm (xem PROGRESS.md P12).

## 8. Sao lưu

| Dữ liệu | Cách | Tần suất |
|---|---|---|
| Postgres | Khôi phục theo thời điểm của Neon. Thời gian lưu giữ của gói: ...... (điền khi đăng ký) | Tự động |
| Postgres | Bản dump nhẹ: `pg_dump "$DATABASE_URL_UNPOOLED" -Fc -f 5s-$(date +%F).dump` (cần `pg_dump` 17 trở lên) | Hằng tuần, lưu ở ổ của nhà trường |
| Ảnh minh chứng | `BLOB_READ_WRITE_TOKEN=... pnpm backup:blob /đường/dẫn/sao-lưu` (chỉ đọc, tải ảnh mới) | Hằng tuần |

Khôi phục dump: `pg_restore --clean --no-owner -d "<direct url nhánh mới>" 5s-YYYY-MM-DD.dump`. Nên khôi phục vào một nhánh Neon mới, kiểm tra xong mới trỏ app sang.

## 9. Checklist go-live

- [ ] Tạo `BETTER_AUTH_SECRET` và `CRON_SECRET` **mới** cho Production, khác mọi môi trường khác.
- [ ] `APP_DEMO=false` ở Production.
- [ ] Chạy migrate trên nhánh Neon `main`, rồi `tsx scripts/seed.ts` (cấu hình, không có dữ liệu mẫu).
- [ ] Import checklist thật: `pnpm criteria:import data/import/checklist_5s.xlsx --version=HK1-2026-2027 --dry-run`, Ban Điều phối duyệt bảng suy luận, rồi chạy lại không có `--dry-run`. Kiểm tra đủ 152 tiêu chí.
- [ ] Tạo quản trị đầu tiên: `pnpm tsx scripts/create-admin.ts --email=<email> --name="<tên>"`, đổi mật khẩu ở lần đăng nhập đầu.
- [ ] Quản trị tạo tài khoản thật cho 7 vai trò, gán đơn vị.
- [ ] Ban Điều phối chốt tham số còn mở ở **Tham số hệ thống**: hạn thẻ đỏ (`red_tag_review_days`), ngưỡng dự báo, số lần đăng nhập sai trước khi khóa (`login_max_failed`, mặc định 5).
- [ ] Resend: thêm tên miền, cấu hình bản ghi SPF và DKIM theo hướng dẫn của Resend, đợi xác thực, đặt `MAIL_FROM` trên tên miền đó.
- [ ] Gắn tên miền (ví dụ `5s.hueic.edu.vn`) ở Vercel > Domains, trỏ CNAME, đặt `BETTER_AUTH_URL` đúng tên miền.
- [ ] Thay icon PWA trong `public/icons/` bằng logo thật của trường (192 và 512 px, PNG).
- [ ] Thử cài lên màn hình chính trên Android và iPhone.
- [ ] Chạy checklist `docs/uat-checklist.md` trên Production với một chu kỳ thử, xong thì xóa chu kỳ thử hoặc dùng nhánh Neon riêng.
- [ ] Đặt lịch sao lưu hằng tuần (mục 8).

## 10. Bảo mật đã có

- Đăng nhập bằng email và mật khẩu (Better Auth), không có trang tự đăng ký. Giới hạn 5 lần đăng nhập mỗi phút; khóa tài khoản sau `login_max_failed` lần sai liên tiếp (Quản trị mở lại ở **Người dùng**). Bắt đổi mật khẩu lần đầu.
- Mọi Server Action và Route Handler kiểm người dùng, quyền và dữ liệu đầu vào (Zod) ở tầng service; phạm vi đơn vị kiểm ở service, có test 403.
- Ảnh: kiểm định dạng thật bằng `sharp`, nén lại JPEG, bỏ toàn bộ metadata (gồm GPS), giữ ngày chụp trong DB; ảnh chỉ trả qua `/api/media/<id>` có kiểm quyền, không bao giờ trả đường dẫn Blob gốc.
- Header bảo mật trong `next.config.ts`: CSP cơ bản, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (chỉ cho camera của chính trang), HSTS ở Production.
- `audit_logs` không sửa, không xóa được ở mức DB.
