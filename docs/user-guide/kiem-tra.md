# Hướng dẫn kiểm tra, kiểm tra chéo và đột xuất

Trang **Kiểm tra** trên menu. Phiếu kiểm tra luôn tách riêng với phiếu tự đánh giá của đơn vị: kiểm tra viên không sửa được điểm đơn vị đã chấm.

## Ban Điều phối: lập đợt kiểm tra

1. Vào **Kiểm tra → Lập đợt kiểm tra**.
2. Chọn loại **Định kỳ** (tính vào kết quả chính thức) hoặc **Đột xuất** (chỉ để theo dõi), ngày kiểm tra và tên đợt.
3. Tích các đơn vị cần kiểm tra và chọn người chấm cho từng đơn vị. Hệ thống tạo một phiếu cho mỗi khu vực đang hoạt động.

Hệ thống từ chối người chấm khi:

- là kiểm tra viên chưa hoàn thành khóa Kiểm tra viên nội bộ;
- là tài khoản quản trị (kể cả khi có thêm vai trò khác);
- đang phụ trách khu vực được chấm;
- đã duyệt phiếu tự đánh giá của khu vực đó trong cùng kỳ (tách quyền).

## Ban Điều phối: kiểm tra chéo

1. Vào **Kiểm tra → Kiểm tra chéo**. Hệ thống đề xuất cặp: ưu tiên đơn vị cùng nhóm so sánh, chia đều số phiếu cho người chấm, tránh lặp cặp của kỳ trước khi còn lựa chọn khác.
2. Xem mục **Lý do loại trừ** để biết vì sao một người không được xếp (cùng đơn vị, đang phụ trách đơn vị, người lập đợt phụ trách trực tiếp).
3. Có thể đổi người chấm từng dòng và ghi lý do, rồi bấm **Tạo đợt kiểm tra chéo**.

## Kiểm tra viên: chấm và công bố

1. Mở **Kiểm tra**, mục **Phiếu bạn được giao chấm**, bấm **Chấm**.
2. Chấm từng tiêu chí như màn tự đánh giá. Điểm từ 2 trở xuống cần ảnh và **nhận xét**; điểm 1 cần thêm nguyên nhân và đề xuất khắc phục. Ngưỡng ảnh lấy từ tham số hệ thống.
3. Ghi điểm mạnh và điểm cần cải thiện.
4. Bấm **Công bố kết quả**. Sau khi công bố phiếu bị khóa, đơn vị nhận thông báo.

Khi công bố, hệ thống so với phiếu tự đánh giá cùng kỳ (đã nộp hoặc đã duyệt) và gắn nhãn **Chênh lệch lớn** cho tiêu chí lệch từ 2 điểm trở lên.

## Đơn vị: xem kết quả và gửi ý kiến

- Trưởng đơn vị và Đầu mối 5S xem kết quả sau khi công bố, kèm điểm tự đánh giá để so sánh.
- Có thể **Gửi ý kiến** trong số ngày phản hồi của chu kỳ (mặc định 5 ngày). Ý kiến được lưu lại cho Ban Điều phối và người chấm xem, **không làm thay đổi điểm**.

## Màn hình chênh lệch

**Kiểm tra → Chênh lệch điểm** liệt kê khu vực có điểm tự đánh giá cao hơn điểm kiểm tra từ ngưỡng `large_gap_total` (mặc định 10 điểm). Tích **Hiện mọi khu vực** để xem cả các khu vực lệch ít.
