# 02. Kiến trúc và quy ước kỹ thuật (Next.js + Neon + Vercel)

## 1. Stack đã chốt

| Lớp | Công nghệ | Ghi chú |
|---|---|---|
| Ngôn ngữ | TypeScript (strict) | `"strict": true`, `noUncheckedIndexedAccess: true` |
| Framework | Next.js (App Router), bản ổn định mới nhất | React Server Components + Server Actions; Node.js runtime (không dùng Edge cho route có DB transaction hoặc `sharp`) |
| Gói | pnpm | |
| UI | Tailwind CSS v4 + shadcn/ui (Radix) + lucide-react | Mobile-first |
| Biểu đồ | Recharts | |
| Form, validate | React Hook Form + Zod | **Mọi Server Action validate input bằng Zod ở server**, không tin client |
| CSDL | **Neon Postgres** | Region gần Việt Nam (Singapore, `aws-ap-southeast-1`) |
| ORM, migration | Drizzle ORM + drizzle-kit | Schema ở `src/server/db/schema/*`; migration SQL trong `drizzle/` |
| Driver | `@neondatabase/serverless` + `drizzle-orm/neon-serverless` (Pool, WebSocket) | **Bắt buộc dùng Pool/WebSocket** vì cần `db.transaction()`; driver HTTP không hỗ trợ transaction tương tác |
| Xác thực | Better Auth (email + mật khẩu, session lưu DB qua Drizzle adapter) | Để sẵn Google/Microsoft OAuth cho D8; tắt đăng ký công khai |
| Phân quyền | Tự viết RBAC (`roles`, `permissions`, `user_roles`) + hàm `authorize()` | Xem mục 5 |
| Lưu ảnh | **Vercel Blob** | Xem mục 4 |
| Xử lý ảnh | `browser-image-compression` (client) + `sharp` (server: chuẩn hóa, xóa GPS, tạo thumbnail) | |
| Excel | `exceljs` | Import checklist, xuất báo cáo |
| PDF | `@react-pdf/renderer`, nhúng font Be Vietnam Pro (TTF) | Kiểm tra dấu tiếng Việt |
| Email | Resend (hoặc SMTP qua nodemailer nếu trường có mail server) | Kênh bổ trợ (BR-31) |
| Job định kỳ | **Vercel Cron** gọi Route Handler `/api/cron/*` | Xem mục 6 |
| Ngày giờ | `date-fns` + `date-fns-tz` | Lưu `timestamptz` UTC, hiển thị `Asia/Ho_Chi_Minh` |
| Test | Vitest (unit + integration) + Playwright (e2e) | Integration chạy trên Postgres thật (Docker local hoặc Neon branch `test`) |
| Chất lượng | ESLint + Prettier + `tsc --noEmit` | |
| PWA | `app/manifest.ts` + service worker tối thiểu (cache app shell, không cache dữ liệu chấm) | |

> Muốn đổi stack: sửa file này **trước**, rồi mới sửa code.

### 1.1. Điều chỉnh khi triển khai (P00, ghi lại theo quy tắc trên)

