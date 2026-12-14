# Checklist nghiệm thu thí điểm (UAT)

Dành cho Ban Điều phối 5S tự tick khi chạy thử. Kịch bản theo docs/08 mục 3.
Mỗi bước có cột "Ai làm" và "Kết quả cần thấy". Ghi ngày và người tick vào cuối mỗi bước.

**Chuẩn bị**

- [ ] Môi trường thí điểm đã deploy (xem `docs/deploy.md`), đã đăng nhập được bằng tài khoản Quản trị.
- [ ] Đã import bộ tiêu chí thật (`pnpm criteria:import`) hoặc chấp nhận chạy với bộ [DỮ LIỆU MẪU].
- [ ] Có tài khoản cho đủ 7 vai trò; mỗi người đã đổi mật khẩu lần đầu.
- [ ] Ít nhất một điện thoại Android (Chrome) và một iPhone (Safari) để thử bước 3 đến 6.

## Bước 1. Tạo chu kỳ, chốt bộ tiêu chí, giao lịch

Ai làm: Ban Điều phối.

- [ ] Vào **Chu kỳ 5S** > Tạo chu kỳ HK1, chọn 9 bộ tiêu chí, chọn 9 đơn vị, đặt hạn tự đánh giá.
- [ ] Mở chu kỳ. Kết quả: 9 bộ tiêu chí chuyển sang "Đã khóa"; đơn vị nhận thông báo.
- [ ] Thử sửa một tiêu chí của bộ đã khóa: hệ thống không cho sửa, gợi ý nhân bản.

Người tick: ............ Ngày: ............

## Bước 2. Lập và duyệt kế hoạch đơn vị

Ai làm: Đầu mối Khoa Nhiệt, Trưởng khoa Nhiệt.

- [ ] Đầu mối vào **Kế hoạch**, giao người phụ trách khu vực, thêm lịch tự kiểm tra, nộp kế hoạch.
- [ ] Trưởng khoa duyệt. Kết quả: kế hoạch "Đã duyệt", đầu mối nhận thông báo.

Người tick: ............ Ngày: ............

## Bước 3. Tự đánh giá có tiêu chí an toàn 1 điểm

Ai làm: Đầu mối Khoa Nhiệt (trên điện thoại), Ban Điều phối.

- [ ] Mở phiếu Phòng thí nghiệm Hóa, chấm một tiêu chí an toàn 1 điểm.
- [ ] Hệ thống bắt nhập Nguyên nhân, Đề xuất khắc phục và chụp ít nhất 1 ảnh mới cho lưu đủ.
- [ ] Ảnh chụp từ camera điện thoại tải lên được, hiện ảnh thu nhỏ.
- [ ] Chấm hết các tiêu chí, Trưởng khoa xác nhận, gửi Ban Điều phối.
- [ ] Ban Điều phối duyệt phiếu. Kết quả: phiếu "Đã duyệt", điểm và xếp loại hiển thị.

Người tick: ............ Ngày: ............

## Bước 4. Cảnh báo an toàn ngay khi lưu

- [ ] Ngay sau khi lưu tiêu chí an toàn 1 điểm (chưa cần nộp phiếu): mục **Cảnh báo** có cảnh báo an toàn.
- [ ] Mục **Khắc phục** có việc mới, nhãn "An toàn", hạn bằng ngày chấm cộng 3 ngày (tham số `due_days.safety`).

Người tick: ............ Ngày: ............

## Bước 5. Quá hạn và leo thang

Cần chờ đúng ngày hoặc nhờ kỹ thuật chạy job theo ngày giả lập: `pnpm job alerts --date=YYYY-MM-DD`.

- [ ] Hạn + 3 ngày chưa xử lý: có cảnh báo mức "Cảnh báo" cho đơn vị.
- [ ] Hạn + 6 ngày: có cảnh báo mức "Leo thang" gửi Trưởng khoa và Ban Điều phối.
- [ ] Chạy lại job cùng ngày không sinh cảnh báo trùng.

Người tick: ............ Ngày: ............

## Bước 6. Khắc phục, làm lại, đóng

Ai làm: Đầu mối Khoa Nhiệt, Kiểm tra viên, Ban Điều phối.

- [ ] Đơn vị chụp ảnh sau, bấm "Gửi đề nghị xác nhận". Không có ảnh sau thì không gửi được.
- [ ] Ban Điều phối giao kiểm tra viên phúc tra (tùy chọn).
- [ ] Kiểm tra viên bấm "Yêu cầu làm lại", nhập phần chưa đạt và hạn mới.
- [ ] Đơn vị làm lại, chụp ảnh sau mới, gửi lại.
- [ ] Ban Điều phối "Xác nhận Đạt và đóng", nhập ngày hoàn thành thực tế. Kết quả: "Đã đóng", cảnh báo liên quan tự đóng.
- [ ] Người trong Khoa Nhiệt không thấy nút đóng việc của đơn vị mình.

Người tick: ............ Ngày: ............

## Bước 7. Kiểm tra định kỳ và ý kiến phản hồi

- [ ] Ban Điều phối lên lịch kiểm tra, kiểm tra viên chấm, công bố.
- [ ] Đơn vị gửi ý kiến phản hồi trong thời hạn. Kết quả: điểm kiểm tra không đổi, phiếu có nhãn "Có phản hồi".
- [ ] Tiêu chí chênh từ 2 điểm trở lên giữa tự đánh giá và kiểm tra được gắn cờ.

Người tick: ............ Ngày: ............

## Bước 8. Đóng kỳ và báo cáo

- [ ] Ban Điều phối mở **Đóng kỳ**, xem trước, gõ mã kỳ để xác nhận.
- [ ] Xếp hạng chỉ so trong cùng nhóm (ví dụ các phòng thí nghiệm với nhau).
- [ ] Tải được 4 file Excel và PDF tổng kết, tiếng Việt có dấu đúng.
- [ ] Sau khi đóng, không sửa được phiếu của kỳ.

Người tick: ............ Ngày: ............

## Bước 9. Kỳ sau

- [ ] Tạo chu kỳ HK2 và mở. Tiêu chí so với kỳ trước (S53) không còn tự "Không áp dụng" ở khu vực đã có điểm kỳ trước.
- [ ] Trang chủ của đơn vị có khối "Dự báo kỳ tới" (cần từ 3 kỳ đã đóng).

Người tick: ............ Ngày: ............

## Kiểm tra chung trên điện thoại

- [ ] Các trang chính không bị tràn ngang ở màn hình nhỏ (khoảng 375px).
- [ ] Cài được lên màn hình chính (Android: menu > Thêm vào màn hình chính; iOS: Chia sẻ > Thêm vào MH chính).
- [ ] Đăng nhập sai 5 lần liên tiếp thì tài khoản bị khóa; Quản trị mở lại được ở **Người dùng**.

## Ghi chú kỹ thuật

- Bước 3 đến 6 có kịch bản tự động Playwright ở `e2e/uat-mobile.spec.ts`: `pnpm exec playwright install chromium`, rồi `pnpm db:reset && pnpm build && pnpm e2e`. Tài khoản mẫu phải tắt cờ đổi mật khẩu lần đầu trước khi chạy: `psql "$DATABASE_URL" -c 'update "user" set must_change_password = false where is_demo'`.
- Toàn bộ 9 bước ở tầng service: `pnpm test tests/integration/end-to-end-cycle.test.ts`.
