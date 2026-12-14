# P02 - Bộ tiêu chí, checklist và import Excel (M3)

**Phụ thuộc:** P01. **Đọc:** docs/03 (mục 2), docs/09 (mục 4), BR-01, BR-02, BR-05, BR-08, BR-09, D3, D4.

## Prompt

```
Thực hiện giai đoạn P02 (M3) theo AGENTS.md. Tuyệt đối không tự viết nội dung tiêu chí:
làm script import từ Excel + seed placeholder có nhãn [DỮ LIỆU MẪU]. Trình bày kế hoạch trước.
```

## Việc cần làm

1. Schema + migration: `criteria_sets`, `criteria`. pgEnum: `criteria_set_status`, `five_s`, `severity`.
2. Chặn sửa tiêu chí của set `locked` ở 2 lớp: service kiểm tra trạng thái, và trigger Postgres `BEFORE INSERT OR UPDATE OR DELETE` trên `criteria` ném lỗi khi set cha `locked`.
3. Màn hình (coordinator):
   - Danh sách phiên bản theo loại khu vực; tạo, **nhân bản** (copy toàn bộ tiêu chí + ảnh mẫu), khóa.
   - Sửa tiêu chí: mã, nhóm S, nội dung, điểm tối đa (mặc định 4), trọng số, ghi chú/bằng chứng, severity mặc định, `compares_previous`, `requires_cross_unit_confirmation`, ảnh mẫu đạt/không đạt (upload qua EvidenceStorage kind `sample_pass`/`sample_fail`).
   - Sắp xếp kéo-thả theo nhóm S; cảnh báo khi > 40 tiêu chí (BR-09).
   - Xem trước checklist ở dạng mobile, đúng như người chấm sẽ thấy.
4. Script `scripts/import-criteria.ts {file} --version= [--dry-run]` (dùng `exceljs`) theo docs/09 mục 4, logic import đặt ở `src/server/services/criteria-import.ts` để sau dùng lại cho màn hình upload:
   - map sheet qua `src/config/criteria-import.ts`; bỏ qua sheet "Tổng hợp";
   - giá trị 0 chuyển thành N/A khi import dữ liệu điểm cũ (nếu có);
   - suy luận `compares_previous` và `default_severity`, **in bảng kết quả để người dùng duyệt**;
   - transaction; báo cáo số tiêu chí từng sheet so với kỳ vọng.
   - Thêm chế độ `--dry-run`.
5. Placeholder trong `scripts/seed-demo.ts` (chỉ APP_DEMO): đủ số tiêu chí cho 9 loại (16/16/20/16/16/20/16/16/16 = 152), nội dung "[DỮ LIỆU MẪU] ...", mỗi bộ có 1 tiêu chí S53 `compares_previous`, xưởng và PTN có tiêu chí `safety`.

## Nghiệm thu

- [ ] Test BR-08: sửa tiêu chí set locked bị chặn ở tầng model; nhân bản tạo set draft mới, độc lập với set cũ.
- [ ] Test importer với file Excel mẫu nhỏ do agent tự tạo trong `tests/Fixtures` (dữ liệu giả, ghi rõ là fixture): đếm đúng, suy luận group đúng, bỏ qua sheet Tổng hợp.
- [ ] Seed placeholder tạo đúng 152 tiêu chí.
- [ ] Hướng dẫn import ghi tại `docs/user-guide/import-tieu-chi.md`.
