# AGENTS.md - Quy tắc chung cho mọi AI coding agent

Dự án: **HueIC 5S Digital**, ứng dụng web quản lý hoạt động 5S cho Trường Cao đẳng Công nghiệp Huế.
Áp dụng cho mọi agent: Claude Code, Google Antigravity, Muse hoặc agent khác. File theo từng công cụ (`CLAUDE.md`, `.agent/rules/*`, `MUSE.md`) chỉ trỏ về đây và bổ sung phần riêng.

## 1. Đọc trước khi code (bắt buộc, theo thứ tự)

1. `docs/04-business-rules.md`: **nguồn chuẩn**, ưu tiên cao nhất.
2. `docs/01-product-spec.md`
3. `docs/02-architecture.md`
4. `docs/03-data-model.md`
5. `docs/05-roles-permissions.md`
6. File `docs/` liên quan tới giai đoạn đang làm.
7. `PROGRESS.md`: biết đã làm tới đâu.
8. `docs/10-open-decisions.md`: biết điều gì **không được tự quyết**.

## 2. Thứ tự ưu tiên khi có mâu thuẫn

`docs/04-business-rules.md` > `docs/03-data-model.md` > `docs/05-roles-permissions.md` > các file docs khác > prompt giai đoạn > suy đoán của agent.

Gặp mâu thuẫn hoặc thiếu thông tin: **dừng phần đó**, ghi vào `docs/10-open-decisions.md` (mã D-xx mới) và `PROGRESS.md`, chọn phương án an toàn (tham số hóa, mặc định bảo thủ), rồi làm tiếp phần khác.

## 3. Cách làm việc

- **Làm đúng một giai đoạn mỗi lần** (`prompts/Pxx-*.md`). Không nhảy sang giai đoạn sau, không "tiện tay" làm module khác.
- Đầu mỗi giai đoạn: tóm tắt kế hoạch thành danh sách việc (5-15 mục), liệt kê file sẽ tạo/sửa, rồi mới code.
- Commit nhỏ, theo Conventional Commits có tiếng Việt: `feat(scoring): tính điểm loại trừ N/A (BR-03)`.
- Cuối giai đoạn chạy đủ:
  ```bash
  pnpm db:reset        # drop + migrate + seed trên DB local/nhánh dev (KHÔNG BAO GIỜ trên nhánh main)
  pnpm test            # vitest unit + integration
  pnpm lint && pnpm typecheck
  pnpm build
  ```
  Sau đó cập nhật `PROGRESS.md` theo mẫu có sẵn.
- **Không được báo "xong" nếu test đỏ** hoặc còn TODO trong phạm vi giai đoạn. Còn việc chưa làm được thì ghi rõ ở `PROGRESS.md` mục "Còn tồn".

## 4. Những điều KHÔNG được làm

1. Không tự bịa nội dung 152 tiêu chí. Dùng importer + placeholder đánh dấu `[DỮ LIỆU MẪU]` (xem `docs/09-seed-data.md`).
2. Không dùng số `0` để biểu diễn "Không áp dụng" (BR-02).
3. Không viết lại công thức điểm ngoài `src/server/domain/scoring/score-calculator.ts` (BR-03).
4. Không cho đơn vị tự đóng việc khắc phục (BR-21).
5. Không gộp quyền chấm, duyệt, đóng việc cho cùng người, cùng khu vực, cùng kỳ (BR-23).
6. Không cho sửa/xóa `audit_logs`, không xóa cứng dữ liệu nghiệp vụ (BR-35).
7. Không hard-code ngưỡng, số ngày hạn, mức cảnh báo; tất cả lấy từ `settings` (`docs/09-seed-data.md` mục 6).
8. Không tạo tài khoản demo ở production; dữ liệu mẫu phải có cờ `is_demo` và nhãn "DỮ LIỆU MẪU" trên UI.
9. Không đổi stack, không thêm package lớn ngoài danh sách ở `docs/02-architecture.md` khi chưa cập nhật file đó và ghi lý do.
10. Không sửa migration đã thuộc giai đoạn trước; muốn đổi thì `drizzle-kit generate` migration mới. Không `drizzle-kit push` lên nhánh Neon `main`.
11. Không đưa `blob_url` gốc của ảnh minh chứng ra client; ảnh phải đi qua `/api/media/[id]` có kiểm tra quyền.
12. Không viết giao diện tiếng Việt không dấu hoặc trộn tiếng Anh vào nhãn UI.
13. Không dùng Edge runtime cho code cần DB transaction hoặc `sharp`; không truy vấn DB trong `middleware.ts`.
14. Không đặt secret trong biến `NEXT_PUBLIC_*`; không log chuỗi kết nối DB.

## 5. Quy ước code

- TypeScript strict, Next.js App Router, Server Components mặc định; `"use client"` chỉ cho component có tương tác.
- Code, tên biến, bảng, cột: **tiếng Anh**. Comment, nhãn UI, thông báo lỗi: **tiếng Việt có dấu**.
- Trạng thái: `pgEnum` + map nhãn tiếng Việt trong `src/lib/labels.ts`.
- Luồng một thao tác ghi: `Server Action (src/server/actions)` → `getActor()` → `assertCan()` → `zod.parse()` → `service (src/server/services)` trong `db.transaction()` → ghi audit → `revalidatePath()`.
- Logic thuần (tính điểm, hạn, xếp cặp, dự báo) ở `src/server/domain/`, không import `db` hay `next/*`, có unit test.
- Mọi hàm đọc danh sách nhận `actor` và áp scope đơn vị.
- Test Vitest đặt tên kèm mã BR: `it('BR-21 không cho người của đơn vị thực hiện đóng việc khắc phục')`.
- Không để `console.log` debug trong code commit; dùng logger `src/lib/logger.ts`.

## 6. Định nghĩa "Hoàn thành" cho mỗi giai đoạn

- [ ] Toàn bộ checklist "Nghiệm thu" trong file prompt giai đoạn được tick.
- [ ] `pnpm db:reset` sạch; `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build` đều qua.
- [ ] UI đã kiểm tra ở 375px và 1280px (chụp màn hình lưu `docs/screenshots/Pxx/` nếu công cụ hỗ trợ).
- [ ] `PROGRESS.md` cập nhật: đã làm, file chính, quyết định đã đưa ra, còn tồn, cần chủ dự án quyết.
