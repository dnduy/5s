# Hướng dẫn import bộ tiêu chí từ Excel

Dành cho Ban Điều phối 5S. Hệ thống **không tự viết nội dung tiêu chí**: nội dung 152 tiêu chí nằm trong file checklist Excel của nhà trường và được đưa vào bằng chức năng import.

## 1. Chuẩn bị file

- Mỗi sheet là một loại khu vực. Tên sheet phải khớp bảng map trong `src/config/criteria-import.ts` (không phân biệt hoa thường và dấu), ví dụ `Phòng học lý thuyết`, `Lab CNTT`, `Xưởng thực hành`, `Phòng làm việc`, `Phòng thí nghiệm`, `Kho vật tư`, `Khu vực công cộng`, `Lab chăm sóc sắc đẹp`, `Sân thể chất`.
- Tên sheet và tên cột được so khớp sau khi bỏ emoji và phần trong ngoặc, nên file checklist của trường (`📚 Phòng Học LT`, `💻 Lab CNTT`, `🔧 Xưởng Thực Hành`, `🏢 Văn Phòng CV`) và file thí điểm (`🏢 VP Khoa — T1-T4`, `🔧 Xưởng — T1-T4`) đọc được ngay.
- Các sheet `Tổng hợp`, `Tổng hợp thí điểm`, `Kiểm tra nhanh 5 phút`, `Nhật ký 5S` luôn bị bỏ qua (sheet Tổng hợp của file gốc tham chiếu sai ô F33/F37 thay vì F34/F38).
- Mỗi sheet có một dòng tiêu đề (trong 15 dòng đầu) với các cột: `Mã` (hoặc `STT` chứa mã S11..S54), `Nội dung` (hoặc `Tiêu chí đánh giá`), `Điểm tối đa`, `Trọng số` (hoặc `Trọng số (%)`), `Ghi chú/Bằng chứng`. Sheet không có cột trọng số (file thí điểm) thì mọi tiêu chí trọng số 1, hệ thống cảnh báo một lần. Tên cột thay thế được khai báo trong cùng file cấu hình.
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

File thật của nhà trường để trong `data/import/`. Thư mục này nằm trong `.gitignore` vì repo công khai: **không commit checklist thật hay danh sách phòng lên GitHub**.

## 4b. Import danh sách phòng thành khu vực

```
pnpm tsx scripts/import-rooms.ts data/import/danh-sach-phong.xlsx --map=data/import/rooms-map.json --dry-run
```

- Chỉ đọc cột `Số hiệu phòng` và `Tên phòng`. Cột người phụ trách và số điện thoại **không bao giờ được đọc**; dòng tên người trong ô tên phòng (bắt đầu bằng TS., ThS., Ông, Bà, Thầy, Cô...) bị bỏ. Người phụ trách giao trong app.
- Mã khu vực lấy từ số hiệu phòng, đổi dấu chấm thành gạch nối (`A.101` → `A-101`).
- File gán `rooms-map.json` nói phòng nào thuộc đơn vị nào, loại khu vực nào, hoặc `"skip"` nếu phòng không chấm 5S:

```json
{ "Z.101": { "unit": "P-HC", "type": "OFFICE" }, "Z.102": "skip" }
```

- Phòng chưa có trong file gán được báo `CHƯA GÁN` và không tạo. Chạy lại an toàn: phòng đã có báo `ĐÃ CÓ`. Khu vực công cộng phải tạo trên màn hình vì cần người phụ trách cá nhân.

## 5. Sau khi import

- Bộ tiêu chí tự khóa khi mở chu kỳ dùng nó. Đã khóa thì không sửa được (chặn ở cả ứng dụng và cơ sở dữ liệu). Muốn đổi cho kỳ sau, dùng **Nhân bản**.
- Mỗi checklist nên có 16 đến 20 tiêu chí; vượt 40 hệ thống cảnh báo (BR-09).
- Dữ liệu mẫu (`DEMO-HK1-2026-2027`, nội dung bắt đầu bằng "[DỮ LIỆU MẪU]") chỉ có ở môi trường demo, không dùng để chấm thật.
