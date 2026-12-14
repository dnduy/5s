# 06. Giao diện và trải nghiệm

## 1. Nguyên tắc

- Ngôn ngữ: **tiếng Việt có dấu 100%**; thuật ngữ thống nhất với Phụ lục C của tài liệu gốc (5S, S1-S5, Ban Điều phối 5S, Đầu mối 5S, Thẻ đỏ, Phúc tra, MSDS, FIFO, Shadow board).
- **Mobile-first cho các màn hình hiện trường:** Tự đánh giá, Chấm kiểm tra, Cập nhật khắc phục, Dán thẻ đỏ, Nhật ký 5S. Thiết kế chuẩn ở chiều rộng 360-414px, vùng chạm tối thiểu 44px.
- **Desktop cho:** cấu hình, duyệt, dashboard toàn trường, báo cáo.
- Màu trạng thái: xanh (đạt/đã đóng), vàng (sắp hạn/cần chú ý), đỏ (quá hạn/an toàn), xám (N/A). **Không chỉ dùng màu**: luôn kèm nhãn chữ hoặc icon (người dùng mù màu).
- Màu chủ đạo: xanh dương đậm của trường (đặt token `--brand` trong Tailwind; chủ dự án cung cấp mã màu sau).
- Font: Be Vietnam Pro hoặc Inter (hỗ trợ tiếng Việt tốt); cỡ chữ cơ bản 16px trên mobile.
- Đánh dấu **"DỮ LIỆU MẪU"** rõ ràng trên mọi màn hình khi hệ thống chạy với dữ liệu demo (`APP_DEMO=true`).

## 2. Điều hướng theo vai trò

| Vai trò | Trang chủ sau đăng nhập |
|---|---|
| unit_focal / unit_head | Bảng điều khiển đơn vị: điểm dự báo kỳ tới, 3 tiêu chí rủi ro cao nhất (kèm ảnh kỳ trước + gợi ý khắc phục), việc quá hạn/sắp hạn, vị trí so với các đơn vị cùng nhóm |
| coordinator | Tổng quan toàn trường: tiến độ nộp, bản đồ nhiệt đơn vị (xanh/vàng/đỏ), cảnh báo an toàn chưa xử lý, hàng đợi duyệt, chênh lệch tự đánh giá - kiểm tra, lỗi lặp nhiều nhất |
| auditor | Danh sách lịch chấm được giao |
| member | Hướng dẫn + khóa học được giao + nhật ký 5S |
| leadership | Tổng quan toàn trường (chỉ xem) + báo cáo tổng kết |
| admin | Người dùng, tham số, audit |

## 3. Màn hình chấm điểm (quan trọng nhất)

```
┌─────────────────────────────────────┐
│ Lab CNTT - P.A201      Kỳ HK1 26-27 │
│ Điểm dự kiến: 82,5   [Tốt]  ▓▓▓▓▓░  │  ← sticky, cập nhật realtime
├─────────────────────────────────────┤
│ [S1] [S2] [S3] [S4] [S5]   12/16 ✔  │  ← tab nhóm + tiến độ
├─────────────────────────────────────┤
│ S11 Không có máy/thiết bị hỏng ...  │
│ (i) Xem ảnh mẫu đạt / không đạt     │
│ ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌─────────┐     │
│ │1 │ │2 │ │3 │ │4 │ │Không ÁD │     │  ← nút lớn
│ └──┘ └──┘ └──┘ └──┘ └─────────┘     │
│ [📷 Chụp ảnh] [Ghi chú]             │
│ (score=1 → bắt buộc: Nguyên nhân,   │
│  Đề xuất khắc phục, ≥1 ảnh)         │
└─────────────────────────────────────┘
[Lưu nháp]                [Nộp phiếu]
```
- Tự động lưu nháp sau mỗi thao tác (debounce 800ms); hiện chỉ báo "Đã lưu".
- Mất mạng: giữ dữ liệu trong bộ nhớ trình duyệt, báo "Chưa đồng bộ", tự gửi lại khi có mạng. Không bắt buộc offline đầy đủ.
- Ảnh: dùng `<input type="file" accept="image/*" capture="environment">`, nén phía client (canvas, tối đa 1600px, chất lượng 0.8) trước khi upload; hiện thumbnail ngay.
- N/A tự động (BR-05) hiển thị khóa, kèm chú thích "Kỳ đầu - chưa có dữ liệu so sánh".
- Tiêu chí an toàn có nhãn đỏ "An toàn".
- Nộp phiếu: chặn nếu còn tiêu chí chưa chấm, hoặc thiếu ảnh/nguyên nhân theo BR-11 và BR-12; liệt kê lỗi và cho bấm vào từng lỗi để nhảy tới tiêu chí đó.

## 4. Danh sách khắc phục

- Bộ lọc: mức độ, trạng thái, quá hạn, đơn vị, khu vực, kỳ.
- Thẻ việc: mã, tiêu chí, khu vực, hạn (đếm ngược "còn 2 ngày" / "quá 4 ngày"), ảnh trước và ảnh sau đặt cạnh nhau.
- Màn hình phúc tra: so sánh ảnh trước/sau cạnh nhau (desktop) hoặc trượt (mobile); nút Đạt / Yêu cầu làm lại.

## 5. Bảng điều khiển và báo cáo

- Biểu đồ: đường điểm qua các kỳ; cột điểm theo S1-S5; bản đồ nhiệt đơn vị × kỳ.
- Dự báo luôn hiện **khoảng** (ví dụ "70 (66-74)") cùng dòng "Thông tin tham khảo, không phải điểm chính thức".
- Mọi bảng đều có nút xuất Excel; báo cáo tổng kết có xuất PDF.

## 6. Khả năng tiếp cận

- Đạt tối thiểu WCAG 2.1 AA về tương phản, nhãn form, điều hướng bằng bàn phím trên desktop.
- Ảnh có `alt` tự sinh: "Ảnh minh chứng S11 - Lab CNTT - 12/03/2027".