| Điểm | Quyết định | Lý do |
|---|---|---|
| Driver khi không dùng Neon | `src/server/db/index.ts` tự chọn: host `*.neon.tech` → `@neondatabase/serverless` Pool + `drizzle-orm/neon-serverless`; host khác (Postgres Docker/local, CI) → `pg` (node-postgres) + `drizzle-orm/node-postgres`. Cùng API Drizzle, cùng hỗ trợ transaction. | Chạy integration test và dev offline trên Postgres 16 thường. Thêm gói `pg` (nhỏ). |
| Middleware | Next.js 16 đổi tên `middleware.ts` thành `src/proxy.ts`. Quy tắc giữ nguyên: chỉ kiểm tra cookie phiên, không truy vấn DB. | Theo Next.js 16. |
| Lưu ảnh khi chạy local | Không có `BLOB_READ_WRITE_TOKEN` thì `evidence-storage` lưu ảnh vào `.data/media` (chỉ dev/test; trên Vercel bắt buộc có token, thiếu thì báo lỗi). Có token thì dùng Vercel Blob `access: private` (D13), đặt `BLOB_ACCESS=public` nếu gói không hỗ trợ private. | Dev và test không cần tạo Blob store. |
| UI kit | Không chạy shadcn CLI; dùng bộ class CSS chuyển từ bản demo của chủ dự án (`src/app/globals.css`: `.card`, `.btn`, `.tbl`, `.pill`, `.sb`...) + Tailwind v4 + lucide-react. | Giữ đúng giao diện bản demo; không thêm Radix. |
| Màu chủ đạo | Dùng bảng màu của bản demo (xanh lá `--primary: #0B6B4F`, màu S1-S5 riêng). | Chủ dự án đã cung cấp qua bản demo (docs/06 mục 1 để ngỏ mã màu). |
| Cấu hình Next | Tắt `cacheComponents` (mô hình dynamic mặc định); `agentRules: false` để `next dev` không ghi thêm vào `AGENTS.md`. | Ứng dụng nội bộ, dữ liệu theo người dùng. |


## 2. Cấu trúc thư mục

```
src/
  app/
    (auth)/login/page.tsx
    (app)/layout.tsx                  # Kiểm tra session, menu theo vai trò, banner DỮ LIỆU MẪU
    (app)/dashboard/...
    (app)/admin/{users,settings,audit}/...
    (app)/units/... (app)/areas/...
    (app)/criteria/...
    (app)/cycles/... (app)/plans/...
    (app)/assessments/{self,inspection}/...
    (app)/corrective/... (app)/red-tags/...
    (app)/alerts/... (app)/guides/... (app)/training/...
    (app)/reports/...
    api/cron/{alerts,forecast,weekly-report}/route.ts
    api/media/[id]/route.ts           # Proxy ảnh, có kiểm tra quyền
    api/export/[kind]/route.ts        # Xuất Excel/PDF
    manifest.ts
  server/
    db/index.ts                       # Pool + drizzle
    db/schema/*.ts                    # 1 file / nhóm bảng
    domain/                           # Logic nghiệp vụ THUẦN TS, không import db, không import next
      scoring/score-calculator.ts
      scoring/classification.ts
      corrective/deadline-resolver.ts
      cross-check/pairing.ts
      forecast/rule-based-forecaster.ts
      alerts/escalation-rules.ts
    services/                         # Dùng db + domain: luồng nghiệp vụ, chuyển trạng thái
    actions/                          # Server Actions mỏng: auth → zod → service
    authz/                            # roles, permissions, authorize(), scope đơn vị, tách quyền
    audit/audit-logger.ts
    media/evidence-storage.ts
    notify/                           # in-app, email, ZaloNotifier (Null)
    settings/get-setting.ts
  components/ui/                      # shadcn
  components/{assessment,corrective,...}/
  lib/                                # tiện ích không phụ thuộc server
scripts/                              # chạy bằng `pnpm tsx`
  seed.ts  seed-demo.ts  create-admin.ts  import-criteria.ts
drizzle/                              # migration SQL do drizzle-kit sinh
tests/unit/  tests/integration/  e2e/
docs/
PROGRESS.md
vercel.json
```

## 3. Quy ước bắt buộc

