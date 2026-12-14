# Dự báo xu hướng và lỗi lặp

Dự báo chỉ là **thông tin tham khảo**: không đổi điểm chính thức, không dùng làm căn cứ kỷ luật (docs/07).

## Ai xem được
- Ban Điều phối, Lãnh đạo: toàn trường (menu **Dự báo**, trang chủ toàn trường).
- Trưởng đơn vị, đầu mối 5S, thành viên: khu vực của đơn vị mình.
- Kiểm tra viên, quản trị hệ thống: không có mục này.

## Cách tính (bản quy tắc `rule_v1`)
- Lấy điểm chính thức của tối đa 3 kỳ đã đóng gần nhất (cài đặt `forecast.window`).
- 3 kỳ trở lên: kẻ đường xu hướng và kéo thêm một kỳ. 2 kỳ: lấy kỳ cuối cộng mức chênh giữa hai kỳ. Chỉ 1 kỳ: **chưa đủ dữ liệu**, không dự báo.
- Khoảng tin cậy = dự báo ± max(`min_ci`, `k` × độ lệch). Mặc định k = 1,5 và tối thiểu ±4 điểm.
- Dự báo cho khu vực, cho đơn vị (trung bình các khu vực) và cho từng chữ S.
- Tính lại khi Ban Điều phối đóng kỳ và mỗi đêm 02:00 (job `forecast`).

## Cảnh báo tụt điểm (`score_drop`)
Khi đóng kỳ, khu vực sẽ có cảnh báo nếu:
- Điểm tổng giảm 2 kỳ liên tiếp, hoặc giảm mạnh hơn `score_drop_points` (mặc định 10 điểm) trong một kỳ.
- Một nhóm S giảm 2 kỳ liên tiếp, **kể cả khi điểm tổng vẫn từ 75 trở lên**.

Người nhận: trưởng đơn vị, đầu mối 5S của đơn vị và Ban Điều phối.

## Lỗi lặp
- Tiêu chí bị chấm từ `corrective_threshold` trở xuống (mặc định 1) ở 2 kỳ chính thức liên tiếp thì vào danh sách lỗi lặp, kèm ảnh kỳ trước và gợi ý khắc phục lấy từ biện pháp đề xuất gần nhất.
- Trang chủ đơn vị hiện 3 tiêu chí nguy cơ cao nhất; trang chủ toàn trường hiện 10 tiêu chí lặp nhiều nhất để sửa tiêu chí và đào tạo.
- Danh sách **Khắc phục** xếp việc thuộc lỗi lặp lên đầu, gắn nhãn **Lỗi lặp**.

## Mức nguy cơ trên thẻ dự báo
- **Nguy cơ cao:** dự báo hoặc cận dưới khoảng tin cậy dưới ngưỡng Đạt.
- **Cần theo dõi:** dự báo dưới ngưỡng Tốt, hoặc xu hướng đang giảm.
- **Ổn định:** còn lại.
