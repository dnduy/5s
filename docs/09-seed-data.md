# 09. Dữ liệu gốc và script seed

> Đây là **dữ liệu cấu hình thật** của nhà trường (Mục 3 và Phụ lục A tài liệu gốc), không phải dữ liệu mẫu. Phần cơ cấu tổ chức và loại khu vực trong `scripts/seed.ts` chạy cả ở production (idempotent, upsert theo `code`).

## 1. Loại khu vực (`area_types`)

| code | name | risk_level | is_public_space | peer_group | Số tiêu chí | Nguồn |
|---|---|---|---|---|---|---|
| `CLASSROOM` | Phòng học lý thuyết | normal | false | classroom | 16 | Gốc |
| `LAB_IT` | Lab CNTT | normal | false | lab | 16 | Gốc |
| `WORKSHOP` | Xưởng thực hành | high | false | workshop | 20 | Gốc |
| `OFFICE` | Phòng làm việc | normal | false | office | 16 | Gốc |
| `LAB_CHEM` | Phòng thí nghiệm | high | false | lab | 16 | Bổ sung |
| `STORAGE` | Kho vật tư | normal | false | storage | 20 | Bổ sung |
| `PUBLIC` | Khu vực công cộng | normal | **true** | public | 16 | Bổ sung |
| `LAB_BEAUTY` | Lab chăm sóc sắc đẹp | normal | false | lab | 16 | Bổ sung |
| `SPORT` | Sân thể chất | normal | false | sport | 16 | Bổ sung |
| | **Tổng** | | | | **152** | |

> `peer_group` của LAB_IT, LAB_CHEM, LAB_BEAUTY đang để chung `lab`. Ban Điều phối có thể muốn tách riêng, xem D7.

## 2. Đơn vị (`units`)

| code | name | type |
|---|---|---|
| `K-CNTT` | Khoa Công nghệ thông tin - Kinh tế số | faculty |
| `K-DIEN` | Khoa Điện | faculty |
| `K-OTO` | Khoa Ô tô | faculty |
| `K-NHIET` | Khoa Nhiệt | faculty |
| `K-CB` | Khoa Cơ bản | faculty |
| `P-DT` | Phòng Đào tạo | office |
| `P-HC` | Phòng Hành chính | office |
| `TT-TS` | Trung tâm Tuyển sinh | center |
| `P-QTDT` | Phòng Quản trị Đầu tư | office |

## 3. Khu vực khởi tạo (`areas`) - mỗi đơn vị tối thiểu

| Đơn vị | Khu vực | area_type |
|---|---|---|
| K-CNTT | Phòng thực hành máy tính (seed 1 bản ghi, Ban Điều phối tách thành từng phòng sau) | LAB_IT |
| K-CNTT | Lab chăm sóc sắc đẹp | LAB_BEAUTY |
| K-CNTT | Văn phòng khoa | OFFICE |
| K-DIEN | Xưởng thực hành Điện | WORKSHOP |
| K-DIEN | Văn phòng khoa | OFFICE |
| K-OTO | Xưởng thực hành Ô tô (notes: gầm xe, dầu nhớt, lốp, ắc quy) | WORKSHOP |
| K-OTO | Văn phòng khoa | OFFICE |
| K-NHIET | Xưởng thực hành Nhiệt | WORKSHOP |
| K-NHIET | Phòng thí nghiệm Hóa | LAB_CHEM |
| K-NHIET | Văn phòng khoa | OFFICE |
| K-CB | Văn phòng khoa | OFFICE |
| K-CB | Sân học thể chất | SPORT |
| P-DT | Văn phòng phòng | OFFICE |
| P-HC | Văn phòng phòng | OFFICE |
| TT-TS | Văn phòng trung tâm | OFFICE |
| P-QTDT | Văn phòng phòng | OFFICE |
| P-QTDT | Kho vật tư | STORAGE |
| P-QTDT | Giảng đường | CLASSROOM |
| P-QTDT | Phòng vệ sinh / Hành lang / Cầu thang / Nhà xe / Sân trường (5 khu vực riêng) | PUBLIC |

