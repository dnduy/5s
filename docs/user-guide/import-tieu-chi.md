# Hướng dẫn import bộ tiêu chí từ Excel

Dành cho Ban Điều phối 5S. Hệ thống **không tự viết nội dung tiêu chí**: nội dung 152 tiêu chí nằm trong file checklist Excel của nhà trường và được đưa vào bằng chức năng import.

## 1. Chuẩn bị file

- Mỗi sheet là một loại khu vực. Tên sheet phải khớp bảng map trong `src/config/criteria-import.ts` (không phân biệt hoa thường và dấu), ví dụ `Phòng học lý thuyết`, `Lab CNTT`, `Xưởng thực hành`, `Phòng làm việc`, `Phòng thí nghiệm`, `Kho vật tư`, `Khu vực công cộng`, `Lab chăm sóc sắc đẹp`, `Sân thể chất`.
- Sheet `Tổng hợp` luôn bị bỏ qua (file gốc tham chiếu sai ô F33/F37 thay vì F34/F38).
- Mỗi sheet có một dòng tiêu đề (trong 15 dòng đầu) với các cột: `Mã`, `Nội dung`, `Điểm tối đa`, `Trọng số`, `Ghi chú/Bằng chứng`. Tên cột thay thế được khai báo trong cùng file cấu hình.
- Dòng tiêu đề nhóm (VD "S1 - SÀNG LỌC") và dòng tổng được bỏ qua tự động.

## 2. Hệ thống tự suy luận gì

| Trường | Cách suy luận | Cần duyệt lại? |
|---|---|---|
| Nhóm S | Chữ số thứ 2 của mã (S**2**4 thuộc S2) | Không |
| Điểm tối đa | Lấy từ cột, ô trống thì đặt 4 | Không |
| Trọng số | Lấy từ cột, ô trống thì tạm đặt 1 và cảnh báo | Có |
| So với kỳ trước | Mã `S53` hoặc nội dung có cụm "so với kỳ trước" | **Có** |
| Mức độ mặc định | `An toàn` nếu có từ khóa: lối thoát hiểm, bình chữa cháy, bảo hộ, hóa chất, MSDS, tủ hút, an toàn, tai nạn, sự cố. Còn lại là `Ngăn nắp, vệ sinh` | **Có** (D4) |

Giá trị 0 hoặc ô trống trong cột điểm của dữ liệu chấm cũ được hiểu là **Không áp dụng** (BR-02), không bao giờ là điểm 0.

## 3. Cách 1: trên màn hình

1. Vào **Bộ tiêu chí** → **Import từ Excel**.
2. Chọn file, nhập nhãn phiên bản (VD `HK1-2026-2027`), giữ ô **Chỉ chạy thử** và bấm **Đọc file**.
3. Đọc kết quả: số tiêu chí từng sheet so với kỳ vọng (16/16/20/16/16/20/16/16/16), danh sách gợi ý An toàn và so với kỳ trước.
4. Bỏ chọn **Chỉ chạy thử** và bấm lại để ghi. Các bộ mới ở trạng thái **Bản nháp**.
5. Mở từng bộ để duyệt mức độ, đánh dấu tiêu chí cần xác nhận liên đơn vị (D3) và tải ảnh mẫu đạt / không đạt.

## 4. Cách 2: bằng lệnh (cho kỹ thuật)

```
pnpm tsx scripts/import-criteria.ts data/import/checklist_5s.xlsx --version=HK1-2026-2027 --dry-run
pnpm tsx scripts/import-criteria.ts data/import/checklist_5s.xlsx --version=HK1-2026-2027
```

Lệnh in bảng suy luận để duyệt, chạy trong một transaction: có lỗi ở bất kỳ sheet nào thì không ghi gì.

## 5. Sau khi import

- Bộ tiêu chí tự khóa khi mở chu kỳ dùng nó. Đã khóa thì không sửa được (chặn ở cả ứng dụng và cơ sở dữ liệu). Muốn đổi cho kỳ sau, dùng **Nhân bản**.
- Mỗi checklist nên có 16 đến 20 tiêu chí; vượt 40 hệ thống cảnh báo (BR-09).
- Dữ liệu mẫu (`DEMO-HK1-2026-2027`, nội dung bắt đầu bằng "[DỮ LIỆU MẪU]") chỉ có ở môi trường demo, không dùng để chấm thật.