1. **Trạng thái nào cũng có Postgres enum** (`pgEnum`) và một TS const map nhãn tiếng Việt (`src/server/db/enums.ts` + `src/lib/labels.ts`). Không rải chuỗi trạng thái trong code.
2. **Chuyển trạng thái chỉ đi qua service** (ví dụ `submitSelfAssessment`) trong `db.transaction()`, kiểm tra transition hợp lệ, ghi audit trong cùng transaction.
3. **Tính điểm chỉ ở `server/domain/scoring/score-calculator.ts`.** UI (điểm dự kiến realtime) và export đều import hàm này; hàm thuần TS nên dùng được cả ở client.
4. **Server Action = auth → authorize → zod → service.** Không viết query trong component; không để logic nghiệp vụ trong `page.tsx`.
5. **Phạm vi đơn vị:** mọi hàm đọc danh sách nhận `actor` và áp `scopeToActor(actor)`. Truy cập ID của đơn vị khác thì `notFound()` hoặc 403.
6. **Không xóa cứng** dữ liệu nghiệp vụ; dùng `deleted_at` hoặc trạng thái. `audit_logs` append-only: user DB của app **chỉ có quyền INSERT/SELECT** trên bảng này (migration tạo trigger chặn UPDATE/DELETE).
7. **Tiền tố cột:** snake_case trong DB, camelCase trong TS (Drizzle `casing: 'snake_case'`).
8. **ID:** `uuid` (`gen_random_uuid()`); mã nghiệp vụ hiển thị (KP-..., TD-...) là cột riêng.
9. **Migration:** chỉ sinh bằng `drizzle-kit generate`; không sửa file migration của giai đoạn trước; không dùng `drizzle-kit push` lên nhánh `main` của Neon.
10. **Không gọi DB trong Middleware** (Edge). Middleware chỉ kiểm tra có cookie session; kiểm tra quyền thật làm ở server component, action, route.
11. **Sự kiện domain** (`SelfAssessmentApproved`, `InspectionPublished`, `AssessmentItemScored`, `CycleClosed`): dispatcher đồng bộ `src/server/events/bus.ts`, handler chạy **trong cùng transaction** với thao tác gốc. Không dùng hàng đợi.
12. **Mỗi giai đoạn kết thúc** phải có: migrate + seed trên DB trống chạy sạch, `pnpm test` xanh, `pnpm lint` + `pnpm typecheck` sạch, build (`pnpm build`) thành công, cập nhật `PROGRESS.md`.

## 4. Ảnh minh chứng (Vercel Blob)

- Upload: client nén (tối đa 1600px, chất lượng 0.8), gửi lên Route Handler hoặc Server Action; server dùng `sharp` để chuẩn hóa sang JPEG, **xóa EXIF GPS** (giữ ngày chụp lưu vào DB), tính `sha256`, tạo thumbnail 400px, rồi `put()` lên Blob.
- Pathname: `evidence/{cycleCode}/{areaCode}/{criterionCode}/{kind}_{yyyymmdd_HHmmss}_{rand}.jpg`, với `kind` ∈ `before | after | sample_pass | sample_fail | redtag`.
- Bảng `media` lưu `blob_pathname`, `blob_url`, `thumb_url`, kind, ngữ cảnh (area/cycle/criterion), `uploaded_by`, `taken_at`, kích thước, `sha256`.
- **Hiển thị ảnh qua `/api/media/[id]`**: kiểm tra quyền xem rồi mới stream nội dung ảnh (không redirect sang blob_url). Nếu gói Blob của dự án hỗ trợ blob private thì dùng private; nếu không, dùng pathname có hậu tố ngẫu nhiên và **không bao giờ đưa `blob_url` gốc ra client** (xem D13).
- Giới hạn upload 8MB/ảnh trước nén; nhận jpg/png/webp/heic. Chú ý giới hạn kích thước body của Server Action/Function trên Vercel; vượt thì dùng client upload của Vercel Blob (`@vercel/blob/client`, có token theo phiên).

## 5. Phân quyền

- Bảng: `roles`, `permissions`, `role_permissions`, `user_roles` (xem docs/03).
- `authorize(actor, permission, resource?)`: kiểm tra permission theo role, phạm vi đơn vị (◐ trong docs/05), và các luật đặc biệt (tách quyền BR-23, không chấm đơn vị mình).
- `assertCan(...)` ném `ForbiddenError` (thông báo tiếng Việt); action bắt lỗi và trả `{ ok: false, error }`.
- Session lấy bằng helper `getActor()` (cache theo request bằng `React.cache`).

