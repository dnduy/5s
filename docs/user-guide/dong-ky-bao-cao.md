# Tổng quan, đóng kỳ và báo cáo

## Trang chủ theo vai trò

- **Ban Điều phối, Lãnh đạo:** tổng quan toàn trường gồm điểm trung bình kỳ đã đóng gần nhất, xu hướng 6 kỳ, xếp hạng trong từng nhóm khu vực, bản đồ nhiệt đơn vị theo kỳ, tiến độ nộp phiếu kỳ đang mở, chênh lệch tự đánh giá và kiểm tra, lỗi lặp lại, việc khắc phục an toàn quá hạn, thẻ đỏ tồn đọng và khối **Khu vực rủi ro cao** (xưởng, phòng thí nghiệm).
- **Trưởng đơn vị, đầu mối, thành viên:** tổng quan của đơn vị mình: điểm tạm tính kỳ đang mở theo từng khu vực, điểm theo S1 đến S5, việc quá hạn và sắp đến hạn, vị trí trong nhóm ở kỳ đã đóng gần nhất.
- Khối **Dự báo** đang để trống, sẽ có ở giai đoạn dự báo.

## Đóng kỳ (Ban Điều phối)

1. Mở kỳ đang chạy ở **Chu kỳ** rồi bấm **Đóng kỳ**.
2. Màn hình xem trước cho biết điểm chính thức sẽ chọn cho từng khu vực, xếp hạng dự kiến theo nhóm, các phiếu chưa xong và khu vực chưa có điểm chính thức.
3. Gõ đúng **mã kỳ** vào ô xác nhận rồi bấm **Đóng kỳ**.

Lưu ý:
- Điểm chính thức chọn theo tham số `official_score_source` (BR-17): mặc định ưu tiên phiếu kiểm tra đã công bố, không có thì lấy phiếu tự đánh giá đã duyệt.
- Xếp hạng chỉ so trong cùng nhóm khu vực, ví dụ xưởng với xưởng (BR-32).
- **Đóng kỳ không đảo ngược** (BR-33). Sau khi đóng, phiếu, ảnh minh chứng và kết quả của kỳ bị khóa, không sửa được. Trưởng đơn vị và đầu mối nhận thông báo.

## Báo cáo kỳ (Ban Điều phối, Lãnh đạo, Trưởng đơn vị, đầu mối)

Vào **Báo cáo kỳ**, chọn kỳ đã đóng. Trưởng đơn vị và đầu mối chỉ thấy số liệu đơn vị mình.

- So sánh với kỳ trước, học kỳ trước và cùng giai đoạn của học kỳ trước.
- **Xuất Excel:** bảng điểm kỳ, xếp hạng theo nhóm, danh sách khắc phục, thẻ đỏ.
- **Tải PDF:** báo cáo tổng kết kỳ (điểm, xếp loại, điểm mạnh, cần cải thiện, quá hạn, thẻ đỏ tồn đọng).

Mẫu Excel và PDF hiện là mẫu chung. Khi nhà trường có mẫu chính thức (quyết định D9), chỉ cần thay lớp xuất báo cáo, số liệu giữ nguyên.
