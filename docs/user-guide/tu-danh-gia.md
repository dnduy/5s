# Tự đánh giá 5S

Dành cho Đầu mối 5S, Trưởng đơn vị và Ban Điều phối. Màn hình chấm dùng tốt trên điện thoại.

## Luồng

1. **Đầu mối 5S mở phiếu**: vào **Tự đánh giá**, chọn khu vực trong chu kỳ đang mở, bấm **Bắt đầu chấm**. Phiếu dùng đúng bộ tiêu chí Ban Điều phối gán cho loại khu vực trong chu kỳ.
2. **Chấm từng tiêu chí**: chọn 1 Chưa đạt, 2 Đạt, 3 Tốt, 4 Xuất sắc hoặc N/A. Không có điểm 0.
   - Điểm 1 bắt buộc ghi nguyên nhân, đề xuất khắc phục và có ít nhất 1 ảnh.
   - Điểm từ ngưỡng minh chứng trở xuống (mặc định 2) bắt buộc có ảnh.
   - Tiêu chí so sánh với kỳ trước tự để N/A ở kỳ đầu và không sửa được.
   - Mỗi thay đổi tự lưu. Khi mất mạng, thay đổi được giữ trên máy và gửi lại khi có mạng.
   - Điểm dự kiến và xếp loại hiện ở đầu màn hình, chỉ để tham khảo.
3. **Trưởng đơn vị xác nhận** khi phiếu đã đủ. Sửa bất kỳ dòng nào sau đó sẽ xóa xác nhận, phải xác nhận lại.
4. **Đầu mối 5S nộp phiếu**. Sau khi nộp, đơn vị không sửa được (khóa cả ở cơ sở dữ liệu).
5. **Ban Điều phối duyệt hoặc trả lại** ở hàng đợi **Tự đánh giá**. Trả lại cần ghi lý do và hạn sửa. Người đã chấm, nộp hoặc xác nhận phiếu không được tự duyệt phiếu đó.
6. Phiếu bị trả lại: đơn vị sửa trong hạn, xác nhận và nộp lại. Quá hạn thì nhờ Ban Điều phối gia hạn.

## Cách tính điểm

Điểm = tổng (điểm × trọng số) / tổng (4 × trọng số) × 100, bỏ qua tiêu chí N/A, làm tròn 2 chữ số. Xếp loại theo ngưỡng trong Tham số hệ thống (mặc định Xuất sắc từ 90, Tốt từ 75, Đạt từ 60).

## Dữ liệu mẫu

Khi bật chế độ demo, Khoa Nhiệt có 3 phiếu: Văn phòng đã duyệt, Phòng thí nghiệm chờ duyệt, Xưởng đang chấm dở. Tiêu chí và ảnh đều là [DỮ LIỆU MẪU].
