# Kênh Zalo (D10, BR-31)

**Trạng thái:** chưa bật. Hệ thống dùng `NullZaloNotifier` (không gửi gì). Thông báo trong ứng dụng là kênh chính thức, email là kênh bổ trợ.

## Đã có trong mã nguồn

- Interface `ZaloNotifier` ở `src/server/notify/zalo.ts`: thuộc tính `enabled` và hàm `send(userId, payload)`.
- `getZaloNotifier()` trả lớp đang dùng; `setZaloNotifier()` để thay lớp khi có tài khoản Zalo (và dùng trong test).
- `dispatchPendingEmails()` gọi Zalo cho cùng các loại thông báo được gửi email, sau khi giao dịch đã ghi xong. Lỗi Zalo chỉ ghi log, không làm hỏng nghiệp vụ.

## Điều kiện để bật (nhà trường cần quyết, D10)

1. Nhà trường có **Zalo Official Account (OA)** đã xác thực tổ chức.
2. Đăng ký **ZNS (Zalo Notification Service)** qua đối tác ZNS hoặc trực tiếp, nạp ngân sách gửi tin (ZNS tính phí theo tin).
3. Tạo và chờ Zalo **duyệt mẫu tin (template)** cho từng loại: nhắc hạn, việc khắc phục mới, kết quả chấm mới, cảnh báo quá hạn. Nội dung mẫu cố định, chỉ thay tham số.
4. Có **số điện thoại** của người nhận (hiện hệ thống chưa lưu, theo nguyên tắc dữ liệu tối thiểu ở docs/01 mục 6) và sự đồng ý nhận tin của người dùng.
5. Xem lại quy định bảo vệ dữ liệu cá nhân khi gửi số điện thoại cho bên thứ ba (liên quan D14).

## Khi đã đủ điều kiện

1. Thêm cột số điện thoại (không bắt buộc) và ô đồng ý nhận Zalo ở trang **Tài khoản và thông báo**.
2. Viết lớp `ZnsZaloNotifier implements ZaloNotifier`: ánh xạ `payload.type` sang mã template đã duyệt, gọi API ZNS, đọc khóa từ biến môi trường (ví dụ `ZALO_OA_ID`, `ZALO_ACCESS_TOKEN`), không ghi khóa vào mã nguồn.
3. Gọi `setZaloNotifier(new ZnsZaloNotifier(...))` khi khởi động nếu đủ biến môi trường.
4. Viết test với lớp giả (như test email hiện có) cho: người không đồng ý thì không gửi; lỗi API không làm hỏng thao tác.
