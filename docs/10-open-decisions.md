# 10. Các điểm chưa chốt (agent KHÔNG được tự quyết)

> Với mỗi mục: agent code theo **giá trị mặc định** ghi dưới đây, để ở dạng **tham số cấu hình được**, và không hard-code. Chủ dự án hoặc Ban Điều phối chốt xong thì cập nhật cột "Đã chốt".
> Khi agent gặp vấn đề mới cần quyết định nghiệp vụ, thêm dòng `D-xx` vào cuối file, chọn phương án an toàn nhất, và ghi vào `PROGRESS.md` mục "Cần chủ dự án quyết".

| Mã | Vấn đề | Mặc định đang dùng | Đã chốt |
|---|---|---|---|
| D1 | Điểm chính thức của kỳ lấy từ phiếu nào? (tài liệu gốc chưa nói rõ) | Kiểm tra định kỳ/chéo đã công bố mới nhất; không có thì lấy tự đánh giá đã duyệt (BR-17) | ☐ |
| D2 | Hạn xem xét thẻ đỏ: hướng dẫn ghi 3-5 ngày, phần hỏi đáp ghi 2 tuần | `null` → không cảnh báo, hiện banner nhắc (BR-26) | ☐ |
| D3 | Tiêu chí an toàn xưởng "không có tai nạn, sự cố" cần xác nhận của bộ phận Y tế + P.QTĐT: thêm bước xác nhận liên đơn vị, hay tách khỏi checklist chấm tại chỗ? | Thêm bước xác nhận: dòng chấm có `requires_cross_unit_confirmation` ở trạng thái "Chờ xác nhận liên đơn vị"; phiếu vẫn nộp được, điểm tạm tính | ☐ |
| D4 | Danh sách tiêu chí thuộc severity `safety` | Gắn bằng từ khóa khi import, Ban Điều phối duyệt lại (09-seed-data mục 4.5) | ☐ |
| D5 | Hạn xử lý tính theo ngày lịch hay ngày làm việc? | Ngày lịch | ☐ |
| D6 | Cảnh báo mức `warning` có gửi thêm Trưởng đơn vị không? | Không; Trưởng đơn vị nhận từ mức `escalated` | ☐ |
| D7 | Xếp hạng: gộp 3 loại lab vào 1 nhóm hay tách? | Gộp `lab` | ☐ |
| D8 | Đăng nhập: tài khoản nội bộ hay SSO Google Workspace/Microsoft 365 của trường? | Email + mật khẩu nội bộ; để sẵn chỗ cho Socialite | ☐ |
| D9 | Mẫu xuất báo cáo "theo mẫu nhà trường": chưa có file mẫu | Xuất bảng chuẩn; khi có file mẫu thì làm template riêng | ☐ |
| D10 | Kênh Zalo: dùng Zalo OA/ZNS (cần đăng ký và duyệt template) hay bỏ? | Interface + `NullZaloNotifier` (tắt) | ☐ |
| D11 | Gói hạ tầng khi chạy chính thức: Vercel Hobby (điều khoản dành cho mục đích cá nhân, phi thương mại; cron 1 lần/ngày) hay Pro; Neon Free hay Launch | Dev và thí điểm: Hobby + Neon Free; trước khi nhà trường dùng chính thức thì chốt lại | ☐ |
| D12 | Nhật ký 5S hằng ngày của sinh viên trực xưởng: chỉ tích checklist 5 phút đầu/cuối buổi, hay có chấm điểm? | Chỉ tích có/không + ghi chú + ảnh tùy chọn; không tính vào điểm | ☐ |
| D13 | Ảnh minh chứng trên Vercel Blob: dùng blob private (nếu gói hỗ trợ) hay public có pathname ngẫu nhiên + proxy `/api/media/[id]` | Proxy + không lộ `blob_url`; bật private nếu có | ☐ |
| D14 | Dữ liệu cá nhân (họ tên, email, ảnh hiện trường) lưu trên máy chủ ở nước ngoài (Neon, Vercel, region Singapore): cần nhà trường xác nhận phù hợp quy định hiện hành về bảo vệ dữ liệu cá nhân và chuyển dữ liệu ra nước ngoài | Chỉ lưu dữ liệu tối thiểu (docs/01 mục 6); có trang thông báo xử lý dữ liệu cá nhân | ☐ |
