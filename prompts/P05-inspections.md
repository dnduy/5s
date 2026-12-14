# P05 - Kiểm tra định kỳ, đột xuất, kiểm tra chéo (M6, Quy trình 4)

**Phụ thuộc:** P04. **Đọc:** BR-13 đến BR-17, BR-23, BR-24, docs/05 mục 3.

## Prompt

```
Thực hiện giai đoạn P05 (M6) theo AGENTS.md. Phiếu kiểm tra là phiếu riêng, không sửa phiếu
tự đánh giá (BR-13). Tách quyền BR-23 phải kiểm tra ở cả authorize() và service. Kiểm tra chéo
(BR-16) là P1 nhưng làm luôn ở giai đoạn này. Trình bày kế hoạch trước.
```

## Việc cần làm

1. Schema + migration: `inspection_rounds`, `cross_check_pairs`, `assessment_feedback`. pgEnum: `inspection_type`, `inspection_status`.
2. Coordinator tạo đợt kiểm tra: chọn loại, khu vực/đơn vị, gán kiểm tra viên. Chỉ gán được auditor có `auditor_certified_at` (BR-24) hoặc coordinator.
3. `src/server/domain/cross-check/pairing.ts` (hàm thuần) cho kiểm tra chéo: xếp cặp theo BR-16 (ưu tiên cùng peer_group, loại tự chấm, loại người phụ trách khu vực của đơn vị được chấm, tránh lặp cặp kỳ trước); trả về danh sách cặp + lý do loại trừ để coordinator duyệt trước khi lưu.
4. Phiếu kiểm tra dùng lại `assessment-form.tsx` của P04 (prop `mode="inspection"`), có thêm ô **nhận xét bắt buộc cho tiêu chí dưới chuẩn** (score ≤ 2).
5. Khi công bố (service `publishInspection`): tính điểm; đối chiếu với phiếu tự đánh giá cùng kỳ, cùng khu vực, gắn `large_gap_flag` (BR-14); phát sự kiện `InspectionPublished`.
6. Đơn vị xem kết quả + ảnh + nhận xét; gửi ý kiến trong `feedback_window_days` (BR-15); sau hạn thì khóa nút.
7. Màn hình chênh lệch cho coordinator: danh sách khu vực có Δ tổng ≥ `large_gap_total`, chi tiết từng tiêu chí bị gắn cờ.
8. Tách quyền BR-23: `assertDutySegregation(actor, areaId, cycleId, duty)` trong `src/server/authz`, dùng chung cho chấm/duyệt/đóng.

## Nghiệm thu

- [ ] Test BR-13, BR-14, BR-15, BR-16, BR-23, BR-24.
- [ ] Test: người đã duyệt phiếu tự đánh giá khu vực X kỳ K thì không được chấm kiểm tra X trong kỳ K.
- [ ] PairingService: test với 9 đơn vị không có cặp tự chấm; có báo cáo lý do loại trừ.