## 6. Job định kỳ trên Vercel Cron

- Khai báo trong `vercel.json`. **Lịch của Vercel Cron theo UTC**: 01:00 giờ Việt Nam = `0 18 * * *` (UTC ngày hôm trước).
- **Gói Hobby chỉ cho cron chạy tối đa 1 lần/ngày và không bảo đảm đúng giờ** (có thể lệch trong khung giờ đó). Thiết kế đã tính theo: các job đều là job hằng ngày/hằng tuần và idempotent. Cần chạy dày hơn thì lên Pro hoặc dùng dịch vụ gọi URL bên ngoài.
- Route `/api/cron/*` chỉ chạy khi header `Authorization: Bearer ${CRON_SECRET}` đúng; method GET; `export const maxDuration` đặt theo giới hạn gói.
- Job phải **idempotent** (`dedupe_key`) và **xử lý theo lô có con trỏ**: mỗi lần xử lý N bản ghi; nếu gần hết thời gian thì lưu con trỏ vào bảng `job_runs` và lần sau chạy tiếp.
- Bảng `job_runs`: `job`, `run_date`, `status`, `cursor`, `processed`, `started_at`, `finished_at`, `error`.
- Có script chạy tay: `pnpm tsx scripts/run-job.ts alerts --date=2027-03-10` (giả lập ngày để test).
- **Cảnh báo an toàn (BR-29.5) không chờ cron**: phát ngay trong service lưu dòng chấm.

## 7. Môi trường và Neon branching

| Biến | Dùng cho |
|---|---|
| `DATABASE_URL` | Chuỗi kết nối **pooled** (có `-pooler`) cho runtime |
| `DATABASE_URL_UNPOOLED` | Chuỗi kết nối **direct** cho drizzle-kit migrate |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Xác thực |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob |
| `CRON_SECRET` | Bảo vệ route cron |
| `RESEND_API_KEY`, `MAIL_FROM` | Email |
| `APP_DEMO` | `true` thì cho seed dữ liệu mẫu và hiện banner |
| `APP_TZ` | `Asia/Ho_Chi_Minh` |

Nhánh Neon:
- `main` cho production. **Không bao giờ chạy seed demo trên nhánh này.**
- `dev` cho máy local của chủ dự án.
- Preview: dùng tích hợp Neon cho Vercel để mỗi Preview Deployment có một nhánh riêng (tách từ `dev`).
- `test` cho integration test (hoặc dùng Postgres trong Docker local).

Migration khi deploy: chạy `pnpm db:migrate` ở bước build của Vercel (`"build": "pnpm db:migrate && next build"`) với `DATABASE_URL_UNPOOLED`; hoặc chạy tay trước khi promote. Chọn một cách và ghi vào `docs/deploy.md`.

## 8. Giới hạn gói miễn phí cần nhớ

- **Neon Free**: compute tính theo CU-giờ/tháng cho mỗi project và dung lượng lưu trữ có trần nhỏ (cỡ 0,5-1GB/project, tùy thời điểm); DB tự ngủ khi rảnh nên request đầu sau khi ngủ chậm hơn. **Ảnh không bao giờ lưu trong DB.** Kiểm tra lại con số trên trang pricing của Neon trước khi thí điểm.
- **Vercel Hobby**: cron 1 lần/ngày; giới hạn thời gian chạy function và băng thông. Điều khoản gói Hobby giới hạn cho mục đích cá nhân, phi thương mại, nên khi nhà trường dùng chính thức cần cân nhắc gói Pro (D11).
- **Vercel Blob**: có hạn mức lưu trữ và băng thông theo gói; ảnh đã nén khoảng 300KB/ảnh.
