# Bộ prompt AI code - HueIC 5S Digital

Bộ file markdown dùng để giao cho AI coding agent (**Claude Code, Google Antigravity, Muse**) code hoàn chỉnh ứng dụng web quản lý hoạt động 5S cho Trường Cao đẳng Công nghiệp Huế, bám theo *Tài liệu mô tả kỹ thuật Hệ thống quản lý hoạt động 5S*.

Stack đã chốt: **Next.js (App Router) + TypeScript + Drizzle ORM + Neon Postgres + Better Auth + Vercel Blob + Vercel Cron**, deploy trên **Vercel**, PWA cài được trên điện thoại.

## 1. Cấu trúc

```
hueic-5s/
├── README.md                  ← file này (cho người, agent không cần đọc)
├── AGENTS.md                  ← QUY TẮC CHUNG cho mọi agent
├── CLAUDE.md                  ← Claude Code (import AGENTS.md)
├── MUSE.md                    ← Muse: prompt khởi động phiên
├── .agent/
│   ├── rules/00-project-rules.md   ← Antigravity: rule luôn bật
│   └── workflows/run-phase.md      ← Antigravity: workflow chạy 1 giai đoạn
├── docs/                      ← ĐẶC TẢ (nguồn sự thật)
│   ├── 01-product-spec.md
│   ├── 02-architecture.md
│   ├── 03-data-model.md
│   ├── 04-business-rules.md   ← BR-01..BR-36, ưu tiên cao nhất
│   ├── 05-roles-permissions.md
│   ├── 06-ui-ux.md
│   ├── 07-forecast-alerts.md
│   ├── 08-testing-acceptance.md
│   ├── 09-seed-data.md        ← cơ cấu 9 đơn vị, 9 loại khu vực, import 152 tiêu chí
│   └── 10-open-decisions.md   ← D1..D12: điều agent KHÔNG được tự quyết
├── prompts/                   ← PROMPT THEO GIAI ĐOẠN
│   ├── P00-bootstrap.md … P12-hardening-deploy.md
│   └── R1-review.md           ← review độc lập sau mỗi giai đoạn
└── templates/PROGRESS.template.md
```

## 2. Cách dùng

### Bước 0 - Chuẩn bị (làm 1 lần)
0. Tạo tài khoản và kết nối hạ tầng: **Neon** (project region Singapore, nhánh `main` và `dev`), **Vercel** (nối repo GitHub, bật tích hợp Neon để mỗi Preview có nhánh DB riêng, tạo Blob store), **Resend** nếu cần email. Chi tiết biến môi trường ở `docs/02-architecture.md` mục 7.
1. Tạo thư mục dự án rỗng, chép **toàn bộ** bộ file này vào gốc (giữ nguyên `.agent/`).
2. Đặt file checklist Excel thật của trường vào `data/import/checklist_5s.xlsx` (tạo thư mục nếu chưa có; **thêm vào `.gitignore`** nếu không muốn đưa lên GitHub). Chưa có file thì hệ thống dùng tiêu chí giả có nhãn "[DỮ LIỆU MẪU]".
3. Đọc `docs/10-open-decisions.md`, chốt được mục nào thì tick và sửa giá trị ngay, nhất là D1 (điểm chính thức), D2 (hạn thẻ đỏ), D8 (đăng nhập).
4. `git init` và commit bộ tài liệu này trước khi cho agent code.

### Bước 1 - Chạy từng giai đoạn
Lặp lại cho P00 → P12, **mỗi giai đoạn một phiên**:
1. Mở file `prompts/Pxx-*.md`, copy khối **Prompt** dán cho agent (kèm nói "đọc file prompts/Pxx-*.md").
2. Duyệt kế hoạch agent đưa ra (agent bắt buộc trình bày trước khi code).
3. Agent code xong thì tự chạy test và cập nhật `PROGRESS.md`.
4. Mở phiên **mới** chạy `prompts/R1-review.md` để review độc lập. Còn lỗi mức CHẶN thì quay lại phiên code để sửa.
5. Commit, gắn tag `pxx-done`, rồi sang giai đoạn sau.

### Theo từng công cụ

| Công cụ | Cách nạp quy tắc | Cách chạy giai đoạn |
|---|---|---|
| **Claude Code** | Tự đọc `CLAUDE.md` (đã import `AGENTS.md`) | Bật plan mode (Shift+Tab), dán prompt giai đoạn. Review: mở phiên mới hoặc nhờ chạy subagent với `R1-review.md` |
| **Antigravity** | Tự đọc `.agent/rules/` (và `AGENTS.md` nếu phiên bản hỗ trợ) | Chế độ Planning; gõ `/run-phase` (workflow) hoặc dán prompt; duyệt Implementation Plan; xem Walkthrough + ảnh chụp từ browser agent |
| **Muse** | Dán `AGENTS.md` vào phần rules/knowledge của dự án; nếu không có thì dán "Prompt khởi động phiên" trong `MUSE.md` vào đầu mỗi chat | Mỗi chat một giai đoạn (P04, P06 nên chia đôi a/b) |

> Nên dùng **một công cụ chính** để code (đỡ lệch phong cách) và một công cụ khác để review (R1). Ví dụ: Claude Code code, Antigravity review và chụp màn hình kiểm tra UI.

## 3. Thứ tự và phụ thuộc

```
P00 → P01 → P02 → P03 → P04 → P05 → P06 → P07 → P08 → P09 ║ P10 → P11 → P12
                         (lõi)        (lõi)          (bản dùng thí điểm)  (P1)
```
- Xong **P09** là có bản đủ module P0 để **thí điểm 01 học kỳ**.
- P10, P11 là P1 (đào tạo, dự báo); P12 hoàn thiện và triển khai.
- P2 (gợi ý cải tiến bằng AI, mã QR, liên kết tài sản xưởng) **không** nằm trong bộ này.

## 4. Mẹo kiểm soát chất lượng

- Hỏi agent "quy tắc BR nào chưa có test?" sau mỗi giai đoạn.
- Ba lỗi agent hay mắc với dự án này, cần kiểm tra bằng mắt:
  1. Tính N/A như 0 (kiểm tra ca (4, 2, N/A) phải ra **75**, không phải 50).
  2. Cho đơn vị tự đóng việc khắc phục.
  3. Tự bịa nội dung tiêu chí thay vì dùng importer.
- Muốn đổi yêu cầu: **sửa file docs trước** (nhất là `04-business-rules.md`), sau đó mới bảo agent sửa code theo docs.
# 5s
