# Chu kỳ 5S, kế hoạch đơn vị, nhật ký 5 phút

## Ban Điều phối: mở chu kỳ
1. Vào **Chu kỳ 5S** → **Tạo chu kỳ**. Nhập mã, tên, loại kỳ (Học kỳ/Tháng), ngày bắt đầu, kết thúc, giai đoạn trong học kỳ, số ngày phản hồi, chọn các đơn vị tham gia.
2. Bước 2: chọn bộ tiêu chí cho từng loại khu vực mà các đơn vị tham gia đang có. Chỉ hiện bộ đã có tiêu chí.
3. Bước 3: kiểm tra hạn tự đánh giá và ngày dự kiến kiểm tra của từng đơn vị. Hạn mặc định = ngày bắt đầu + tham số `self_assessment_default_days`.
4. Bấm **Mở chu kỳ**. Hệ thống chặn nếu còn thiếu bộ tiêu chí, đơn vị chưa có hạn hoặc chưa có khu vực. Khi mở: các bộ tiêu chí được khóa (BR-08), mỗi đơn vị có một kế hoạch ở trạng thái Đang lập, trưởng đơn vị và đầu mối 5S nhận thông báo.
5. Trang tiến độ chu kỳ cho biết đơn vị nào đã nộp, đã duyệt, sắp hạn, quá hạn. Có thể chỉnh hạn của từng đơn vị khi chu kỳ đang diễn ra.

## Đầu mối 5S: lập kế hoạch
1. Vào **Kế hoạch đơn vị**, mở kế hoạch của chu kỳ đang diễn ra.
2. Kiểm tra người phụ trách từng khu vực (đổi ngay trên trang nếu cần).
3. Thêm lịch: chọn khu vực, loại việc (Tự vệ sinh, Tự kiểm tra, Kiểm tra 5 phút đầu/cuối buổi), ngày, có thể lặp hằng tuần (tối đa 26 tuần).
4. Bấm **Nộp để duyệt**. Hệ thống chặn nếu chưa có lịch nào hoặc còn khu vực chưa có người phụ trách.

## Trưởng đơn vị: duyệt kế hoạch
Mở kế hoạch Chờ duyệt, bấm **Duyệt** hoặc **Trả lại** kèm lý do (ít nhất 5 ký tự). Kế hoạch bị trả lại có thể sửa và nộp lại. Mọi bước đều ghi nhật ký thao tác.

## Mọi người trong đơn vị: nhật ký 5 phút
Vào **Nhật ký 5S** trên điện thoại, chọn khu vực, buổi (đầu/cuối buổi), tick các mục đạt, chụp ảnh nếu cần rồi lưu. Mỗi khu vực mỗi buổi một bản ghi, lưu lại sẽ ghi đè. Được ghi bù tối đa 7 ngày, không ghi cho ngày tương lai. Danh sách mục lấy từ tham số `daily_log_items` (Ban Điều phối xác nhận lại nội dung).
