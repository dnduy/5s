# P03 - Chu kỳ 5S và kế hoạch đơn vị (M4, Quy trình 1-2)

**Phụ thuộc:** P02. **Đọc:** docs/03 (mục 3), BR-05, BR-08, Quy trình 8.1-8.2 trong tài liệu gốc (đã tóm tắt dưới đây).

## Prompt

```
Thực hiện giai đoạn P03 (M4) theo AGENTS.md. Mở chu kỳ phải khóa bộ tiêu chí (BR-08) và
chuẩn bị N/A tự động cho tiêu chí so sánh kỳ trước (BR-05). Trình bày kế hoạch trước.
```

## Luồng nghiệp vụ

**Quy trình 1 - Mở chu kỳ (coordinator):**
1. Tạo chu kỳ: mã, tên, loại kỳ (học kỳ/tháng), ngày bắt đầu-kết thúc, `semester_phase`, `feedback_window_days`, danh sách đơn vị tham gia.
2. Chọn phiên bản tiêu chí cho từng loại khu vực; bấm "Mở chu kỳ" thì các set được chọn chuyển `locked` (nếu chưa), ghi audit.
3. Giao hạn tự đánh giá và ngày kiểm tra dự kiến cho từng đơn vị (`cycle_units`); gửi thông báo in-app.
4. Bảng theo dõi tiến độ toàn trường: đơn vị nào đã nộp kế hoạch, đã nộp tự đánh giá.

**Quy trình 2 - Kế hoạch đơn vị (unit_focal lập, unit_head duyệt):**
1. Xác nhận danh sách khu vực và người phụ trách (sửa được ngay tại đây, qua P01 service).
2. Khai lịch tự vệ sinh, tự kiểm trong tháng, kiểm tra 5 phút đầu/cuối buổi (`plan_schedules`).
3. Nộp → Trưởng đơn vị duyệt/trả lại. Kế hoạch `approved` làm căn cứ nhắc và cảnh báo.

## Việc cần làm

1. Schema + migration: `cycles`, `cycle_criteria_sets`, `cycle_units`, `unit_plans`, `plan_schedules`, `daily_logs`. pgEnum: `period_type`, `cycle_status`, `plan_status`.
2. Action: `OpenCycle`, `SubmitUnitPlan`, `ApproveUnitPlan`, `ReturnUnitPlan` (transaction + audit).
3. Service `PreviousPeriodResolver::hasOfficialPrevious(Area, Cycle): bool` (trước P08 có thể trả false nếu chưa có dữ liệu kỳ trước).
4. Màn hình: danh sách/tạo chu kỳ; wizard mở chu kỳ 3 bước; tiến độ toàn trường; kế hoạch đơn vị (mobile-friendly); lịch dạng danh sách theo tháng.
5. Màn hình nhật ký 5S hằng ngày (member, unit_focal): tích các mục kiểm tra 5 phút, ghi chú, ảnh tùy chọn (D12).

## Nghiệm thu

- [ ] Test: mở chu kỳ khóa đúng các set được chọn; không mở được nếu thiếu set cho loại khu vực có trong đơn vị tham gia; chu kỳ không mở lần 2.
- [ ] Test: kế hoạch đi đúng trạng thái; chỉ unit_head đơn vị đó duyệt được.
- [ ] Màn hình tiến độ hiển thị đúng số đơn vị đã/chưa nộp.
