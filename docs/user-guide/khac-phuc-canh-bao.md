# Hướng dẫn việc khắc phục và cảnh báo

## Việc khắc phục sinh ra từ đâu

Hệ thống tự tạo một **việc khắc phục** cho mỗi tiêu chí bị chấm từ ngưỡng `corrective_threshold` trở xuống (mặc định 1 điểm) khi:

- Ban Điều phối **duyệt** phiếu tự đánh giá, hoặc
- kiểm tra viên **công bố** phiếu kiểm tra.

Một khu vực, một tiêu chí, một kỳ chỉ có một việc đang mở. Nếu lần chấm sau lại 1 điểm, việc cũ được ghi thêm dòng "Lặp lại" chứ không tạo việc mới.

Hạn xử lý theo mức độ (tham số `due_days`):

| Mức độ | Hạn |
|---|---|
| An toàn | 3 ngày |
| Sắp xếp, vệ sinh | 7 ngày |
| Cần mua sắm, sửa chữa | Ban Điều phối duyệt hạn riêng |

Người chấm có thể đổi mức độ của tiêu chí bị 1 điểm ngay trên phiếu (ô **Mức độ khắc phục**); thay đổi được ghi nhật ký.

## Đơn vị: làm và gửi xác nhận

1. Vào **Khắc phục**. Tab **Đang mở** là việc của đơn vị bạn; tab **Quá hạn** là việc đã qua hạn.
2. Mở một việc, ghi **Tiến độ** khi đang làm.
3. Chụp **ảnh sau khắc phục** (tối đa 6 ảnh).
4. Bấm **Gửi đề nghị xác nhận** và chọn ngày hoàn thành. Cần ít nhất 1 ảnh sau.

Đơn vị không tự đóng việc. Việc chỉ đóng khi người phúc tra xác nhận Đạt.

## Ban Điều phối: duyệt hạn, giao người phúc tra, phúc tra

- **Chờ duyệt hạn**: việc cần mua sắm, sửa chữa. Mở việc và nhập hạn ở mục **Duyệt hạn xử lý**. Có thể gia hạn sau đó.
- **Giao người phúc tra**: chọn kiểm tra viên đã có chứng nhận, không thuộc đơn vị thực hiện, không phụ trách khu vực và không chấm hoặc duyệt khu vực đó trong kỳ. Không giao thì Ban Điều phối tự phúc tra.
- **Phúc tra**: ở tab **Chờ xác nhận**, đến tận nơi, rồi
  - bấm **Xác nhận Đạt và đóng** với ngày hoàn thành thực tế, hoặc
  - bấm **Yêu cầu làm lại**, ghi phần chưa đạt và hạn mới.

Hệ thống chặn người thuộc đơn vị thực hiện đóng việc, kể cả khi người đó có vai trò kiểm tra viên hoặc Ban Điều phối. Cơ sở dữ liệu cũng chặn lớp thứ hai.

## Cảnh báo 3 cấp

Hệ thống quét hằng ngày (cron `alerts`):

| Mức | Khi nào | Gửi tới |
|---|---|---|
| NHẮC | Trước hạn `remind_before_days` ngày | Đầu mối 5S |
| CẢNH BÁO | Đến hạn chưa xong; tiêu chí an toàn bị 1 điểm (báo ngay) | Đầu mối và người phụ trách khu vực |
| LEO THANG | Quá hạn theo `escalate_after_days` (mặc định 3 và 7 ngày) | Thêm Trưởng đơn vị và Ban Điều phối |

Quá hạn từ mốc cuối (7 ngày) được đưa vào **báo cáo tuần** gửi Ban Điều phối và Lãnh đạo (cron `weekly-report`).

Các cảnh báo khác: đơn vị chậm nộp tự đánh giá, người chấm chưa qua đào tạo kiểm tra viên.

Ở trang **Cảnh báo**:

- **Chưa đọc** / **Tất cả của tôi**: cảnh báo gửi tới bạn. Bấm **Đã đọc** để Ban Điều phối biết bạn đã nhận.
- **Toàn trường** (Ban Điều phối, Lãnh đạo): mọi cảnh báo đang mở và số người chưa đọc.
- **Nhận cảnh báo qua email**: bật hoặc tắt cho riêng bạn. Email chỉ gửi khi máy chủ đã cấu hình `RESEND_API_KEY` và `MAIL_FROM`.

Quét lại nhiều lần trong ngày không tạo cảnh báo trùng. Khi việc được gửi xác nhận hoặc đóng, cảnh báo của việc đó tự chuyển sang đã xử lý.