Lưu ý nghiệp vụ:
- Khoa Nhiệt là đơn vị duy nhất có cả xưởng lẫn phòng thí nghiệm hóa (2 loại rủi ro cao), nên dashboard Ban Điều phối có widget riêng "Khu vực rủi ro cao".
- Khu vực `PUBLIC` bắt buộc có người phụ trách cá nhân khi tạo. Seed để trống thì phải đánh dấu "Thiếu người phụ trách" và sinh cảnh báo cấu hình.
- Giảng đường dùng checklist Phòng học lý thuyết.

## 4. Import bộ tiêu chí từ Excel

Tài liệu gốc **không chứa nội dung chi tiết 152 tiêu chí**; nội dung nằm trong tệp checklist Excel của nhà trường. **Agent không được tự bịa nội dung tiêu chí.** Thay vào đó:

1. Viết script `pnpm tsx scripts/import-criteria.ts data/import/checklist_5s.xlsx --version=HK1-2026-2027` (thêm `--dry-run`). Sau thí điểm có thể làm thêm màn hình upload Excel cho Ban Điều phối, dùng chung hàm import.
2. Mỗi sheet là một loại khu vực (map tên sheet → `area_types.code` qua file cấu hình `src/config/criteria-import.ts`).
3. Mỗi dòng tiêu chí có các cột (đặt tên cột thật trong config sau khi xem file): `Mã` (S11...), `Nội dung`, `Điểm tối đa`, `Trọng số`, `Ghi chú/Bằng chứng`.
4. Suy ra `group` từ ký tự 2 của mã (S**1**1 → S1). `compares_previous = true` khi mã là `S53` hoặc nội dung có cụm "so với kỳ trước" (in ra danh sách để người dùng xác nhận).
5. `default_severity`: mặc định `housekeeping`; đặt `safety` cho tiêu chí chứa từ khóa *lối thoát hiểm, bình chữa cháy, bảo hộ, hóa chất, MSDS, tủ hút, an toàn, tai nạn, sự cố*. **In bảng kết quả gắn nhãn để Ban Điều phối duyệt lại**; không coi là chuẩn.
6. **Biết trước lỗi của file gốc** (xử lý khi import):
   - Sheet "Tổng hợp" tham chiếu sai ô (F33 cho Phòng học/Lab/Phòng làm việc và F37 cho Xưởng, trong khi tổng thật nằm ở F34 và F38). Bỏ qua sheet Tổng hợp, không import.
   - Giá trị 0 trong cột điểm chuyển thành N/A (BR-02).
7. Import chạy trong transaction; báo cáo số tiêu chí từng sheet, đối chiếu với số kỳ vọng ở mục 1 (16/16/20/16/16/20/16/16/16), lệch thì cảnh báo.
8. Trong lúc chưa có file thật: `scripts/seed-demo.ts` tạo tiêu chí giả `S11..S5x` đủ số lượng, nội dung ghi rõ "[DỮ LIỆU MẪU] Tiêu chí S11 - chờ import". Chỉ chạy khi `APP_DEMO=true`.

## 5. Tài khoản mẫu (chỉ `APP_DEMO=true`)

`admin@demo.local`, `dieuphoi@demo.local`, `truongkhoa.nhiet@demo.local`, `daumoi.nhiet@demo.local`, `kiemtravien@demo.local`, `thanhvien@demo.local`, `lanhdao@demo.local`. Mật khẩu `password`, bắt buộc đổi ở lần đăng nhập đầu. **Không bao giờ tạo các tài khoản này ở production.**

## 6. Tham số mặc định (`settings`)

| key | Mặc định |
|---|---|
| `classification_thresholds` | `{"excellent":90,"good":75,"pass":60}` |
| `needs_improvement_plan_days` | 14 |
| `corrective_threshold` | 1 |
| `evidence_required_max_score` | 2 |
| `due_days` | `{"safety":3,"housekeeping":7}` |
| `remind_before_days` | 3 |
| `escalate_after_days` | `[3,7]` |
| `large_gap_item` | 2 |
| `large_gap_total` | 10 |
| `score_drop_points` | 10 |
| `red_tag_review_days` | **null** (chưa chốt, BR-26) |
| `official_score_source` | `"inspection_then_self"` |
| `forecast` | `{"k":1.5,"min_ci":4,"window":3,"ml_min_periods":6}` |
| `alert_run_time` | `"01:00"` |
